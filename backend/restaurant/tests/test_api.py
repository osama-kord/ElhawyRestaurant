from datetime import time
from decimal import Decimal
from io import StringIO
from unittest.mock import patch

from django.core.cache import cache
from django.core.management import call_command
from django.test import TestCase
from django.urls import reverse
from rest_framework import status
from rest_framework.test import APITestCase

from restaurant.models import (
    Branch,
    Category,
    Order,
    OrderItem,
    Product,
    RestaurantSettings,
)
from restaurant.views import OrderCreationThrottle


class PublicEndpointTests(APITestCase):
    def setUp(self):
        self.settings = RestaurantSettings.objects.create(
            opens_at=time(0, 0), closes_at=time(0, 0),  # open 24h: tests run at any hour
            name="مطعم الحاوي",
            tagline="نكهة النار",
            phone="01000000000",
            whatsapp="01000000000",
            delivery_fee=Decimal("35.00"),
            minimum_order=Decimal("150.00"),
            currency="EGP",
        )
        self.category = Category.objects.create(
            name="المشويات", slug="grills", order=1,
            image="categories/grills.webp",
        )
        self.other_category = Category.objects.create(
            name="المشروبات", slug="drinks", order=2
        )
        self.kebab = Product.objects.create(
            category=self.category, name="كباب مشوي", slug="kebab-mashwi",
            description="كباب على الفحم", long_description="وصف تفصيلي للكباب.",
            price=Decimal("200.00"), image="products/kebab-mashwi.webp",
            is_featured=True, is_popular=True, tags=["لحم", "مميز"],
            preparation_minutes=25, calories=620,
        )
        self.tawook = Product.objects.create(
            category=self.category, name="شيش طاووق", slug="shish-tawook",
            price=Decimal("165.00"), is_featured=False, is_popular=True,
            preparation_minutes=20,
        )
        self.cheap = Product.objects.create(
            category=self.other_category, name="مشروب غازي", slug="soft-drink",
            price=Decimal("45.00"),
        )
        self.unavailable = Product.objects.create(
            category=self.category, name="صنف غير متاح", slug="sold-out",
            price=Decimal("100.00"), is_available=False,
        )
        self.hidden_category = Category.objects.create(
            name="قسم مخفي", slug="hidden", is_active=False
        )
        self.hidden_product = Product.objects.create(
            category=self.hidden_category, name="صنف مخفي", slug="hidden-product",
            price=Decimal("100.00"),
        )
        self.branch = Branch.objects.create(
            name="الحاوي مدينة نصر", slug="nasr-city", address="مدينة نصر، القاهرة",
            phone="01000000000", latitude="30.056100", longitude="31.330000",
        )
        self.inactive_branch = Branch.objects.create(
            name="فرع مغلق", slug="closed", address="عنوان تجريبي",
            phone="01000000000", is_active=False,
        )

    def order_payload(self, **overrides):
        payload = {
            "customer_name": "أحمد محمد",
            "phone": "01012345678",
            "email": "ahmed@example.com",
            "address": "شارع عباس العقاد، مدينة نصر، القاهرة",
            "area": "مدينة نصر",
            "notes": "بدون بصل",
            "fulfillment_type": "delivery",
            "payment_method": "cash",
            "items": [{"product_id": self.kebab.pk, "quantity": 2}],
            "subtotal": "0.01",
            "delivery_fee": "0.01",
            "total": "0.01",
        }
        payload.update(overrides)
        return payload

    def test_settings_endpoint(self):
        response = self.client.get("/api/settings/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["name"], "مطعم الحاوي")
        self.assertEqual(response.data["delivery_fee"], "35.00")
        self.assertEqual(response.data["minimum_order"], "150.00")
        self.assertEqual(response.data["currency"], "EGP")

    def test_categories_endpoint_returns_active_plain_list(self):
        response = self.client.get("/api/categories/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsInstance(response.data, list)
        self.assertEqual([item["slug"] for item in response.data], ["grills", "drinks"])
        self.assertEqual(response.data[0]["image"], "/media/categories/grills.webp")
        self.assertEqual(response.data[0]["product_count"], 2)

    def test_products_endpoint_filters_search_and_ordering(self):
        response = self.client.get("/api/products/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsInstance(response.data, list)
        slugs = {item["slug"] for item in response.data}
        self.assertIn("kebab-mashwi", slugs)
        self.assertIn("sold-out", slugs)
        self.assertNotIn("hidden-product", slugs)
        kebab_data = next(item for item in response.data if item["slug"] == "kebab-mashwi")
        self.assertEqual(kebab_data["image"], "/media/products/kebab-mashwi.webp")

        cases = [
            ({"category": "grills"}, {"kebab-mashwi", "shish-tawook", "sold-out"}),
            ({"search": "شيش"}, {"shish-tawook"}),
            ({"search": "مميز"}, {"kebab-mashwi"}),
            ({"featured": "true"}, {"kebab-mashwi"}),
            ({"popular": "true"}, {"kebab-mashwi", "shish-tawook"}),
            ({"available": "false"}, {"sold-out"}),
        ]
        for params, expected in cases:
            with self.subTest(params=params):
                filtered = self.client.get("/api/products/", params)
                self.assertEqual(filtered.status_code, status.HTTP_200_OK)
                self.assertEqual({item["slug"] for item in filtered.data}, expected)

        ordered = self.client.get("/api/products/", {"ordering": "-price"})
        prices = [Decimal(item["price"]) for item in ordered.data]
        self.assertEqual(prices, sorted(prices, reverse=True))
        invalid = self.client.get("/api/products/", {"available": "maybe"})
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("true أو false", str(invalid.data))

    def test_product_detail_endpoint(self):
        response = self.client.get("/api/products/kebab-mashwi/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["category_slug"], "grills")
        self.assertEqual(response.data["long_description"], "وصف تفصيلي للكباب.")
        self.assertEqual(self.client.get("/api/products/missing/").status_code, 404)

    def test_branches_endpoint_returns_active_plain_list(self):
        response = self.client.get("/api/branches/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsInstance(response.data, list)
        self.assertEqual([item["slug"] for item in response.data], ["nasr-city"])
        self.assertEqual(response.data[0]["latitude"], "30.056100")

    def test_cors_allows_vite_localhost(self):
        response = self.client.get(
            "/api/products/", HTTP_ORIGIN="http://127.0.0.1:5173"
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            response["Access-Control-Allow-Origin"], "http://127.0.0.1:5173"
        )

    def test_health_endpoint(self):
        response = self.client.get("/api/health/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "ok")
        self.assertEqual(response.data["database"], "ok")


class OrderAPITests(APITestCase):
    def setUp(self):
        self.settings = RestaurantSettings.objects.create(
            opens_at=time(0, 0), closes_at=time(0, 0),  # open 24h: tests run at any hour
            name="مطعم الحاوي", phone="01000000000", whatsapp="01000000000",
            delivery_fee=Decimal("35.00"), minimum_order=Decimal("150.00"),
            currency="EGP",
        )
        self.category = Category.objects.create(name="المشويات", slug="grills")
        self.product = Product.objects.create(
            category=self.category, name="كباب مشوي", slug="kebab-mashwi",
            price=Decimal("200.00"),
        )
        self.cheap = Product.objects.create(
            category=self.category, name="أرز بالشعيرية", slug="rice",
            price=Decimal("45.00"),
        )
        self.unavailable = Product.objects.create(
            category=self.category, name="غير متاح", slug="unavailable",
            price=Decimal("200.00"), is_available=False,
        )
        self.inactive = Product.objects.create(
            category=self.category, name="موقوف", slug="inactive",
            price=Decimal("200.00"), is_active=False,
        )
        self.inactive_category = Category.objects.create(
            name="قسم موقوف", slug="inactive-category", is_active=False
        )
        self.inactive_category_product = Product.objects.create(
            category=self.inactive_category, name="من قسم موقوف",
            slug="inactive-category-product", price=Decimal("200.00"),
        )
        self.branch = Branch.objects.create(
            name="الحاوي مدينة نصر", slug="nasr-city",
            address="مدينة نصر، القاهرة", phone="01000000000",
        )
        self.inactive_branch = Branch.objects.create(
            name="فرع مغلق", slug="closed", address="القاهرة",
            phone="01000000000", is_active=False,
        )
        self.payload = {
            "customer_name": "أحمد محمد",
            "phone": "01012345678",
            "address": "شارع عباس العقاد، مدينة نصر، القاهرة",
            "area": "مدينة نصر",
            "fulfillment_type": "delivery",
            "payment_method": "cash",
            "items": [{"product_id": self.product.pk, "quantity": 2}],
            "subtotal": "1.00",
            "delivery_fee": "999.00",
            "total": "1.00",
        }

    def tearDown(self):
        cache.clear()

    def test_order_prices_are_calculated_server_side(self):
        response = self.client.post("/api/orders/", self.payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["subtotal"], "400.00")
        self.assertEqual(response.data["delivery_fee"], "35.00")
        self.assertEqual(response.data["total"], "435.00")
        self.assertEqual(response.data["status"], "pending")
        self.assertEqual(len(response.data["items"]), 1)
        self.assertEqual(response.data["items"][0]["unit_price"], "200.00")
        self.assertEqual(response.data["items"][0]["line_total"], "400.00")
        order = Order.objects.get(order_number=response.data["order_number"])
        self.assertEqual(order.total, Decimal("435.00"))

    def test_order_item_snapshots_survive_product_deletion(self):
        response = self.client.post("/api/orders/", self.payload, format="json")
        self.product.delete()
        item = OrderItem.objects.get(order__order_number=response.data["order_number"])
        self.assertIsNone(item.product)
        self.assertEqual(item.product_name, "كباب مشوي")
        self.assertEqual(item.unit_price, Decimal("200.00"))
        self.assertEqual(item.line_total, Decimal("400.00"))

    def test_pickup_requires_branch_and_has_no_delivery_fee(self):
        self.payload.update({
            "fulfillment_type": "pickup",
            "branch": self.branch.pk,
            "address": "",
            "area": "",
        })
        response = self.client.post("/api/orders/", self.payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["subtotal"], "400.00")
        self.assertEqual(response.data["delivery_fee"], "0.00")
        self.assertEqual(response.data["total"], "400.00")
        self.assertEqual(response.data["branch_name"], "الحاوي مدينة نصر")
        self.assertEqual(response.data["address"], "")

    def test_items_must_be_nonempty_and_quantities_positive(self):
        for items in (
            [],
            [{"product_id": self.product.pk, "quantity": 0}],
            [{"product_id": self.product.pk, "quantity": -2}],
            [{"product_id": self.product.pk, "quantity": 1.5}],
        ):
            with self.subTest(items=items):
                response = self.client.post(
                    "/api/orders/", {**self.payload, "items": items}, format="json"
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("items", response.data)
        self.assertEqual(Order.objects.count(), 0)

    def test_missing_unavailable_and_inactive_products_are_rejected(self):
        products = [
            self.unavailable,
            self.inactive,
            self.inactive_category_product,
        ]
        for product in products:
            with self.subTest(product=product.slug):
                response = self.client.post(
                    "/api/orders/",
                    {**self.payload, "items": [{"product_id": product.pk, "quantity": 1}]},
                    format="json",
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn("غير متاح", str(response.data["items"]))
        response = self.client.post(
            "/api/orders/",
            {**self.payload, "items": [{"product_id": 999999, "quantity": 1}]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Order.objects.count(), 0)

    def test_minimum_order_is_enforced(self):
        response = self.client.post(
            "/api/orders/",
            {**self.payload, "items": [{"product_id": self.cheap.pk, "quantity": 1}]},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("الحد الأدنى للطلب", str(response.data["items"]))
        self.assertEqual(Order.objects.count(), 0)

    def test_delivery_requires_address_area_and_valid_branch(self):
        cases = [
            ({"address": ""}, "address"),
            ({"area": ""}, "area"),
            ({"branch": self.inactive_branch.pk}, "branch"),
            ({"branch": 999999}, "branch"),
        ]
        for overrides, field in cases:
            with self.subTest(overrides=overrides):
                response = self.client.post(
                    "/api/orders/", {**self.payload, **overrides}, format="json"
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(field, response.data)
        self.assertEqual(Order.objects.count(), 0)

    def test_pickup_requires_an_active_branch(self):
        pickup = {**self.payload, "fulfillment_type": "pickup"}
        response = self.client.post("/api/orders/", pickup, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("branch", response.data)
        response = self.client.post(
            "/api/orders/", {**pickup, "branch": self.inactive_branch.pk}, format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("branch", response.data)

    def test_duplicate_product_lines_are_merged(self):
        payload = {
            **self.payload,
            "items": [
                {"product_id": self.product.pk, "quantity": 1},
                {"product_id": self.product.pk, "quantity": 2},
            ],
        }
        response = self.client.post("/api/orders/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(len(response.data["items"]), 1)
        self.assertEqual(response.data["items"][0]["quantity"], 3)
        self.assertEqual(response.data["subtotal"], "600.00")

    def test_customer_validation_errors_are_arabic(self):
        cases = [
            ({"phone": "abc"}, "رقم هاتف"),
            ({"customer_name": "أحمد 123"}, "أرقام"),
            ({"email": "not-an-email"}, "بريدًا إلكترونيًا"),
        ]
        for overrides, expected in cases:
            with self.subTest(overrides=overrides):
                response = self.client.post(
                    "/api/orders/", {**self.payload, **overrides}, format="json"
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(expected, str(response.data))

    def test_order_creation_is_throttled(self):
        with patch.object(OrderCreationThrottle, "get_rate", return_value="1/hour"):
            first = self.client.post("/api/orders/", self.payload, format="json")
            second = self.client.post("/api/orders/", self.payload, format="json")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertIn("طلبات كثيرة", str(second.data))

    def test_public_tracking_is_safe_and_reflects_status(self):
        created = self.client.post("/api/orders/", self.payload, format="json")
        order_number = created.data["order_number"]
        Order.objects.filter(order_number=order_number).update(status="preparing")
        response = self.client.get(f"/api/orders/{order_number}/track/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "preparing")
        self.assertEqual(response.data["status_display"], "جارٍ التحضير")
        self.assertEqual(response.data["items"][0]["product_name"], "كباب مشوي")
        for private_field in (
            "customer_name", "phone", "email", "address", "area", "notes"
        ):
            self.assertNotIn(private_field, response.data)
        self.assertEqual(
            self.client.get("/api/orders/not-a-uuid/track/").status_code,
            status.HTTP_404_NOT_FOUND,
        )


class SeedCommandTests(TestCase):
    def test_seed_is_idempotent_and_has_original_content(self):
        output = StringIO()
        call_command("seed_restaurant", stdout=output)
        call_command("seed_restaurant", stdout=output)
        self.assertEqual(RestaurantSettings.objects.count(), 1)
        self.assertEqual(Category.objects.count(), 6)
        self.assertEqual(Product.objects.count(), 16)
        self.assertEqual(Branch.objects.count(), 3)
        settings = RestaurantSettings.objects.get(pk=1)
        self.assertEqual(settings.delivery_fee, Decimal("35.00"))
        self.assertEqual(settings.minimum_order, Decimal("150.00"))
        self.assertEqual(settings.phone, "01000000000")
        self.assertTrue(all(
            Decimal("45.00") <= product.price <= Decimal("390.00")
            for product in Product.objects.all()
        ))
        kebab = Product.objects.get(slug="kebab-mashwi")
        self.assertEqual(kebab.image.name, "products/kebab-mashwi.webp")
        self.assertTrue(Category.objects.filter(name="الفطائر").exists())
        self.assertIn("16 صنفًا", output.getvalue())
