"""Kitchen screen: the kitchen role, what the board shows, and start / ready / undo."""
import json
from datetime import timedelta
from unittest import mock

import http_ece
from django.contrib.auth.models import Group
from django.test import override_settings
from django.utils import timezone
from rest_framework import status

from restaurant.models import ActivityLog, Branch, Order, PushSubscription
from restaurant.permissions import KITCHEN_GROUP
from restaurant.services.orders import transition_order_status
from restaurant.tests.test_push import VAPID, browser, ok
from restaurant.tests.test_roles_menu import RolesBase, User, login


class KitchenBase(RolesBase):
    def setUp(self):
        super().setUp()
        self.chef = User.objects.create_user("chef", password="Strong-pass-9876", is_staff=True, first_name="عم سيد")
        self.chef.groups.add(Group.objects.get_or_create(name=KITCHEN_GROUP)[0])
        self.kebab.preparation_minutes = 25
        self.kebab.save()
        self.branch = Branch.objects.create(name="فرع مدينة نصر", slug="nasr", address="مدينة نصر", phone="01000000000")

    def place(self, status_value="confirmed", **extra) -> Order:
        items = [{"product_id": self.kebab.pk, "quantity": 2, "option_ids": [self.half.pk, self.tahini.pk]}]
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post("/api/orders/", self.payload(items, notes="من غير بصل", **extra), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        order = Order.objects.get(order_number=response.data["order_number"])
        for step in {"confirmed": ["confirmed"], "preparing": ["confirmed", "preparing"], "pending": []}[status_value]:
            transition_order_status(order, step)
        return order

    def board(self, user=None):
        response = login(user or self.chef).get("/api/kitchen/orders/")
        self.assertEqual(response.status_code, 200)
        return response.data

    def act(self, order, action, user=None):
        return login(user or self.chef).post(f"/api/kitchen/orders/{order.order_number}/{action}/")


class KitchenRoleTests(KitchenBase):
    def test_kitchen_account_sees_only_the_kitchen(self):
        self.assertEqual(login(self.chef).get("/api/auth/me/").data["role"], "kitchen")
        chef = login(self.chef)
        for url in ("/api/manage/orders/", "/api/manage/products/", "/api/manage/settings/", "/api/manage/stats/", "/api/manage/categories/"):
            with self.subTest(url=url):
                self.assertEqual(chef.get(url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(chef.post("/api/manage/push/", {}, format="json").status_code, status.HTTP_403_FORBIDDEN)

    def test_everyone_on_staff_can_open_the_board_but_customers_cannot(self):
        for user in (self.chef, self.cashier, self.manager):
            self.assertEqual(login(user).get("/api/kitchen/orders/").status_code, 200)
        customer = User.objects.create_user("eater", password="Strong-pass-9876")
        self.assertEqual(login(customer).get("/api/kitchen/orders/").status_code, 403)
        self.assertIn(self.client.get("/api/kitchen/orders/").status_code, (401, 403))

    def test_managers_create_kitchen_accounts_and_switch_roles(self):
        manager = login(self.manager)
        response = manager.post("/api/manage/staff/", {"username": "grill", "name": "الشوّاي", "password": "Kitchen-2026!", "role": "kitchen"}, format="json")
        self.assertEqual(response.data["role"], "kitchen")
        grill = User.objects.get(username="grill")
        self.assertEqual(manager.patch(f"/api/manage/staff/{grill.pk}/", {"role": "manager"}, format="json").data["role"], "manager")
        self.assertEqual(list(grill.groups.values_list("name", flat=True)), ["managers"])
        self.assertEqual(manager.patch(f"/api/manage/staff/{grill.pk}/", {"role": "cashier"}, format="json").data["role"], "cashier")
        self.assertFalse(grill.groups.exists())


class KitchenBoardTests(KitchenBase):
    def test_board_lists_confirmed_and_cooking_orders_oldest_first_without_private_details(self):
        self.place("pending")
        first = self.place("confirmed")
        second = self.place("preparing", fulfillment_type="pickup", branch=self.branch.pk)
        data = self.board()
        self.assertEqual(data["pending_count"], 1)
        self.assertEqual([o["code"] for o in data["orders"]], [first.code, second.code])
        ticket = data["orders"][0]
        self.assertEqual(ticket["items"], [{"id": first.items.get().id, "name": "كباب", "quantity": 2, "options": ["نص كيلو", "طحينة"]}])
        self.assertEqual(ticket["notes"], "من غير بصل")
        self.assertEqual(ticket["target_minutes"], 25)
        self.assertEqual(ticket["customer_first_name"], "")  # delivery: no name needed
        text = json.dumps(data, ensure_ascii=False)
        for private in (first.phone, first.address, str(first.total), "subtotal", "price"):
            self.assertNotIn(private, text)
        self.assertIsNotNone(data["orders"][1]["started_at"])
        self.assertEqual(data["orders"][1]["customer_first_name"], "أحمد")  # pickup: called out by name
        self.assertEqual(data["orders"][1]["fulfillment_type"], "pickup")

    def test_start_ready_and_undo(self):
        order = self.place("confirmed")
        response = self.act(order, "start")
        self.assertEqual(response.data["status"], "preparing")
        self.act(order, "start")  # tapping twice is harmless
        response = self.act(order, "ready")
        self.assertIsNotNone(response.data["ready_at"])
        data = self.board()
        self.assertEqual(data["orders"], [])
        self.assertEqual([o["code"] for o in data["ready"]], [order.code])
        self.assertIsNotNone(login(self.cashier).get(f"/api/manage/orders/{order.order_number}/").data["kitchen_ready_at"])
        self.act(order, "undo-ready")
        self.assertEqual([o["code"] for o in self.board()["orders"]], [order.code])
        self.assertEqual(
            list(ActivityLog.objects.filter(action__startswith="order.").exclude(actor=None).values_list("summary", flat=True).order_by("id")),
            [f"المطبخ بدأ يحضّر الطلب #{order.code}", f"الطلب #{order.code} جاهز من المطبخ", f"رجوع الطلب #{order.code} للمطبخ تاني"],
        )
        self.assertEqual(ActivityLog.objects.filter(action="order.ready").get().actor, self.chef)

    def test_ready_straight_from_confirmed_moves_through_preparing(self):
        order = self.place("confirmed")
        self.assertEqual(self.act(order, "ready").data["status"], "preparing")
        self.assertEqual(list(order.status_events.values_list("status", flat=True)), ["pending", "confirmed", "preparing"])

    def test_refusals(self):
        pending = self.place("pending")
        self.assertEqual(self.act(pending, "start").status_code, status.HTTP_409_CONFLICT)
        order = self.place("confirmed")
        self.assertEqual(self.act(order, "undo-ready").status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(self.act(order, "explode").status_code, status.HTTP_404_NOT_FOUND)
        self.act(order, "ready")
        Order.objects.filter(pk=order.pk).update(kitchen_ready_at=timezone.now() - timedelta(minutes=30))
        self.assertEqual(self.act(order, "undo-ready").status_code, status.HTTP_409_CONFLICT)

    def test_cancelled_orders_warn_the_kitchen(self):
        cooking = self.place("preparing")
        never_seen = self.place("pending")
        transition_order_status(cooking, "cancelled")
        transition_order_status(never_seen, "cancelled")
        data = self.board()
        self.assertEqual([o["code"] for o in data["cancelled"]], [cooking.code])
        self.assertEqual(data["orders"], [])
        self.assertEqual(self.act(cooking, "ready").status_code, status.HTTP_409_CONFLICT)

    @override_settings(**VAPID)
    def test_pickup_customers_hear_their_order_is_ready(self):
        pickup = self.place("preparing", fulfillment_type="pickup", branch=self.branch.pk)
        delivery = self.place("preparing")
        subs = {}
        for order in (pickup, delivery):
            sub, key, auth = browser(f"https://fcm.googleapis.com/fcm/send/{order.code}")
            PushSubscription.objects.create(audience="customer", order=order, endpoint=sub["endpoint"], **sub["keys"])
            subs[sub["endpoint"]] = (key, auth)
        with mock.patch("requests.post", return_value=ok()) as post, self.captureOnCommitCallbacks(execute=True):
            self.act(pickup, "ready")
            self.act(delivery, "ready")
        self.assertEqual([call.args[0] for call in post.call_args_list], [f"https://fcm.googleapis.com/fcm/send/{pickup.code}"])
        key, auth = subs[post.call_args.args[0]]
        message = json.loads(http_ece.decrypt(post.call_args.kwargs["data"], private_key=key, auth_secret=auth, version="aes128gcm"))
        self.assertEqual(message["title"], "طلبك جاهز للاستلام 🎉")
