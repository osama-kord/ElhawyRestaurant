"""Order code, idempotent creation, status timeline, ETA, caching and API docs."""
from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import override_settings
from rest_framework import status

from restaurant.models import Order, OrderStatusEvent

from .test_api import PublicEndpointTests


class OrderLifecycleTests(PublicEndpointTests):
    def setUp(self):
        super().setUp()
        cache.clear()

    def test_order_gets_short_code_timeline_and_eta(self):
        response = self.client.post("/api/orders/", self.order_payload(), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertRegex(response.data["code"], r"^\d{6}$")
        # Kebab takes 25 minutes + 30 minutes delivery by default.
        self.assertEqual(response.data["eta_minutes"], 55)
        self.assertEqual([e["status"] for e in response.data["timeline"]], ["pending"])
        self.assertEqual(
            response["Location"], f"/api/orders/{response.data['order_number']}/track/"
        )

    @override_settings(ORDER_DELIVERY_MINUTES=10)
    def test_pickup_eta_excludes_delivery_time(self):
        payload = self.order_payload(
            fulfillment_type="pickup", branch=self.branch.pk, address="", area=""
        )
        response = self.client.post("/api/orders/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data["eta_minutes"], 25)

    def test_idempotency_key_prevents_duplicate_orders(self):
        headers = {"HTTP_IDEMPOTENCY_KEY": "checkout-abc12345"}
        first = self.client.post("/api/orders/", self.order_payload(), format="json", **headers)
        second = self.client.post("/api/orders/", self.order_payload(), format="json", **headers)
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(second["Idempotent-Replayed"], "true")
        self.assertEqual(first.data["order_number"], second.data["order_number"])
        self.assertEqual(Order.objects.count(), 1)

    def test_invalid_idempotency_key_is_rejected(self):
        response = self.client.post(
            "/api/orders/", self.order_payload(), format="json",
            HTTP_IDEMPOTENCY_KEY="bad key!",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("idempotency_key", response.data)
        self.assertEqual(Order.objects.count(), 0)

    def test_status_changes_are_recorded_and_visible_when_tracking(self):
        created = self.client.post("/api/orders/", self.order_payload(), format="json")
        staff = get_user_model().objects.create_user("staff", password="x", is_staff=True)
        self.client.force_authenticate(user=staff)
        number = created.data["order_number"]
        for new_status in ("confirmed", "preparing"):
            response = self.client.post(
                f"/api/manage/orders/{number}/status/", {"status": new_status}, format="json"
            )
            self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.client.force_authenticate(user=None)
        track = self.client.get(f"/api/orders/{number}/track/")
        self.assertEqual(
            [e["status"] for e in track.data["timeline"]],
            ["pending", "confirmed", "preparing"],
        )
        self.assertEqual(track["Cache-Control"], "no-store")
        self.assertNotIn("phone", track.data)
        self.assertEqual(OrderStatusEvent.objects.count(), 3)

    def test_manage_search_by_short_code(self):
        created = self.client.post("/api/orders/", self.order_payload(), format="json")
        staff = get_user_model().objects.create_user("staff", password="x", is_staff=True)
        self.client.force_authenticate(user=staff)
        response = self.client.get("/api/manage/orders/", {"search": f"#{created.data['code']}"})
        self.assertEqual(response.data["count"], 1)

    def test_public_catalogue_is_cacheable(self):
        for url in ("/api/settings/", "/api/categories/", "/api/products/", "/api/branches/"):
            response = self.client.get(url)
            self.assertIn("max-age=60", response["Cache-Control"], url)

    def test_openapi_schema_is_served(self):
        response = self.client.get("/api/schema/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn(b"/api/orders/", response.content)


# Run only the lifecycle tests here; the inherited public tests already run in test_api.
for _name in [n for n in dir(PublicEndpointTests) if n.startswith("test_")]:
    if _name not in OrderLifecycleTests.__dict__:
        setattr(OrderLifecycleTests, _name, None)
