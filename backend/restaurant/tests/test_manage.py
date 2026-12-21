from datetime import time
from decimal import Decimal
from datetime import datetime, time, timedelta

from django.contrib.auth.models import User
from django.core.cache import cache
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from restaurant.models import (
    Branch,
    Category,
    Order,
    OrderItem,
    Product,
    RestaurantSettings,
)


class AuthEndpointTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.staff = User.objects.create_user(
            username="owner", password="strong-pass-123", is_staff=True, is_superuser=True
        )
        self.customer = User.objects.create_user(
            username="customer", password="strong-pass-123", is_staff=False
        )

    def test_login_success_returns_staff_payload_and_session(self):
        response = self.client.post(
            "/api/auth/login/",
            {"username": "owner", "password": "strong-pass-123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["username"], "owner")
        self.assertTrue(response.data["is_staff"])
        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.status_code, status.HTTP_200_OK)
        self.assertEqual(me.data["username"], "owner")

    def test_login_rejects_non_staff(self):
        response = self.client.post(
            "/api/auth/login/",
            {"username": "customer", "password": "strong-pass-123"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertIn("صلاحية", response.data["detail"])

    def test_login_rejects_wrong_password(self):
        response = self.client.post(
            "/api/auth/login/",
            {"username": "owner", "password": "wrong-pass"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_me_requires_authenticated_staff(self):
        response = self.client.get("/api/auth/me/")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_csrf_endpoint_sets_cookie(self):
        response = self.client.get("/api/auth/csrf/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["ok"])
        self.assertIn("csrftoken", response.cookies)

    def test_logout_ends_session(self):
        self.client.post(
            "/api/auth/login/",
            {"username": "owner", "password": "strong-pass-123"},
            format="json",
        )
        response = self.client.post("/api/auth/logout/", format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertTrue(response.data["ok"])
        me = self.client.get("/api/auth/me/")
        self.assertEqual(me.status_code, status.HTTP_401_UNAUTHORIZED)


class ManageEndpointTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.staff = User.objects.create_user(
            username="owner", password="strong-pass-123", is_staff=True, is_superuser=True
        )
        self.customer = User.objects.create_user(
            username="customer", password="strong-pass-123", is_staff=False
        )
        RestaurantSettings.objects.create(
            opens_at=time(0, 0), closes_at=time(0, 0),  # open 24h: tests run at any hour
            name="مطعم الحاوي", phone="01000000000", whatsapp="01000000000",
            delivery_fee=Decimal("35.00"), minimum_order=Decimal("150.00"),
        )
        self.category = Category.objects.create(name="المشويات", slug="grills")
        self.product = Product.objects.create(
            category=self.category, name="كباب مشوي", slug="kebab-mashwi",
            price=Decimal("200.00"),
        )
        self.inactive_product = Product.objects.create(
            category=self.category, name="صنف مخفي", slug="hidden-product",
            price=Decimal("100.00"), is_active=False,
        )
        self.branch = Branch.objects.create(
            name="الحاوي مدينة نصر", slug="nasr-city",
            address="مدينة نصر، القاهرة", phone="01000000000",
        )
        self.order = Order.objects.create(
            customer_name="أحمد محمد", phone="01012345678",
            address="شارع عباس العقاد، مدينة نصر", area="مدينة نصر",
            payment_method="cash", payment_status="not_required",
            subtotal=Decimal("400.00"), delivery_fee=Decimal("35.00"),
            total=Decimal("435.00"),
        )
        OrderItem.objects.create(
            order=self.order, product=self.product, product_name=self.product.name,
            unit_price=Decimal("200.00"), quantity=2, line_total=Decimal("400.00"),
        )

    def test_manage_orders_requires_staff(self):
        response = self.client.get("/api/manage/orders/")
        self.assertIn(
            response.status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )
        self.client.force_authenticate(user=self.customer)
        response = self.client.get("/api/manage/orders/")
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_manage_orders_list_paginated_with_private_fields(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.get("/api/manage/orders/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["count"], 1)
        self.assertIn("results", response.data)
        result = response.data["results"][0]
        self.assertEqual(result["customer_name"], "أحمد محمد")
        self.assertEqual(result["phone"], "01012345678")
        self.assertEqual(len(result["items"]), 1)

    def test_manage_orders_status_and_search_filters(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.get("/api/manage/orders/", {"status": "completed"})
        self.assertEqual(response.data["count"], 0)
        response = self.client.get("/api/manage/orders/", {"status": "pending"})
        self.assertEqual(response.data["count"], 1)
        response = self.client.get("/api/manage/orders/", {"search": "أحمد"})
        self.assertEqual(response.data["count"], 1)
        response = self.client.get("/api/manage/orders/", {"search": "0101234"})
        self.assertEqual(response.data["count"], 1)
        response = self.client.get(
            "/api/manage/orders/", {"search": str(self.order.order_number)}
        )
        self.assertEqual(response.data["count"], 1)
        response = self.client.get("/api/manage/orders/", {"search": "غير موجود"})
        self.assertEqual(response.data["count"], 0)

    def test_manage_order_detail(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.get(f"/api/manage/orders/{self.order.order_number}/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["order_number"], str(self.order.order_number))

    def test_order_status_transition_success(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.post(
            f"/api/manage/orders/{self.order.order_number}/status/",
            {"status": "confirmed"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "confirmed")
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, "confirmed")

    def test_order_status_transition_rejects_invalid_jump(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.post(
            f"/api/manage/orders/{self.order.order_number}/status/",
            {"status": "on_the_way"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn("detail", response.data)
        self.order.refresh_from_db()
        self.assertEqual(self.order.status, "pending")

    def test_unpaid_paymob_order_blocks_confirmation_but_allows_cancel(self):
        self.order.payment_method = "paymob"
        self.order.payment_status = "pending"
        self.order.save()
        self.client.force_authenticate(user=self.staff)
        response = self.client.post(
            f"/api/manage/orders/{self.order.order_number}/status/",
            {"status": "confirmed"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        response = self.client.post(
            f"/api/manage/orders/{self.order.order_number}/status/",
            {"status": "cancelled"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["status"], "cancelled")

    def test_manage_products_includes_inactive(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.get("/api/manage/products/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        slugs = {item["slug"] for item in response.data}
        self.assertIn("hidden-product", slugs)
        self.assertIn("kebab-mashwi", slugs)
        kebab = next(item for item in response.data if item["slug"] == "kebab-mashwi")
        self.assertEqual(kebab["category_name"], "المشويات")

    def test_product_patch_updates_availability_and_price(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.patch(
            f"/api/manage/products/{self.product.pk}/",
            {"is_available": False, "price": "220.00"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_available"])
        self.assertEqual(response.data["price"], "220.00")
        self.product.refresh_from_db()
        self.assertFalse(self.product.is_available)
        self.assertEqual(self.product.price, Decimal("220.00"))

    def test_product_patch_rejects_non_positive_price(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.patch(
            f"/api/manage/products/{self.product.pk}/",
            {"price": "0.00"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.product.refresh_from_db()
        self.assertEqual(self.product.price, Decimal("200.00"))

    def test_product_patch_rejects_unknown_category_and_keeps_slug_url_safe(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.patch(f"/api/manage/products/{self.product.pk}/", {"category": 999}, format="json")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        response = self.client.patch(f"/api/manage/products/{self.product.pk}/", {"slug": "Kebab <b>Special</b>"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.product.refresh_from_db()
        self.assertEqual(self.product.slug, "kebab-bspecialb")
        self.assertEqual(self.product.category_id, self.category.pk)

    def test_manage_settings_get_and_patch(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.get("/api/manage/settings/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["delivery_fee"], "35.00")
        response = self.client.patch(
            "/api/manage/settings/",
            {"delivery_fee": "40.00", "minimum_order": "200.00"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["delivery_fee"], "40.00")
        settings_row = RestaurantSettings.get_solo()
        self.assertEqual(settings_row.delivery_fee, Decimal("40.00"))
        self.assertEqual(settings_row.minimum_order, Decimal("200.00"))

    def test_manage_branches_list_and_patch(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.get("/api/manage/branches/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        response = self.client.patch(
            f"/api/manage/branches/{self.branch.pk}/",
            {"is_active": False},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data["is_active"])
        self.branch.refresh_from_db()
        self.assertFalse(self.branch.is_active)

    def test_session_login_grants_manage_access_with_csrf(self):
        client = APIClient(enforce_csrf_checks=True)
        client.post(
            "/api/auth/login/",
            {"username": "owner", "password": "strong-pass-123"},
            format="json",
        )
        csrf_token = client.cookies["csrftoken"].value
        response = client.post(
            f"/api/manage/orders/{self.order.order_number}/status/",
            {"status": "confirmed"},
            format="json",
            HTTP_X_CSRFTOKEN=csrf_token,
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        response = client.post(
            f"/api/manage/orders/{self.order.order_number}/status/",
            {"status": "preparing"},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class ManageStatsTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.staff = User.objects.create_user(
            username="owner", password="strong-pass-123", is_staff=True, is_superuser=True
        )
        RestaurantSettings.objects.create(
            opens_at=time(0, 0), closes_at=time(0, 0),  # open 24h: tests run at any hour
            name="مطعم الحاوي", phone="01000000000", whatsapp="01000000000",
            delivery_fee=Decimal("35.00"), minimum_order=Decimal("150.00"),
        )
        self.category = Category.objects.create(name="المشويات", slug="grills")
        self.product = Product.objects.create(
            category=self.category, name="كباب مشوي", slug="kebab-mashwi",
            price=Decimal("200.00"),
        )

        def make_order(total, order_status, days_ago=0, quantity=1):
            order = Order.objects.create(
                customer_name="عميل", phone="01012345678",
                address="القاهرة", area="مدينة نصر",
                payment_method="cash", payment_status="not_required",
                subtotal=Decimal(total), delivery_fee=Decimal("0.00"),
                total=Decimal(total), status=order_status,
            )
            OrderItem.objects.create(
                order=order, product=self.product, product_name=self.product.name,
                unit_price=Decimal("200.00"), quantity=quantity,
                line_total=Decimal(total),
            )
            if days_ago:
                day = timezone.localdate() - timedelta(days=days_ago)
                Order.objects.filter(pk=order.pk).update(
                    created_at=timezone.make_aware(datetime.combine(day, time(12, 0)))
                )
            return order

        self.today_pending = make_order("435.00", "pending")
        self.today_completed = make_order("200.00", "completed", quantity=2)
        self.today_cancelled = make_order("100.00", "cancelled")
        self.old_completed = make_order("300.00", "completed", days_ago=3)

    def test_stats_requires_staff(self):
        response = self.client.get("/api/manage/stats/")
        self.assertIn(
            response.status_code,
            (status.HTTP_401_UNAUTHORIZED, status.HTTP_403_FORBIDDEN),
        )

    def test_stats_aggregates_exclude_cancelled(self):
        self.client.force_authenticate(user=self.staff)
        response = self.client.get("/api/manage/stats/")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        data = response.data
        self.assertEqual(data["today"]["orders"], 2)
        self.assertEqual(data["today"]["revenue"], "635.00")
        self.assertEqual(data["today"]["pending"], 1)
        self.assertEqual(data["totals"]["orders"], 3)
        self.assertEqual(data["totals"]["revenue"], "935.00")
        self.assertEqual(data["totals"]["completed"], 2)
        self.assertEqual(data["status_counts"]["cancelled"], 1)
        self.assertEqual(len(data["daily"]), 7)
        self.assertEqual(data["daily"][-1]["date"], timezone.localdate().isoformat())
        self.assertEqual(data["daily"][-1]["orders"], 2)
        self.assertEqual(data["daily"][-1]["revenue"], "635.00")
        old_day = (timezone.localdate() - timedelta(days=3)).isoformat()
        old_row = next(row for row in data["daily"] if row["date"] == old_day)
        self.assertEqual(old_row["orders"], 1)
        self.assertEqual(old_row["revenue"], "300.00")
        self.assertEqual(data["top_products"][0]["name"], "كباب مشوي")
        self.assertEqual(data["top_products"][0]["quantity"], 4)