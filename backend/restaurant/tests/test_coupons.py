"""Coupon codes: discount maths, every rejection reason, usage limits and staff management."""
from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import status

from restaurant.models import Coupon, Order
from restaurant.services.coupons import compute_discount
from restaurant.services.orders import transition_order_status
from restaurant.tests.test_hours_options_zones import OrderingRulesBase


class CouponTests(OrderingRulesBase):
    def setUp(self):
        super().setUp()
        self.items = [{"product_id": self.kebab.pk, "quantity": 2, "option_ids": [self.quarter.pk]}]  # 200
        self.ten = Coupon.objects.create(code="hawy10", kind="percent", value=Decimal("10"))

    def order(self, code, **extra):
        return self.client.post(
            "/api/orders/", self.payload(self.items, coupon_code=code, **extra), format="json"
        )

    def check(self, code, subtotal="200.00", phone=""):
        return self.client.post(
            "/api/coupons/check/", {"code": code, "subtotal": subtotal, "phone": phone}, format="json"
        )

    # --- maths -----------------------------------------------------------------------------
    def test_codes_are_stored_upper_case_and_matched_case_insensitively(self):
        self.assertEqual(self.ten.code, "HAWY10")
        response = self.order("  hawy10 ")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["coupon_code"], "HAWY10")

    def test_percent_discount_applies_to_items_not_delivery(self):
        response = self.order("HAWY10")
        self.assertEqual(response.data["subtotal"], "200.00")
        self.assertEqual(response.data["discount"], "20.00")
        self.assertEqual(response.data["delivery_fee"], "35.00")
        self.assertEqual(response.data["total"], "215.00")
        order = Order.objects.get()
        self.assertEqual(order.coupon, self.ten)
        order.full_clean()  # total = subtotal - discount + delivery

    def test_percent_discount_is_capped_by_max_discount(self):
        coupon = Coupon(kind="percent", value=Decimal("50"), max_discount=Decimal("60.00"))
        self.assertEqual(compute_discount(coupon, Decimal("200.00")), Decimal("60.00"))
        self.assertEqual(compute_discount(coupon, Decimal("80.00")), Decimal("40.00"))

    def test_fixed_discount_never_exceeds_the_items(self):
        coupon = Coupon(kind="fixed", value=Decimal("500.00"))
        self.assertEqual(compute_discount(coupon, Decimal("120.00")), Decimal("120.00"))

    def test_minimum_order_uses_the_pre_discount_subtotal(self):
        Coupon.objects.create(code="BIG", kind="fixed", value=Decimal("150.00"))
        response = self.order("BIG")  # 200 - 150 = 50 < minimum 100, still allowed
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["total"], "85.00")

    # --- rejections ------------------------------------------------------------------------
    def assertRejected(self, response, text):
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST, response.data)
        self.assertIn(text, str(response.data["coupon_code"]))
        self.assertFalse(Order.objects.exists())

    def test_unknown_and_inactive_codes(self):
        self.assertRejected(self.order("NOPE"), "مش صحيح")
        self.ten.is_active = False
        self.ten.save()
        self.assertRejected(self.order("HAWY10"), "مش صحيح")

    def test_time_window(self):
        now = timezone.now()
        Coupon.objects.create(code="SOON", kind="fixed", value=Decimal("10"), starts_at=now + timedelta(days=1))
        Coupon.objects.create(code="OLD", kind="fixed", value=Decimal("10"), ends_at=now - timedelta(minutes=1))
        self.assertRejected(self.order("SOON"), "لسه مبدأش")
        self.assertRejected(self.order("OLD"), "انتهى")

    def test_minimum_subtotal_for_the_code(self):
        Coupon.objects.create(code="MIN300", kind="fixed", value=Decimal("30"), min_subtotal=Decimal("300"))
        self.assertRejected(self.order("MIN300"), "300.00")

    def test_total_uses_limit_and_cancelled_orders_give_the_use_back(self):
        Coupon.objects.create(code="ONCE", kind="fixed", value=Decimal("10"), max_uses=1, max_uses_per_phone=None)
        first = self.order("ONCE")
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        response = self.order("ONCE", phone="01198765432")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("خلص", str(response.data["coupon_code"]))
        transition_order_status(Order.objects.get(), "cancelled")
        self.assertEqual(self.order("ONCE", phone="01198765432").status_code, status.HTTP_201_CREATED)

    def test_per_phone_limit_matches_normalised_numbers(self):
        self.assertEqual(self.order("HAWY10").status_code, status.HTTP_201_CREATED)
        response = self.order("HAWY10", phone="+20 101 234 5678")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("قبل كده", str(response.data["coupon_code"]))
        self.assertEqual(self.order("HAWY10", phone="01198765432").status_code, status.HTTP_201_CREATED)

    def test_database_rejects_discount_above_subtotal(self):
        order = Order.objects.create(
            customer_name="أحمد", phone="01012345678", address="عنوان طويل كفاية", area="x",
            subtotal=Decimal("100.00"), total=Decimal("100.00"),
        )
        with self.assertRaises(IntegrityError), transaction.atomic():
            Order.objects.filter(pk=order.pk).update(discount=Decimal("150.00"))

    # --- check endpoint --------------------------------------------------------------------
    def test_check_endpoint_returns_rules_and_discount(self):
        Coupon.objects.create(code="CAP", kind="percent", value=Decimal("25"), max_discount=Decimal("40"), description="ربع الطلب")
        response = self.check("cap", "200.00")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response["Cache-Control"], "no-store")
        self.assertEqual(response.data, {
            "code": "CAP", "description": "ربع الطلب", "description_en": "", "kind": "percent", "value": "25.00",
            "max_discount": "40.00", "min_subtotal": "0.00", "discount": "40.00",
        })

    def test_check_endpoint_explains_rejections(self):
        response = self.check("NOPE")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("مش صحيح", str(response.data["code"]))
        self.order("HAWY10")
        self.assertIn("قبل كده", str(self.check("HAWY10", phone="01012345678").data["code"]))
        self.assertEqual(self.check("HAWY10").status_code, status.HTTP_200_OK)  # no phone yet

    def test_check_endpoint_is_throttled(self):
        cache.clear()
        codes = [self.check(f"GUESS{i}").status_code for i in range(32)]
        self.assertIn(status.HTTP_429_TOO_MANY_REQUESTS, codes)

    def test_tracking_shows_discount_but_not_customer_details(self):
        order = self.order("HAWY10").data
        tracked = self.client.get(f"/api/orders/{order['order_number']}/track/").data
        self.assertEqual(tracked["discount"], "20.00")
        self.assertNotIn("phone", tracked)

    # --- staff ----------------------------------------------------------------------------
    def test_staff_manage_coupons_with_usage_stats(self):
        staff = get_user_model().objects.create_user("staff", password="x", is_staff=True, is_superuser=True)
        self.client.force_authenticate(user=staff)
        created = self.client.post("/api/manage/coupons/", {
            "code": "ramadan-25", "kind": "percent", "value": "25", "max_discount": "50",
        }, format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertEqual(created.data["code"], "RAMADAN-25")
        bad = self.client.post("/api/manage/coupons/", {"code": "كود", "kind": "percent", "value": "120"}, format="json")
        self.assertEqual(set(bad.data), {"code"})
        bad = self.client.post("/api/manage/coupons/", {"code": "X1", "kind": "percent", "value": "120"}, format="json")
        self.assertIn("value", bad.data)
        dup = self.client.post("/api/manage/coupons/", {"code": "Hawy10", "kind": "fixed", "value": "5"}, format="json")
        self.assertIn("code", dup.data)

        self.client.force_authenticate(user=None)
        self.order("HAWY10")
        self.client.force_authenticate(user=staff)
        rows = {row["code"]: row for row in self.client.get("/api/manage/coupons/").data}
        self.assertEqual(rows["HAWY10"]["uses_count"], 1)
        self.assertEqual(rows["HAWY10"]["discount_total"], "20.00")
        self.assertEqual(rows["RAMADAN-25"]["uses_count"], 0)

        # used code is deactivated, unused one really deleted
        self.client.delete(f"/api/manage/coupons/{self.ten.pk}/")
        self.ten.refresh_from_db()
        self.assertFalse(self.ten.is_active)
        self.client.delete(f"/api/manage/coupons/{created.data['id']}/")
        self.assertFalse(Coupon.objects.filter(code="RAMADAN-25").exists())

    def test_customers_cannot_manage_coupons(self):
        response = self.client.get("/api/manage/coupons/")
        self.assertIn(response.status_code, (401, 403))
