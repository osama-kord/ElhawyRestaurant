"""prepare_demo: sample orders that look real, add up, and come off cleanly."""
from decimal import Decimal
from io import StringIO

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import TestCase, override_settings

from restaurant.models import Branch, Coupon, DiningTable, Order, OrderStatusEvent, RestaurantSettings, WhatsAppNotification
from restaurant.services.demo import is_demo_order
from restaurant.services.orders import transition_order_status


def run(*args):
    out = StringIO()
    call_command("prepare_demo", "--seed", "3", *args, stdout=out)
    return out.getvalue()


class PrepareDemoTests(TestCase):
    def test_builds_menu_coupons_and_consistent_orders(self):
        output = run("--days", "5")
        self.assertIn("الديمو جاهز", output)
        orders = Order.objects.all()
        self.assertGreater(orders.count(), 30)
        self.assertTrue(all(is_demo_order(order) for order in orders))
        self.assertEqual(set(Coupon.objects.values_list("code", flat=True)), {"HAWY10", "AHLAN25"})
        for order in orders.prefetch_related("items"):
            order.full_clean()  # totals, addresses and branches all valid
            items = sum((item.line_total for item in order.items.all()), Decimal("0"))
            self.assertEqual(order.subtotal, items)
            self.assertTrue(order.items.exists())
        # Six orders are live in the dashboard, each with a believable timeline.
        live = orders.exclude(status__in=["completed", "cancelled"])
        self.assertEqual(live.count(), 6)
        on_the_way = live.get(status="on_the_way")
        self.assertEqual(on_the_way.fulfillment_type, "delivery")
        self.assertEqual(
            list(OrderStatusEvent.objects.filter(order=on_the_way).values_list("status", flat=True)),
            ["pending", "confirmed", "preparing", "on_the_way"],
        )
        self.assertTrue(orders.filter(status="completed").exists())
        # Tables 1–8 in each branch, and some orders came from them by QR.
        self.assertIn("ترابيزة", output)
        self.assertEqual(DiningTable.objects.count(), 8 * Branch.objects.filter(is_active=True).count())
        dine_in = orders.filter(fulfillment_type="dine_in")
        self.assertTrue(dine_in.exists())
        self.assertTrue(all(o.table and o.table_label == o.table.label and o.branch_id == o.table.branch_id for o in dine_in))

    def test_no_demo_wording_and_wide_opening_hours(self):
        run("--days", "1", "--phone", "0122 333 4444")
        restaurant = RestaurantSettings.get_solo()
        self.assertNotIn("تجريبي", restaurant.address + str(restaurant.opening_hours))
        self.assertEqual(restaurant.phone, "01223334444")
        self.assertEqual(restaurant.whatsapp, "01223334444")
        self.assertTrue(restaurant.is_accepting_orders)
        self.assertEqual(restaurant.opens_at.hour, 10)

    def test_rerun_replaces_and_clear_keeps_real_orders(self):
        run("--days", "2")
        first = Order.objects.count()
        real = Order.objects.first()
        Order.objects.filter(pk=real.pk).update(idempotency_key="real-checkout-key")
        run("--days", "2")
        self.assertEqual(Order.objects.count(), first + 1)  # old samples replaced (same seed), real one kept
        output = run("--clear")
        self.assertIn("اتمسح", output)
        self.assertEqual(list(Order.objects.values_list("pk", flat=True)), [real.pk])

    def test_rejects_bad_input(self):
        with self.assertRaises(CommandError):
            run("--days", "0")
        with self.assertRaises(Exception):
            run("--phone", "abc")

    @override_settings(
        WHATSAPP_ENABLED=True, WHATSAPP_ACCESS_TOKEN="test-token", WHATSAPP_PHONE_NUMBER_ID="123456",
        WHATSAPP_CUSTOMER_TEMPLATE="order_status", WHATSAPP_ADMIN_TEMPLATE="new_order",
        WHATSAPP_ADMIN_RECIPIENTS=["201000000000"],
    )
    def test_demo_orders_never_message_anyone(self):
        run("--days", "1")
        order = Order.objects.get(status="pending", created_at=Order.objects.filter(status="pending").latest("created_at").created_at)
        transition_order_status(order, "confirmed")
        self.assertFalse(WhatsAppNotification.objects.exists())
