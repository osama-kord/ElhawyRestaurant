"""Opening hours, product options and delivery zones."""
from datetime import datetime, time
from decimal import Decimal
from unittest.mock import patch

from django.contrib.auth import get_user_model
from django.core.cache import cache
from django.test import TestCase
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APITestCase

from restaurant.models import (
    Category,
    DeliveryZone,
    Order,
    Product,
    ProductOption,
    ProductOptionGroup,
    RestaurantSettings,
)
from restaurant.services.hours import hours_status


def cairo(year, month, day, hour, minute=0):
    return timezone.make_aware(datetime(year, month, day, hour, minute))


class HoursLogicTests(TestCase):
    """2026-12-21 is a Monday (weekday 0)."""

    def setUp(self):
        self.settings = RestaurantSettings.get_solo()
        self.settings.opens_at = time(12, 0)
        self.settings.closes_at = time(2, 0)
        self.settings.closed_days = []
        self.settings.save()

    def test_open_during_shift(self):
        result = hours_status(self.settings, cairo(2026, 12, 21, 18))
        self.assertTrue(result.is_open)
        self.assertTrue(result.accepting_orders)
        self.assertEqual(result.closes_at, cairo(2026, 12, 22, 2))

    def test_open_after_midnight_belongs_to_previous_shift(self):
        result = hours_status(self.settings, cairo(2026, 12, 22, 1, 30))
        self.assertTrue(result.is_open)
        self.assertEqual(result.closes_at, cairo(2026, 12, 22, 2))

    def test_closed_in_the_morning_with_next_opening(self):
        result = hours_status(self.settings, cairo(2026, 12, 22, 9))
        self.assertFalse(result.is_open)
        self.assertEqual(result.next_open_at, cairo(2026, 12, 22, 12))

    def test_closed_day_skips_to_next_shift(self):
        self.settings.closed_days = [1]  # Tuesday
        result = hours_status(self.settings, cairo(2026, 12, 22, 15))
        self.assertFalse(result.is_open)
        self.assertEqual(result.next_open_at, cairo(2026, 12, 23, 12))

    def test_monday_shift_still_runs_past_midnight_into_closed_tuesday(self):
        self.settings.closed_days = [1]
        self.assertTrue(hours_status(self.settings, cairo(2026, 12, 22, 1)).is_open)

    def test_same_open_and_close_time_means_24_hours(self):
        self.settings.opens_at = self.settings.closes_at = time(0, 0)
        self.assertTrue(hours_status(self.settings, cairo(2026, 12, 22, 9)).is_open)

    def test_pause_keeps_open_but_stops_orders(self):
        self.settings.is_accepting_orders = False
        self.settings.pause_message = "زحمة، ارجعلنا بعد ربع ساعة"
        result = hours_status(self.settings, cairo(2026, 12, 21, 18))
        self.assertTrue(result.is_open)
        self.assertFalse(result.accepting_orders)
        self.assertEqual(result.message, "زحمة، ارجعلنا بعد ربع ساعة")


class OrderingRulesBase(APITestCase):
    def setUp(self):
        cache.clear()
        self.settings = RestaurantSettings.objects.create(
            opens_at=time(0, 0), closes_at=time(0, 0), minimum_order=Decimal("100.00"),
            delivery_fee=Decimal("35.00"),
        )
        category = Category.objects.create(name="المشويات", slug="grills")
        self.kebab = Product.objects.create(
            category=category, name="كباب", slug="kebab", price=Decimal("100.00"),
            preparation_minutes=20,
        )
        self.size = ProductOptionGroup.objects.create(
            product=self.kebab, name="الحجم", min_select=1, max_select=1
        )
        self.quarter = ProductOption.objects.create(group=self.size, name="ربع كيلو")
        self.half = ProductOption.objects.create(
            group=self.size, name="نص كيلو", price_delta=Decimal("90.00")
        )
        self.extras = ProductOptionGroup.objects.create(
            product=self.kebab, name="إضافات", min_select=0, max_select=2
        )
        self.bread = ProductOption.objects.create(
            group=self.extras, name="عيش زيادة", price_delta=Decimal("10.00")
        )
        self.tahini = ProductOption.objects.create(
            group=self.extras, name="طحينة", price_delta=Decimal("15.00")
        )
        self.pickles = ProductOption.objects.create(group=self.extras, name="مخلل")

    def payload(self, items, **extra):
        data = {
            "customer_name": "أحمد محمد", "phone": "01012345678",
            "address": "شارع عباس العقاد عمارة 4", "area": "مدينة نصر",
            "fulfillment_type": "delivery", "payment_method": "cash", "items": items,
        }
        data.update(extra)
        return data


class ProductOptionTests(OrderingRulesBase):
    def test_product_api_lists_option_groups(self):
        response = self.client.get("/api/products/kebab/")
        groups = response.data["option_groups"]
        self.assertEqual([g["name"] for g in groups], ["الحجم", "إضافات"])
        self.assertEqual(groups[0]["min_select"], 1)
        self.assertEqual(groups[0]["options"][1]["price_delta"], "90.00")

    def test_options_are_priced_on_the_server(self):
        items = [{"product_id": self.kebab.pk, "quantity": 2,
                  "option_ids": [self.half.pk, self.bread.pk, self.tahini.pk]}]
        response = self.client.post("/api/orders/", self.payload(items), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        line = response.data["items"][0]
        self.assertEqual(line["unit_price"], "215.00")  # 100 + 90 + 10 + 15
        self.assertEqual(line["line_total"], "430.00")
        self.assertEqual([o["name"] for o in line["options"]], ["نص كيلو", "عيش زيادة", "طحينة"])
        self.assertEqual(response.data["subtotal"], "430.00")

    def test_required_group_must_be_chosen(self):
        items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": []}]
        response = self.client.post("/api/orders/", self.payload(items), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["items"]["0"]["option_ids"], "اختر الحجم.")

    def test_group_maximum_is_enforced(self):
        items = [{"product_id": self.kebab.pk, "quantity": 1,
                  "option_ids": [self.quarter.pk, self.bread.pk, self.tahini.pk, self.pickles.pk]}]
        response = self.client.post("/api/orders/", self.payload(items), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("2 كحد أقصى", response.data["items"]["0"]["option_ids"])

    def test_option_from_another_product_is_rejected(self):
        other = Product.objects.create(
            category=self.kebab.category, name="كفتة", slug="kofta", price=Decimal("120.00")
        )
        foreign = ProductOption.objects.create(
            group=ProductOptionGroup.objects.create(product=other, name="صوص"), name="ثومية"
        )
        items = [{"product_id": self.kebab.pk, "quantity": 1,
                  "option_ids": [self.quarter.pk, foreign.pk]}]
        response = self.client.post("/api/orders/", self.payload(items), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_unavailable_option_is_rejected(self):
        self.half.is_available = False
        self.half.save()
        items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.half.pk]}]
        response = self.client.post("/api/orders/", self.payload(items), format="json")
        self.assertIn("غير متاح", response.data["items"]["0"]["option_ids"])

    def test_same_product_with_different_options_stays_separate(self):
        items = [
            {"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.quarter.pk]},
            {"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.half.pk]},
            {"product_id": self.kebab.pk, "quantity": 2, "option_ids": [self.quarter.pk]},
        ]
        response = self.client.post("/api/orders/", self.payload(items), format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        quantities = sorted((i["unit_price"], i["quantity"]) for i in response.data["items"])
        self.assertEqual(quantities, [("100.00", 3), ("190.00", 1)])

    def test_duplicate_option_ids_rejected(self):
        items = [{"product_id": self.kebab.pk, "quantity": 1,
                  "option_ids": [self.quarter.pk, self.quarter.pk]}]
        response = self.client.post("/api/orders/", self.payload(items), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)


class DeliveryZoneTests(OrderingRulesBase):
    def setUp(self):
        super().setUp()
        self.near = DeliveryZone.objects.create(name="مدينة نصر", fee=Decimal("25.00"))
        self.far = DeliveryZone.objects.create(
            name="التجمع الخامس", fee=Decimal("60.00"), minimum_order=Decimal("250.00"),
            extra_minutes=15,
        )
        self.items = [{"product_id": self.kebab.pk, "quantity": 2, "option_ids": [self.quarter.pk]}]

    def test_public_zone_list_hides_inactive(self):
        DeliveryZone.objects.create(name="مقفولة", fee=Decimal("10.00"), is_active=False)
        response = self.client.get("/api/delivery-zones/")
        self.assertEqual([z["name"] for z in response.data], ["التجمع الخامس", "مدينة نصر"])
        self.assertTrue(self.client.get("/api/settings/").data["has_delivery_zones"])

    def test_zone_required_when_zones_exist(self):
        response = self.client.post("/api/orders/", self.payload(self.items), format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("delivery_zone", response.data)

    def test_zone_sets_fee_area_and_eta(self):
        payload = self.payload(self.items, delivery_zone=self.near.pk, area="")
        response = self.client.post("/api/orders/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["delivery_fee"], "25.00")
        self.assertEqual(response.data["total"], "225.00")
        self.assertEqual(response.data["area"], "مدينة نصر")
        self.assertEqual(response.data["delivery_zone_name"], "مدينة نصر")
        self.assertEqual(response.data["eta_minutes"], 20 + 30)

    def test_zone_minimum_order_and_extra_minutes(self):
        response = self.client.post(
            "/api/orders/", self.payload(self.items, delivery_zone=self.far.pk), format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("250.00", str(response.data["items"]))
        items = [{"product_id": self.kebab.pk, "quantity": 3, "option_ids": [self.quarter.pk]}]
        response = self.client.post(
            "/api/orders/", self.payload(items, delivery_zone=self.far.pk), format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["eta_minutes"], 20 + 30 + 15)

    def test_inactive_zone_rejected(self):
        self.near.is_active = False
        self.near.save()
        response = self.client.post(
            "/api/orders/", self.payload(self.items, delivery_zone=self.near.pk), format="json"
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_pickup_ignores_zones(self):
        from restaurant.models import Branch
        branch = Branch.objects.create(name="فرع", slug="b", address="عنوان الفرع", phone="01000000000")
        payload = self.payload(self.items, fulfillment_type="pickup", branch=branch.pk,
                               delivery_zone=self.far.pk)
        response = self.client.post("/api/orders/", payload, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["delivery_fee"], "0.00")
        self.assertIsNone(response.data["delivery_zone"])

    def test_staff_manage_zones_and_soft_delete_used_zone(self):
        staff = get_user_model().objects.create_user("staff", password="x", is_staff=True, is_superuser=True)
        self.client.force_authenticate(user=staff)
        created = self.client.post(
            "/api/manage/delivery-zones/", {"name": "مصر الجديدة", "fee": "30.00"}, format="json"
        )
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        duplicate = self.client.post(
            "/api/manage/delivery-zones/", {"name": "مصر الجديدة", "fee": "10.00"}, format="json"
        )
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)
        # unused zone is really deleted
        self.client.delete(f"/api/manage/delivery-zones/{created.data['id']}/")
        self.assertFalse(DeliveryZone.objects.filter(name="مصر الجديدة").exists())
        # used zone is only deactivated
        self.client.force_authenticate(user=None)
        self.client.post("/api/orders/", self.payload(self.items, delivery_zone=self.near.pk), format="json")
        self.client.force_authenticate(user=staff)
        self.client.delete(f"/api/manage/delivery-zones/{self.near.pk}/")
        self.near.refresh_from_db()
        self.assertFalse(self.near.is_active)
        self.assertEqual(Order.objects.filter(delivery_zone=self.near).count(), 1)

    def test_staff_order_list_shows_zone_and_options_without_extra_queries(self):
        for _ in range(3):
            self.client.post(
                "/api/orders/", self.payload(self.items, delivery_zone=self.near.pk), format="json"
            )
        staff = get_user_model().objects.create_user("staff", password="x", is_staff=True, is_superuser=True)
        self.client.force_authenticate(user=staff)
        self.client.get("/api/manage/orders/")  # warm caches (settings, session)
        # count, page, items, timeline, settings (+ savepoint pair); constant in the page size
        with self.assertNumQueries(7):
            response = self.client.get("/api/manage/orders/")
        rows = response.data["results"]
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0]["delivery_zone_name"], "مدينة نصر")
        self.assertEqual(rows[0]["items"][0]["options"][0]["name"], self.quarter.name)

    def test_customers_cannot_manage_zones(self):
        response = self.client.post("/api/manage/delivery-zones/", {"name": "x", "fee": "1"}, format="json")
        self.assertIn(response.status_code, (401, 403))


class ClosedRestaurantTests(OrderingRulesBase):
    def setUp(self):
        super().setUp()
        self.items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.quarter.pk]}]

    def test_orders_rejected_when_paused(self):
        self.settings.is_accepting_orders = False
        self.settings.pause_message = "موقفين الطلبات ربع ساعة"
        self.settings.save()
        response = self.client.post("/api/orders/", self.payload(self.items), format="json")
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["code"], "restaurant_closed")
        self.assertEqual(response.data["detail"], "موقفين الطلبات ربع ساعة")
        self.assertEqual(Order.objects.count(), 0)

    def test_orders_rejected_outside_hours(self):
        self.settings.opens_at, self.settings.closes_at = time(12, 0), time(23, 0)
        self.settings.save()
        with patch("restaurant.services.hours.timezone.now", return_value=cairo(2026, 12, 21, 8)):
            response = self.client.post("/api/orders/", self.payload(self.items), format="json")
            settings_data = self.client.get("/api/settings/").data
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertFalse(settings_data["status"]["is_open"])
        self.assertTrue(settings_data["status"]["next_open_at"].startswith("2026-12-21T12:00"))

    def test_staff_can_pause_and_edit_hours(self):
        staff = get_user_model().objects.create_user("staff", password="x", is_staff=True, is_superuser=True)
        self.client.force_authenticate(user=staff)
        response = self.client.patch("/api/manage/settings/", {
            "is_accepting_orders": False, "opens_at": "13:00", "closes_at": "03:00",
            "closed_days": [4, 4, 0],
        }, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual(response.data["closed_days"], [0, 4])
        self.assertFalse(response.data["status"]["accepting_orders"])
        bad = self.client.patch("/api/manage/settings/", {"closed_days": [0, 1, 2, 3, 4, 5, 6]}, format="json")
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)


class SeedCommandTests(TestCase):
    def test_if_empty_never_overwrites_owner_data(self):
        from io import StringIO
        from django.core.management import call_command

        call_command("seed_restaurant", stdout=StringIO())
        self.assertTrue(ProductOptionGroup.objects.filter(product__slug="kebab-mashwi").exists())
        self.assertEqual(DeliveryZone.objects.count(), 3)
        settings_row = RestaurantSettings.get_solo()
        settings_row.phone = "01099999999"
        settings_row.save()
        Product.objects.filter(slug="kebab-mashwi").update(price=Decimal("999.00"))

        call_command("seed_restaurant", "--if-empty", stdout=StringIO())
        self.assertEqual(RestaurantSettings.get_solo().phone, "01099999999")
        self.assertEqual(Product.objects.get(slug="kebab-mashwi").price, Decimal("999.00"))
