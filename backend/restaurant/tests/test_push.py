"""Web Push: subscribing safely, who hears about what, and forgetting dead devices."""
import base64
import json
import os
from unittest import mock

import http_ece
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric import ec
from io import StringIO

from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.core.cache import cache
from django.test import override_settings
from rest_framework import status

from restaurant.models import Order, PushSubscription
from restaurant.services.orders import transition_order_status
from restaurant.services.push import generate_vapid_keys
from restaurant.tests.test_hours_options_zones import OrderingRulesBase

PUBLIC, PRIVATE = generate_vapid_keys()
VAPID = {"VAPID_PUBLIC_KEY": PUBLIC, "VAPID_PRIVATE_KEY": PRIVATE, "VAPID_SUBJECT": "https://elhawy.example.com"}


def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def browser(endpoint="https://fcm.googleapis.com/fcm/send/abc123"):
    """A fake browser subscription with real keys, so we can decrypt what the server sends."""
    key = ec.generate_private_key(ec.SECP256R1())
    auth = os.urandom(16)
    public = key.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    return {"endpoint": endpoint, "keys": {"p256dh": b64(public), "auth": b64(auth)}}, key, auth


def ok(status_code=201):
    response = mock.Mock(status_code=status_code, text="", headers={})
    return response


@override_settings(**VAPID)
class PushTests(OrderingRulesBase):
    def setUp(self):
        super().setUp()
        cache.clear()
        self.staff = get_user_model().objects.create_user("chef", password="pass12345", is_staff=True)
        self.items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.quarter.pk]}]

    def place_order(self):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post("/api/orders/", self.payload(self.items), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return Order.objects.get(order_number=response.data["order_number"])

    def subscribe(self, order, sub):
        return self.client.post(f"/api/orders/{order.order_number}/push/", sub, format="json")

    # --- subscribing ---------------------------------------------------------------------
    def test_public_key_endpoint(self):
        response = self.client.get("/api/push/key/")
        self.assertEqual(response.data, {"enabled": True, "public_key": PUBLIC})
        with override_settings(VAPID_PUBLIC_KEY="", VAPID_PRIVATE_KEY=""):
            self.assertEqual(self.client.get("/api/push/key/").data, {"enabled": False, "public_key": ""})

    def test_customer_subscribes_to_their_order(self):
        order = self.place_order()
        sub, _, _ = browser()
        self.assertEqual(self.subscribe(order, sub).status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.subscribe(order, sub).status_code, status.HTTP_201_CREATED)  # same device: no duplicate
        self.assertEqual(order.push_subscriptions.count(), 1)
        response = self.client.delete(f"/api/orders/{order.order_number}/push/", {"endpoint": sub["endpoint"]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(order.push_subscriptions.exists())

    def test_only_real_push_services_are_accepted(self):
        order = self.place_order()
        for endpoint in ("https://evil.example.com/hook", "http://fcm.googleapis.com/fcm/send/x",
                         "https://fcm.googleapis.com.evil.com/x", "https://169.254.169.254/latest"):
            with self.subTest(endpoint=endpoint):
                sub, _, _ = browser(endpoint)
                self.assertEqual(self.subscribe(order, sub).status_code, status.HTTP_400_BAD_REQUEST)
        sub, _, _ = browser("https://web.push.apple.com/QGuQ")
        self.assertEqual(self.subscribe(order, sub).status_code, status.HTTP_201_CREATED)
        bad_keys = {"endpoint": "https://fcm.googleapis.com/fcm/send/z", "keys": {"p256dh": "<script>" * 12, "auth": "x" * 20}}
        self.assertEqual(self.subscribe(order, bad_keys).status_code, status.HTTP_400_BAD_REQUEST)

    def test_finished_orders_unknown_orders_and_device_limit(self):
        order = self.place_order()
        for index in range(5):
            sub, _, _ = browser(f"https://fcm.googleapis.com/fcm/send/device{index}")
            self.assertEqual(self.subscribe(order, sub).status_code, status.HTTP_201_CREATED)
        sub, _, _ = browser("https://fcm.googleapis.com/fcm/send/device6")
        self.assertEqual(self.subscribe(order, sub).status_code, status.HTTP_400_BAD_REQUEST)
        Order.objects.filter(pk=order.pk).update(status="completed")
        self.assertEqual(self.subscribe(order, sub).status_code, status.HTTP_400_BAD_REQUEST)
        response = self.client.post("/api/orders/00000000-0000-0000-0000-000000000000/push/", sub, format="json")
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    @override_settings(VAPID_PUBLIC_KEY="", VAPID_PRIVATE_KEY="")
    def test_disabled_server_says_so(self):
        order = self.place_order()
        sub, _, _ = browser()
        response = self.subscribe(order, sub)
        self.assertEqual(response.status_code, status.HTTP_503_SERVICE_UNAVAILABLE)
        self.assertEqual(response.data["code"], "push_disabled")

    def test_staff_devices_need_a_staff_login(self):
        sub, _, _ = browser()
        self.assertIn(self.client.post("/api/manage/push/", sub, format="json").status_code, (401, 403))
        self.client.force_login(self.staff)
        self.assertEqual(self.client.post("/api/manage/push/", sub, format="json").status_code, status.HTTP_201_CREATED)
        self.assertEqual(PushSubscription.objects.get().user, self.staff)
        self.client.delete("/api/manage/push/", {"endpoint": sub["endpoint"]}, format="json")
        self.assertFalse(PushSubscription.objects.exists())

    # --- sending -------------------------------------------------------------------------
    def test_staff_hear_about_new_orders_with_an_encrypted_message(self):
        sub, key, auth = browser()
        PushSubscription.objects.create(audience="staff", user=self.staff, endpoint=sub["endpoint"], **sub["keys"])
        with mock.patch("requests.post", return_value=ok()) as post:
            order = self.place_order()
        post.assert_called_once()
        args, kwargs = post.call_args
        self.assertEqual(args[0], sub["endpoint"])
        headers = {name.lower(): value for name, value in kwargs["headers"].items()}
        self.assertRegex(headers["authorization"], r"^vapid t=[\w.-]+, ?k=" + PUBLIC + "$")
        self.assertEqual(headers["content-encoding"], "aes128gcm")
        self.assertEqual(headers["urgency"], "high")
        message = json.loads(http_ece.decrypt(kwargs["data"], private_key=key, auth_secret=auth, version="aes128gcm"))
        self.assertEqual(message["title"], f"طلب جديد #{order.code} 🔔")
        self.assertIn(order.customer_name, message["body"])
        self.assertEqual(message["url"], "/dashboard")
        self.assertIsNotNone(PushSubscription.objects.get().last_sent_at)

    def test_customer_hears_each_status_change_then_is_forgotten(self):
        order = self.place_order()
        sub, key, auth = browser()
        self.subscribe(order, sub)
        titles = []
        for new_status in ("confirmed", "preparing", "on_the_way", "completed"):
            with mock.patch("requests.post", return_value=ok()) as post, self.captureOnCommitCallbacks(execute=True):
                transition_order_status(order, new_status)
            data = post.call_args.kwargs["data"]
            message = json.loads(http_ece.decrypt(data, private_key=key, auth_secret=auth, version="aes128gcm"))
            self.assertEqual(message["url"], f"/order-success/{order.order_number}")
            titles.append(message["title"])
        self.assertEqual(titles, ["طلبك اتأكد ✅", "طلبك على النار 🔥", "طلبك في الطريق 🛵", "بالهنا والشفا 😋"])
        self.assertFalse(order.push_subscriptions.exists())  # order finished: subscription removed

    def test_expired_devices_are_removed_and_errors_never_break_ordering(self):
        gone, _, _ = browser("https://fcm.googleapis.com/fcm/send/gone")
        flaky, _, _ = browser("https://fcm.googleapis.com/fcm/send/flaky")
        PushSubscription.objects.create(audience="staff", user=self.staff, endpoint=gone["endpoint"], **gone["keys"])
        PushSubscription.objects.create(audience="staff", user=self.staff, endpoint=flaky["endpoint"], **flaky["keys"])

        def reply(endpoint, **kwargs):
            if endpoint.endswith("gone"):
                return mock.Mock(status_code=410, text="expired", headers={})
            raise ConnectionError("network down")

        with mock.patch("requests.post", side_effect=reply):
            self.place_order()
        self.assertEqual(list(PushSubscription.objects.values_list("endpoint", flat=True)), [flaky["endpoint"]])
        self.assertEqual(PushSubscription.objects.get().failures, 1)

    @override_settings(VAPID_PUBLIC_KEY="", VAPID_PRIVATE_KEY="")
    def test_nothing_is_sent_when_push_is_off(self):
        PushSubscription.objects.create(audience="staff", user=self.staff, endpoint="https://fcm.googleapis.com/fcm/send/x",
                                        p256dh="a" * 87, auth="b" * 22)
        with mock.patch("requests.post") as post:
            self.place_order()
        post.assert_not_called()

    def test_demo_orders_send_nothing(self):
        sub, _, _ = browser()
        PushSubscription.objects.create(audience="staff", user=self.staff, endpoint=sub["endpoint"], **sub["keys"])
        call_command("prepare_demo", "--days", "1", "--seed", "1", "--keep-menu", stdout=StringIO())
        demo = Order.objects.filter(status="pending").first()
        with mock.patch("requests.post") as post, self.captureOnCommitCallbacks(execute=True):
            transition_order_status(demo, "confirmed")
        post.assert_not_called()
