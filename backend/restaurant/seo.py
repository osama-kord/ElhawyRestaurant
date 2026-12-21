"""Search and share metadata for the React pages, rendered by Django.

Crawlers (Google) and link previews (WhatsApp, Facebook, X) read the first HTML
response, so each page gets its own <title>, description, Open Graph tags,
canonical URL and schema.org JSON-LD here, before React takes over.
"""
from __future__ import annotations

import json
import re
from dataclasses import dataclass, field
from pathlib import Path

from django.conf import settings
from django.utils.html import escape

from .models import Branch, Product, RestaurantSettings
from .serializers import image_url

DEFAULT_IMAGE = "/og/og-default.jpg"
OG_SIZE = (1200, 630)
WEEKDAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"]

# Pages that must never appear in search results.
PRIVATE_PREFIXES = ("cart", "checkout", "order-success", "dashboard", "t")


@dataclass
class PageMeta:
    title: str
    description: str
    path: str
    image: str = DEFAULT_IMAGE
    image_alt: str = ""
    og_type: str = "website"
    noindex: bool = False
    status: int = 200
    json_ld: list[dict] = field(default_factory=list)


def site_url(request) -> str:
    """Public origin of the site, e.g. https://elhawy.pythonanywhere.com."""
    configured = getattr(settings, "PUBLIC_SITE_URL", "") or ""
    if configured:
        return configured.rstrip("/")
    return request.build_absolute_uri("/").rstrip("/")


def _absolute(base: str, url: str) -> str:
    return url if url.startswith(("http://", "https://")) else f"{base}/{url.lstrip('/')}"


def _clip(text: str, limit: int = 160) -> str:
    text = re.sub(r"\s+", " ", text or "").strip()
    return text if len(text) <= limit else text[: limit - 1].rstrip() + "…"


def product_share_image(product: Product) -> str | None:
    """1200×630 JPEG copy of the dish photo (made once, then reused).

    WebP previews are not reliable on WhatsApp/Facebook, and a wide crop fills the card.
    The file name includes the source's modification time, so a new photo gets a new copy.
    """
    if not product.image:
        return None
    try:
        source = Path(product.image.path)
    except (NotImplementedError, ValueError):
        return image_url(product.image)
    if not source.is_file():
        return image_url(product.image)
    target_name = f"og/products/{product.slug}-{int(source.stat().st_mtime)}.jpg"
    target = Path(settings.MEDIA_ROOT) / target_name
    if not target.is_file():
        try:
            from PIL import Image, ImageOps

            target.parent.mkdir(parents=True, exist_ok=True)
            with Image.open(source) as image:
                card = ImageOps.fit(image.convert("RGB"), OG_SIZE, Image.Resampling.LANCZOS)
                tmp = target.with_suffix(".tmp")
                card.save(tmp, "JPEG", quality=84, optimize=True, progressive=True)
                tmp.replace(target)
        except Exception:  # A broken upload must never break the page itself.
            return image_url(product.image)
    return f"{settings.MEDIA_URL}{target_name}"


def _opening_hours(restaurant: RestaurantSettings) -> list[dict]:
    closed = set(restaurant.closed_days or [])
    opens = restaurant.opens_at.strftime("%H:%M")
    closes = restaurant.closes_at.strftime("%H:%M")
    if opens == closes:
        opens, closes = "00:00", "23:59"
    days = [f"https://schema.org/{day}" for index, day in enumerate(WEEKDAYS) if index not in closed]
    return [{"@type": "OpeningHoursSpecification", "dayOfWeek": days, "opens": opens, "closes": closes}]


def restaurant_json_ld(base: str, restaurant: RestaurantSettings) -> dict:
    data = {
        "@context": "https://schema.org",
        "@type": "Restaurant",
        "@id": f"{base}/#restaurant",
        "name": restaurant.name,
        "url": f"{base}/",
        "image": _absolute(base, DEFAULT_IMAGE),
        "logo": _absolute(base, "/icons/icon-512.png"),
        "telephone": restaurant.phone,
        "servesCuisine": ["Egyptian", "Grill", "مشويات"],
        "priceRange": "$$",
        "currenciesAccepted": restaurant.currency,
        "hasMenu": f"{base}/menu",
        "acceptsReservations": False,
        "openingHoursSpecification": _opening_hours(restaurant),
    }
    if restaurant.tagline:
        data["description"] = restaurant.tagline
    if restaurant.address:
        data["address"] = {"@type": "PostalAddress", "streetAddress": restaurant.address, "addressCountry": "EG"}
    branches = []
    for branch in Branch.objects.filter(is_active=True).order_by("order", "name"):
        item = {
            "@type": "Restaurant",
            "name": f"{restaurant.name} — {branch.name}",
            "telephone": branch.phone,
            "address": {"@type": "PostalAddress", "streetAddress": branch.address, "addressCountry": "EG"},
        }
        if branch.latitude is not None and branch.longitude is not None:
            item["geo"] = {"@type": "GeoCoordinates", "latitude": float(branch.latitude), "longitude": float(branch.longitude)}
        if branch.map_url:
            item["hasMap"] = branch.map_url
        branches.append(item)
    if branches:
        data["department"] = branches
    return data


def _public_product(slug: str) -> Product | None:
    return (
        Product.objects.select_related("category")
        .filter(slug=slug, is_active=True, category__is_active=True)
        .first()
    )


STATIC_PAGES = {
    "": ("{name} | مشويات على الفحم — اطلب أونلاين", None),
    "menu": ("المنيو | {name}", "منيو {name} كامل بالأسعار: مشويات على الفحم، ساندويتشات، وجبات، فطائر ومشروبات. اطلب أونلاين وتوصلك لحد البيت."),
    "offers": ("العروض | {name}", "عروض {name}: وجبات عائلية ومشويات بأسعار أوفر. اطلب أونلاين دلوقتي."),
    "branches": ("الفروع | {name}", "عناوين فروع {name} وأرقام التليفونات ومواعيد العمل."),
    "about": ("حكايتنا | {name}", "حكاية {name}: مشويات مصرية على الفحم، ولحمة متبلة صح وطازة كل يوم."),
    "contact": ("كلّمنا | {name}", "تواصل مع {name} بالتليفون أو واتساب."),
}


def page_meta(path: str, request) -> PageMeta:
    path = path.strip("/")
    restaurant = RestaurantSettings.get_solo()
    base = site_url(request)
    name = restaurant.name
    default_description = _clip(
        restaurant.tagline
        or f"{name}: مشويات على الفحم ونكهات مصرية أصيلة. اطلب أونلاين وتوصلك لحد البيت."
    )

    first = path.split("/", 1)[0]
    if first in PRIVATE_PREFIXES:
        return PageMeta(title=name, description=default_description, path=f"/{path}", noindex=True)

    if path in STATIC_PAGES:
        title, description = STATIC_PAGES[path]
        meta = PageMeta(
            title=title.format(name=name),
            description=_clip(description.format(name=name)) if description else default_description,
            path=f"/{path}" if path else "/",
        )
        if path in ("", "menu", "branches"):
            meta.json_ld.append(restaurant_json_ld(base, restaurant))
        return meta

    dish = re.fullmatch(r"menu/([-a-zA-Z0-9_]+)", path)
    if dish:
        product = _public_product(dish.group(1))
        if product:
            description = _clip(
                f"{(product.description or product.long_description).strip().rstrip('.。')} — "
                f"{product.price:.0f} {'ج.م' if restaurant.currency in ('EGP', 'ج.م') else restaurant.currency}. اطلبه أونلاين من {name}."
            )
            meta = PageMeta(
                title=f"{product.name} | {name}",
                description=description,
                path=f"/menu/{product.slug}",
                image=product_share_image(product) or DEFAULT_IMAGE,
                image_alt=product.name,
                og_type="product",
            )
            item = {
                "@context": "https://schema.org",
                "@type": "MenuItem",
                "name": product.name,
                "description": product.description or product.long_description,
                "url": f"{base}/menu/{product.slug}",
                "offers": {
                    "@type": "Offer",
                    "price": f"{product.price:.2f}",
                    "priceCurrency": "EGP" if restaurant.currency in ("EGP", "ج.م") else restaurant.currency,
                    "availability": "https://schema.org/InStock" if product.is_available else "https://schema.org/OutOfStock",
                },
            }
            if product.image:
                item["image"] = _absolute(base, image_url(product.image))
            meta.json_ld.append(item)
            return meta

    return PageMeta(
        title=f"الصفحة دي مش موجودة | {name}",
        description=default_description,
        path=f"/{path}",
        noindex=True,
        status=404,
    )


def _json_ld_script(data: dict) -> str:
    # "<" escaped so a product name can never close the script tag.
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return f'<script type="application/ld+json">{payload}</script>'


def render_head(meta: PageMeta, request) -> str:
    base = site_url(request)
    restaurant = RestaurantSettings.get_solo()
    url = f"{base}{meta.path}"
    image = _absolute(base, meta.image)
    title, description = escape(meta.title), escape(meta.description)
    tags = [
        f"<title>{title}</title>",
        f'<meta name="description" content="{description}" />',
        f'<meta name="robots" content="{"noindex, nofollow" if meta.noindex else "index, follow, max-image-preview:large"}" />',
    ]
    if not meta.noindex:
        tags.append(f'<link rel="canonical" href="{escape(url)}" />')
    tags += [
        f'<meta property="og:site_name" content="{escape(restaurant.name)}" />',
        '<meta property="og:locale" content="ar_EG" />',
        f'<meta property="og:type" content="{meta.og_type}" />',
        f'<meta property="og:title" content="{title}" />',
        f'<meta property="og:description" content="{description}" />',
        f'<meta property="og:url" content="{escape(url)}" />',
        f'<meta property="og:image" content="{escape(image)}" />',
        f'<meta property="og:image:alt" content="{escape(meta.image_alt or meta.title)}" />',
        '<meta name="twitter:card" content="summary_large_image" />',
        f'<meta name="twitter:title" content="{title}" />',
        f'<meta name="twitter:description" content="{description}" />',
        f'<meta name="twitter:image" content="{escape(image)}" />',
    ]
    if "/og/" in image:  # only the cards we generate are guaranteed 1200x630
        tags += ['<meta property="og:image:width" content="1200" />', '<meta property="og:image:height" content="630" />']
    tags += [_json_ld_script(data) for data in meta.json_ld]
    return "\n    ".join(tags)


SEO_BLOCK = re.compile(r"<!-- seo:start -->.*?<!-- seo:end -->", re.S)


def inject_head(html: str, head: str) -> str:
    if SEO_BLOCK.search(html):
        return SEO_BLOCK.sub(lambda _: head, html, count=1)
    # Build without markers: drop the default title/description and add ours.
    html = re.sub(r"<title>.*?</title>", "", html, count=1, flags=re.S)
    html = re.sub(r'<meta name="description"[^>]*>', "", html, count=1)
    return html.replace("</head>", f"    {head}\n  </head>", 1)
