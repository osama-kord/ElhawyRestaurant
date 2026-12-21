"""robots.txt and sitemap.xml for search engines."""
from __future__ import annotations

from xml.sax.saxutils import escape

from django.http import HttpResponse
from django.views.decorators.cache import cache_control
from django.views.decorators.http import require_safe

from .models import Product
from .serializers import image_url
from .seo import site_url

STATIC_PATHS = [("/", "1.0", "daily"), ("/menu", "0.9", "daily"), ("/offers", "0.8", "daily"),
                ("/branches", "0.6", "monthly"), ("/about", "0.4", "yearly"), ("/contact", "0.4", "yearly")]


@require_safe
@cache_control(public=True, max_age=3600)
def robots_txt(request):
    base = site_url(request)
    lines = [
        "User-agent: *",
        "Allow: /",
        "Disallow: /api/",
        "Disallow: /admin/",
        "Disallow: /dashboard",
        "Disallow: /cart",
        "Disallow: /checkout",
        "Disallow: /order-success/",
        "",
        f"Sitemap: {base}/sitemap.xml",
        "",
    ]
    return HttpResponse("\n".join(lines), content_type="text/plain; charset=utf-8")


@require_safe
@cache_control(public=True, max_age=3600)
def sitemap_xml(request):
    base = site_url(request)
    urls = [
        f"<url><loc>{escape(base + path)}</loc><changefreq>{freq}</changefreq><priority>{priority}</priority></url>"
        for path, priority, freq in STATIC_PATHS
    ]
    products = (
        Product.objects.filter(is_active=True, category__is_active=True)
        .only("slug", "name", "image").order_by("order", "name")
    )
    for product in products:
        image = ""
        if product.image:
            src = image_url(product.image)
            src = src if src.startswith("http") else base + src
            image = f"<image:image><image:loc>{escape(src)}</image:loc><image:title>{escape(product.name)}</image:title></image:image>"
        urls.append(
            f"<url><loc>{escape(f'{base}/menu/{product.slug}')}</loc><changefreq>weekly</changefreq>"
            f"<priority>0.7</priority>{image}</url>"
        )
    body = (
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" '
        'xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">\n'
        + "\n".join(urls)
        + "\n</urlset>\n"
    )
    return HttpResponse(body, content_type="application/xml; charset=utf-8")
