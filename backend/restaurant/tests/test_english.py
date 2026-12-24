"""English copies of the menu, branches and settings, and English customer messages."""
from decimal import Decimal

from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from restaurant.models import Branch, Coupon, DeliveryZone, Order
from restaurant.services.hours import hours_status

from .test_hours_options_zones import OrderingRulesBase

EN = {"HTTP_X_SITE_LANGUAGE": "en"}


class EnglishContentTests(OrderingRulesBase):
    def setUp(self):
        super().setUp()
        self.kebab.name_en = "Kebab"
        self.kebab.description_en = "Charcoal grilled"
        self.kebab.tags_en = ["beef"]
        self.kebab.save()
        self.kebab.category.name_en = "Grills"
        self.kebab.category.save()
        self.size.name_en = "Size"
        self.size.save()
        self.half.name_en = "Half kilo"
        self.half.save()

    def test_menu_returns_both_languages(self):
        product = self.client.get("/api/products/kebab/").data
        self.assertEqual((product["name"], product["name_en"]), ("كباب", "Kebab"))
        self.assertEqual(product["description_en"], "Charcoal grilled")
        self.assertEqual(product["tags_en"], ["beef"])
        self.assertEqual(product["category_name_en"], "Grills")
        self.assertEqual(product["option_groups"][0]["name_en"], "Size")
        self.assertEqual(product["option_groups"][0]["options"][1]["name_en"], "Half kilo")
        self.assertEqual(product["option_groups"][1]["name_en"], "")  # blank: the site shows Arabic
        category = self.client.get("/api/categories/").data
        category = category["results"][0] if isinstance(category, dict) else category[0]
        self.assertEqual(category["name_en"], "Grills")

    def test_branches_zones_and_settings_have_english_fields(self):
        Branch.objects.create(name="فرع طنطا", name_en="Tanta branch", slug="tanta",
                              address="شارع البحر", address_en="El Bahr St.", phone="0403333333")
        DeliveryZone.objects.create(name="سيجر", name_en="Segar", fee=Decimal("20.00"))
        self.settings.address_en = "Tanta"
        self.settings.save()
        branch = self.client.get("/api/branches/").data
        branch = branch["results"][0] if isinstance(branch, dict) else branch[0]
        self.assertEqual((branch["name_en"], branch["address_en"]), ("Tanta branch", "El Bahr St."))
        zone = self.client.get("/api/delivery-zones/").data[0]
        self.assertEqual(zone["name_en"], "Segar")
        settings = self.client.get("/api/settings/").data
        self.assertEqual(settings["address_en"], "Tanta")
        self.assertIn("message_en", settings["status"])

    def test_order_snapshot_keeps_english_names(self):
        items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.half.pk]}]
        response = self.client.post("/api/orders/", self.payload(items), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        line = response.data["items"][0]
        self.assertEqual(line["product_name_en"], "Kebab")
        self.assertEqual(line["options"][0]["name_en"], "Half kilo")
        self.assertEqual(line["options"][0]["group_en"], "Size")
        self.assertEqual(Order.objects.get().items.get().product_name_en, "Kebab")


class EnglishMessageTests(OrderingRulesBase):
    def test_errors_follow_the_site_language(self):
        items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": []}]
        arabic = self.client.post("/api/orders/", self.payload(items), format="json")
        english = self.client.post("/api/orders/", self.payload(items), format="json", **EN)
        self.assertEqual(english.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("اختر الحجم", str(arabic.data))
        # The group has no English name yet, so its Arabic name stays inside the sentence.
        self.assertIn("Choose الحجم.", str(english.data))

    def test_english_falls_back_to_arabic_names_inside_messages(self):
        self.size.name_en = "Size"
        self.size.save()
        items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": []}]
        english = self.client.post("/api/orders/", self.payload(items), format="json", **EN)
        self.assertIn("Choose Size.", str(english.data))

    def test_minimum_order_and_builtin_messages(self):
        items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.quarter.pk]}]
        self.settings.minimum_order = Decimal("500.00")
        self.settings.save()
        english = self.client.post("/api/orders/", self.payload(items, email="not-an-email"), format="json", **EN)
        text = str(english.data)
        self.assertIn("Enter a valid email address.", text)
        english = self.client.post("/api/orders/", self.payload(items), format="json", **EN)
        self.assertIn("The minimum order is 500.00", str(english.data))
        missing = self.client.post("/api/orders/", {}, format="json", **EN)
        self.assertIn("Your name is required.", str(missing.data))

    def test_browser_language_alone_keeps_arabic(self):
        items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": []}]
        response = self.client.post("/api/orders/", self.payload(items), format="json",
                                    HTTP_ACCEPT_LANGUAGE="en-US,en;q=0.9")
        self.assertIn("اختر الحجم", str(response.data))

    def test_coupon_messages_in_english(self):
        response = self.client.post("/api/coupons/check/", {"code": "NOPE", "subtotal": "200"}, format="json", **EN)
        self.assertEqual(response.data["code"][0], "This code isn't valid.")

    def test_pause_message_has_english_copy(self):
        # The base settings are open around the clock.
        self.settings.is_accepting_orders = False
        self.assertTrue(hours_status(self.settings).message_en.startswith("The kitchen is very busy"))
        self.settings.pause_message = "زحمة"
        self.assertEqual(hours_status(self.settings).message_en, "زحمة")  # no English copy: Arabic
        self.settings.pause_message_en = "Busy"
        self.assertEqual(hours_status(self.settings).as_dict()["message_en"], "Busy")
        self.settings.save()
        items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.quarter.pk]}]
        response = self.client.post("/api/orders/", self.payload(items), format="json", **EN)
        self.assertEqual(response.data["detail"], "Busy")


class ManageEnglishFieldsTests(OrderingRulesBase):
    def setUp(self):
        super().setUp()
        self.owner = get_user_model().objects.create_superuser("owner", password="Strong-pass-9876")
        self.client = APIClient()
        self.client.force_login(self.owner)

    def test_manager_saves_english_copies(self):
        response = self.client.patch(f"/api/manage/products/{self.kebab.pk}/", {
            "name_en": "Kebab", "description_en": "Grilled", "tags_en": ["beef", "beef", ""],
        }, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.kebab.refresh_from_db()
        self.assertEqual((self.kebab.name_en, self.kebab.tags_en), ("Kebab", ["beef"]))
        response = self.client.patch(f"/api/manage/categories/{self.kebab.category_id}/", {"name_en": "Grills"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        response = self.client.patch("/api/manage/settings/", {"tagline_en": "Charcoal grill", "pause_message_en": "Busy"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["tagline_en"], "Charcoal grill")

    def test_dashboard_messages_stay_arabic(self):
        response = self.client.patch(f"/api/manage/products/{self.kebab.pk}/", {"price": "0"},
                                     format="json", HTTP_ACCEPT_LANGUAGE="en")
        self.assertIn("السعر", str(response.data))


class DemoEnglishTests(OrderingRulesBase):
    def test_seed_fills_every_english_field(self):
        from django.core.management import call_command
        from io import StringIO

        from restaurant.models import Category, Product, ProductOption, ProductOptionGroup, RestaurantSettings

        call_command("seed_restaurant", stdout=StringIO())
        seeded = Product.objects.exclude(slug="kebab")
        self.assertFalse(seeded.filter(name_en="").exists())
        self.assertFalse(seeded.filter(description_en="").exists())
        self.assertFalse(seeded.filter(long_description_en="").exists())
        self.assertFalse(seeded.filter(tags_en=[]).exists())
        self.assertFalse(Category.objects.filter(name_en="").exists())
        self.assertFalse(Branch.objects.filter(address_en="").exists())
        self.assertFalse(ProductOptionGroup.objects.filter(product__in=seeded, name_en="").exists())
        self.assertFalse(ProductOption.objects.filter(group__product__in=seeded, name_en="").exists())
        self.assertEqual(RestaurantSettings.get_solo().name_en, "Elhawy Grill")

    def test_fill_english_keeps_staff_text(self):
        from django.core.management import call_command
        from io import StringIO

        self.kebab.name = "كباب مشوي"
        self.kebab.name_en = "Our kebab"
        self.kebab.save()
        call_command("fill_english", stdout=StringIO())
        self.kebab.refresh_from_db()
        self.assertEqual(self.kebab.name_en, "Our kebab")
        self.size.refresh_from_db()
        self.assertEqual(self.size.name_en, "Size")


class EnglishSearchTests(OrderingRulesBase):
    def test_search_matches_english_names_and_tags(self):
        self.kebab.name_en = "Grilled kebab"
        self.kebab.tags_en = ["beef"]
        self.kebab.save()
        for term in ("kebab", "BEEF", "كباب"):
            with self.subTest(term=term):
                data = self.client.get("/api/products/", {"search": term}).data
                results = data["results"] if isinstance(data, dict) else data
                self.assertEqual([p["slug"] for p in results], ["kebab"])
