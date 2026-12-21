"""Server-rendered SEO/share tags, robots.txt, sitemap.xml and how the built app is served."""
import io
import json
import re
import shutil
import tempfile
from decimal import Decimal
from pathlib import Path
from unittest import mock

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image

from restaurant.models import Branch, Category, Product, RestaurantSettings

INDEX = """<!doctype html>
<html lang="ar" dir="rtl">
  <head>
    <meta charset="UTF-8" />
    <!-- seo:start -->
    <title>DEFAULT</title>
    <meta name="description" content="DEFAULT" />
    <!-- seo:end -->
  </head>
  <body><div id="root"></div></body>
</html>
"""


def jpeg(size=(800, 800)) -> bytes:
    buffer = io.BytesIO()
    Image.new("RGB", size, (180, 90, 30)).save(buffer, "JPEG")
    return buffer.getvalue()


class SeoTestBase(TestCase):
    @classmethod
    def setUpClass(cls):
        super().setUpClass()
        cls.media = tempfile.mkdtemp()
        cls.spa = Path(tempfile.mkdtemp())
        (cls.spa / "index.html").write_text(INDEX, encoding="utf-8")
        (cls.spa / "assets").mkdir()
        (cls.spa / "assets" / "index-abc123.js").write_text("console.log(1)")
        (cls.spa / "sw.js").write_text("self.addEventListener('fetch', () => {})")
        (cls.spa / "manifest.webmanifest").write_text('{"name":"الحاوي"}', encoding="utf-8")
        (cls.spa / "icons").mkdir()
        (cls.spa / "icons" / "icon-192.png").write_bytes(b"\x89PNG")
        cls._patches = [override_settings(MEDIA_ROOT=cls.media, PUBLIC_SITE_URL=""), mock.patch("config.spa.SPA_ROOT", cls.spa.resolve())]
        for patch in cls._patches:
            patch.start() if hasattr(patch, "start") else patch.enable()

    @classmethod
    def tearDownClass(cls):
        for patch in reversed(cls._patches):
            patch.stop() if hasattr(patch, "stop") else patch.disable()
        shutil.rmtree(cls.media, ignore_errors=True)
        shutil.rmtree(cls.spa, ignore_errors=True)
        super().tearDownClass()

    def setUp(self):
        restaurant = RestaurantSettings.get_solo()
        restaurant.name = "الحاوي"
        restaurant.tagline = "مشويات على الفحم"
        restaurant.address = "شارع عباس العقاد"
        restaurant.save()
        self.grills = Category.objects.create(name="مشويات", slug="grills")
        self.kebab = Product.objects.create(
            category=self.grills, name="كباب مشوي", slug="kebab", price=Decimal("150"),
            description="كباب بلدي على الفحم", image=SimpleUploadedFile("kebab.jpg", jpeg(), content_type="image/jpeg"),
        )
        Branch.objects.create(name="مدينة نصر", address="شارع مكرم عبيد", phone="01011111111",
                              latitude=Decimal("30.05"), longitude=Decimal("31.34"))

    def head(self, response) -> str:
        return response.content.decode().split("</head>", 1)[0]

    def json_ld(self, response) -> list[dict]:
        return [json.loads(raw) for raw in re.findall(r'<script type="application/ld\+json">(.*?)</script>', response.content.decode(), re.S)]


class PageMetaTests(SeoTestBase):
    def test_home_has_title_description_canonical_og_and_restaurant_schema(self):
        response = self.client.get("/")
        self.assertEqual(response.status_code, 200)
        head = self.head(response)
        self.assertNotIn("DEFAULT", head)
        self.assertIn("<title>الحاوي | مشويات على الفحم — اطلب أونلاين</title>", head)
        self.assertIn('<link rel="canonical" href="http://testserver/" />', head)
        self.assertIn('<meta property="og:image" content="http://testserver/og/og-default.jpg" />', head)
        self.assertIn('<meta property="og:image:width" content="1200" />', head)
        self.assertIn("index, follow", head)
        restaurant = self.json_ld(response)[0]
        self.assertEqual(restaurant["@type"], "Restaurant")
        self.assertEqual(restaurant["department"][0]["geo"]["latitude"], 30.05)
        self.assertEqual(restaurant["hasMenu"], "http://testserver/menu")
        self.assertEqual(response["Cache-Control"], "no-cache")

    def test_each_public_page_gets_its_own_title(self):
        for path, title in [("/menu", "المنيو | الحاوي"), ("/offers", "العروض | الحاوي"),
                            ("/branches", "الفروع | الحاوي"), ("/about", "حكايتنا | الحاوي"), ("/contact", "كلّمنا | الحاوي")]:
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn(f"<title>{title}</title>", self.head(response))
                self.assertIn(f'href="http://testserver{path}"', self.head(response))

    def test_dish_link_previews_the_dish_with_a_wide_jpeg_card(self):
        response = self.client.get("/menu/kebab")
        self.assertEqual(response.status_code, 200)
        head = self.head(response)
        self.assertIn("<title>كباب مشوي | الحاوي</title>", head)
        self.assertIn('<meta property="og:type" content="product" />', head)
        self.assertIn("150 ج.م", head)
        image = re.search(r'<meta property="og:image" content="([^"]+)"', head).group(1)
        self.assertRegex(image, r"^http://testserver/media/og/products/kebab-\d+\.jpg$")
        card = Path(self.media) / image.split("/media/", 1)[1]
        with Image.open(card) as picture:
            self.assertEqual(picture.size, (1200, 630))
        item = self.json_ld(response)[0]
        self.assertEqual(item["@type"], "MenuItem")
        self.assertEqual(item["offers"]["price"], "150.00")
        self.assertEqual(item["offers"]["priceCurrency"], "EGP")
        # The card is made once and reused.
        mtime = card.stat().st_mtime_ns
        self.client.get("/menu/kebab")
        self.assertEqual(card.stat().st_mtime_ns, mtime)

    def test_hidden_or_unknown_dish_is_a_noindex_404(self):
        self.kebab.is_active = False
        self.kebab.save()
        for path in ("/menu/kebab", "/menu/nothing-here", "/random-page"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 404)
                self.assertEqual(response["X-Robots-Tag"], "noindex, nofollow")
                self.assertIn('<div id="root">', response.content.decode())  # React still shows its own page

    def test_private_pages_are_noindex(self):
        for path in ("/cart", "/checkout", "/order-success/EH-1", "/dashboard", "/dashboard/coupons"):
            with self.subTest(path=path):
                response = self.client.get(path)
                self.assertEqual(response.status_code, 200)
                self.assertIn("noindex, nofollow", self.head(response))
                self.assertNotIn('rel="canonical"', self.head(response))

    def test_names_cannot_inject_html_or_break_out_of_json_ld(self):
        Product.objects.filter(pk=self.kebab.pk).update(
            name='كباب "</script><script>alert(1)</script>', description="<img src=x onerror=alert(1)>"
        )
        response = self.client.get("/menu/kebab")
        html = response.content.decode()
        self.assertNotIn("<script>alert(1)</script>", html)
        self.assertNotIn("<img src=x", html)
        self.assertIn("&lt;/script&gt;", self.head(response))
        self.assertEqual(self.json_ld(response)[0]["name"], 'كباب "</script><script>alert(1)</script>')

    @override_settings(PUBLIC_SITE_URL="https://elhawy.example.com/")
    def test_public_site_url_wins_over_the_request_host(self):
        head = self.head(self.client.get("/menu"))
        self.assertIn('href="https://elhawy.example.com/menu"', head)


class StaticFileTests(SeoTestBase):
    def test_hashed_assets_are_cached_forever(self):
        response = self.client.get("/assets/index-abc123.js")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Cache-Control"], "public, max-age=31536000, immutable")

    def test_service_worker_and_manifest_are_always_revalidated(self):
        worker = self.client.get("/sw.js")
        self.assertEqual(worker["Cache-Control"], "no-cache")
        self.assertEqual(worker["Service-Worker-Allowed"], "/")
        self.assertIn("javascript", worker["Content-Type"])
        manifest = self.client.get("/manifest.webmanifest")
        self.assertEqual(manifest["Content-Type"], "application/manifest+json")
        self.assertEqual(manifest["Cache-Control"], "no-cache")

    def test_other_public_files_cache_for_a_day_and_missing_files_404(self):
        self.assertEqual(self.client.get("/icons/icon-192.png")["Cache-Control"], "public, max-age=86400")
        self.assertEqual(self.client.get("/icons/missing.png").status_code, 404)
        self.assertEqual(self.client.get("/../settings.py").status_code, 404)


class CrawlerFileTests(SeoTestBase):
    def test_robots_blocks_private_areas_and_points_to_the_sitemap(self):
        response = self.client.get("/robots.txt")
        self.assertEqual(response.status_code, 200)
        body = response.content.decode()
        for line in ("Disallow: /api/", "Disallow: /admin/", "Disallow: /dashboard", "Disallow: /checkout"):
            self.assertIn(line, body)
        self.assertIn("Sitemap: http://testserver/sitemap.xml", body)

    def test_sitemap_lists_pages_and_visible_dishes_only(self):
        Product.objects.create(category=self.grills, name="طبق مخفي", slug="hidden", price=Decimal("10"), is_active=False)
        response = self.client.get("/sitemap.xml")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/xml; charset=utf-8")
        body = response.content.decode()
        self.assertIn("<loc>http://testserver/menu</loc>", body)
        self.assertIn("<loc>http://testserver/menu/kebab</loc>", body)
        self.assertIn("<image:title>كباب مشوي</image:title>", body)
        self.assertNotIn("/menu/hidden", body)
        self.assertNotIn("/dashboard", body)
