"""Manager vs cashier, staff accounts, and editing the menu from the dashboard."""
import io
import shutil
import tempfile
from decimal import Decimal
from pathlib import Path

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient

from restaurant.models import Category, Order, Product
from restaurant.permissions import MANAGERS_GROUP
from restaurant.tests.test_hours_options_zones import OrderingRulesBase

User = get_user_model()
MEDIA = tempfile.mkdtemp()


def photo(size=(3000, 2000), fmt="JPEG", rotate_exif=False):
    image = Image.new("RGB", size, (190, 90, 30))
    buffer = io.BytesIO()
    kwargs = {}
    if rotate_exif:
        exif = Image.Exif()
        exif[0x0112] = 6  # "rotate 90°", as phones save portrait shots
        kwargs["exif"] = exif
    image.save(buffer, fmt, **kwargs)
    return SimpleUploadedFile(f"dish.{fmt.lower()}", buffer.getvalue(), content_type=f"image/{fmt.lower()}")


def login(user) -> APIClient:
    client = APIClient()
    client.force_login(user)
    return client


@override_settings(MEDIA_ROOT=MEDIA)
class RolesBase(OrderingRulesBase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(MEDIA, ignore_errors=True)

    def setUp(self):
        super().setUp()
        self.owner = User.objects.create_user("owner", password="Strong-pass-9876", is_staff=True, is_superuser=True)
        self.manager = User.objects.create_user("manager", password="Strong-pass-9876", is_staff=True)
        self.manager.groups.add(Group.objects.get_or_create(name=MANAGERS_GROUP)[0])
        self.cashier = User.objects.create_user("cashier", password="Strong-pass-9876", is_staff=True)
        self.items = [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.quarter.pk]}]


class RoleTests(RolesBase):
    def test_me_reports_each_role(self):
        for user, role in ((self.owner, "manager"), (self.manager, "manager"), (self.cashier, "cashier")):
            with self.subTest(user=user.username):
                self.assertEqual(login(user).get("/api/auth/me/").data["role"], role)

    def test_cashier_runs_orders_but_never_sees_money_or_settings(self):
        order_number = self.client.post("/api/orders/", self.payload(self.items), format="json").data["order_number"]
        cashier = login(self.cashier)
        allowed = [
            ("get", "/api/manage/orders/", None),
            ("post", f"/api/manage/orders/{order_number}/status/", {"status": "confirmed"}),
            ("get", "/api/manage/products/", None),
            ("patch", f"/api/manage/products/{self.kebab.pk}/", {"is_available": False}),
            ("get", "/api/manage/categories/", None),
            ("get", "/api/manage/settings/", None),
            ("patch", "/api/manage/settings/", {"is_accepting_orders": False, "pause_message": "زحمة"}),
        ]
        for method, url, body in allowed:
            with self.subTest(allowed=url, method=method):
                self.assertIn(getattr(cashier, method)(url, body, format="json").status_code, (200, 201))
        blocked = [
            ("get", "/api/manage/stats/", None),
            ("get", "/api/manage/coupons/", None),
            ("get", "/api/manage/delivery-zones/", None),
            ("get", "/api/manage/branches/", None),
            ("get", "/api/manage/staff/", None),
            ("patch", f"/api/manage/products/{self.kebab.pk}/", {"price": "1.00"}),
            ("patch", f"/api/manage/products/{self.kebab.pk}/", {"is_available": True, "is_active": False}),
            ("put", f"/api/manage/products/{self.kebab.pk}/", {"is_available": True}),
            ("delete", f"/api/manage/products/{self.kebab.pk}/", None),
            ("post", "/api/manage/products/", {"name": "جديد", "price": "10", "category": self.kebab.category_id}),
            ("post", "/api/manage/categories/", {"name": "قسم"}),
            ("patch", "/api/manage/settings/", {"delivery_fee": "0.00"}),
        ]
        for method, url, body in blocked:
            with self.subTest(blocked=url, method=method):
                self.assertEqual(getattr(cashier, method)(url, body, format="json").status_code, status.HTTP_403_FORBIDDEN)
        self.kebab.refresh_from_db()
        self.assertEqual(self.kebab.price, Decimal("100.00"))
        self.assertFalse(self.kebab.is_available)

    def test_manager_group_member_has_full_access(self):
        manager = login(self.manager)
        for url in ("/api/manage/stats/", "/api/manage/coupons/", "/api/manage/staff/", "/api/manage/branches/"):
            with self.subTest(url=url):
                self.assertEqual(manager.get(url).status_code, status.HTTP_200_OK)

    def test_customers_and_switched_off_staff_are_kept_out(self):
        customer = User.objects.create_user("customer", password="Strong-pass-9876")
        self.assertEqual(login(customer).get("/api/manage/orders/").status_code, status.HTTP_403_FORBIDDEN)
        session = login(self.cashier)
        self.cashier.is_active = False
        self.cashier.save()
        self.assertIn(session.get("/api/manage/orders/").status_code, (401, 403))
        response = APIClient().post("/api/auth/login/", {"username": "cashier", "password": "Strong-pass-9876"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class StaffManagementTests(RolesBase):
    def test_manager_adds_a_cashier_who_can_log_in(self):
        manager = login(self.manager)
        response = manager.post("/api/manage/staff/", {"username": "mona", "name": "منى", "password": "Kitchen-2026!", "role": "cashier"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data["role"], "cashier")
        self.assertNotIn("password", response.data)
        client = APIClient()
        response = client.post("/api/auth/login/", {"username": "mona", "password": "Kitchen-2026!"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["role"], "cashier")
        self.assertEqual(response.data["name"], "منى")

    def test_bad_new_accounts_are_refused(self):
        manager = login(self.manager)
        cases = [
            {"username": "mo", "password": "Kitchen-2026!"},                       # too short
            {"username": "منى", "password": "Kitchen-2026!"},                      # not latin
            {"username": "Cashier", "password": "Kitchen-2026!"},                  # taken (any case)
            {"username": "newone", "password": "123"},                             # weak password
            {"username": "newone"},                                                # no password
        ]
        for body in cases:
            with self.subTest(body=body):
                self.assertEqual(manager.post("/api/manage/staff/", body, format="json").status_code, status.HTTP_400_BAD_REQUEST)

    def test_promote_switch_off_and_reset_password(self):
        manager = login(self.manager)
        url = f"/api/manage/staff/{self.cashier.pk}/"
        cashier_session = login(self.cashier)
        self.assertEqual(cashier_session.get("/api/manage/stats/").status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(manager.patch(url, {"role": "manager"}, format="json").data["role"], "manager")
        self.assertEqual(cashier_session.get("/api/manage/stats/").status_code, status.HTTP_200_OK)
        manager.patch(url, {"password": "Another-pass-55"}, format="json")
        self.assertIn(cashier_session.get("/api/manage/orders/").status_code, (401, 403))  # signed out
        response = manager.patch(url, {"is_active": False}, format="json")
        self.assertFalse(response.data["is_active"])
        response = APIClient().post("/api/auth/login/", {"username": "cashier", "password": "Another-pass-55"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_no_self_lockout_no_touching_the_owner_and_no_deleting(self):
        manager = login(self.manager)
        me = f"/api/manage/staff/{self.manager.pk}/"
        self.assertEqual(manager.patch(me, {"is_active": False}, format="json").status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(manager.patch(me, {"role": "cashier"}, format="json").status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(manager.patch(me, {"name": "المدير"}, format="json").status_code, status.HTTP_200_OK)
        owner = f"/api/manage/staff/{self.owner.pk}/"
        self.assertEqual(manager.patch(owner, {"is_active": False}, format="json").status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(manager.patch(f"/api/manage/staff/{self.cashier.pk}/", {"username": "x-new"}, format="json").status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(manager.delete(f"/api/manage/staff/{self.cashier.pk}/").status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        listed = {row["username"]: row for row in manager.get("/api/manage/staff/").data}
        self.assertTrue(listed["manager"]["is_me"])
        self.assertTrue(listed["owner"]["is_superuser"])


class MenuEditorTests(RolesBase):
    def new_dish(self, client=None, **extra):
        body = {
            "category": self.kebab.category_id, "name": "شيش طاووق", "price": "150.00",
            "description": "دجاج متبل", "preparation_minutes": 20, "tags": ["دجاج", " "],
            "option_groups": [
                {"name": "الحجم", "min_select": 1, "max_select": 1, "options": [
                    {"name": "عادي", "price_delta": "0"}, {"name": "كبير", "price_delta": "40"}]},
                {"name": "إضافات", "min_select": 0, "max_select": 2, "options": [
                    {"name": "ثومية", "price_delta": "10"}, {"name": "بطاطس", "price_delta": "20"}]},
            ],
        }
        body.update(extra)
        return (client or login(self.manager)).post("/api/manage/products/", body, format="json")

    def test_manager_adds_a_dish_with_choices_and_customers_can_order_it(self):
        response = self.new_dish()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertRegex(response.data["slug"], r"^dish-[0-9a-f]{6}$")  # Arabic name: safe generated link
        self.assertEqual(response.data["tags"], ["دجاج"])
        self.assertEqual([g["name"] for g in response.data["option_groups"]], ["الحجم", "إضافات"])
        public = self.client.get(f"/api/products/{response.data['slug']}/").data
        big = public["option_groups"][0]["options"][1]
        order = self.client.post("/api/orders/", self.payload([{"product_id": response.data["id"], "quantity": 1, "option_ids": [big["id"]]}]), format="json")
        self.assertEqual(order.status_code, status.HTTP_201_CREATED, order.data)
        self.assertEqual(order.data["subtotal"], "190.00")

    def test_english_link_name_is_kept_and_made_unique(self):
        first = self.new_dish(slug="Shish Tawook")
        second = self.new_dish(slug="shish-tawook", name="طاووق حار")
        self.assertEqual(first.data["slug"], "shish-tawook")
        self.assertEqual(second.data["slug"], "shish-tawook-2")

    def test_editing_choices_keeps_ids_adds_and_removes(self):
        dish = self.new_dish().data
        size, extras = dish["option_groups"]
        size["options"][1]["name"] = "كبير جدًا"
        size["options"].append({"name": "عائلي", "price_delta": "90"})
        response = login(self.manager).patch(f"/api/manage/products/{dish['id']}/", {"option_groups": [size]}, format="json")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        groups = response.data["option_groups"]
        self.assertEqual(len(groups), 1)
        self.assertEqual(groups[0]["id"], size["id"])
        self.assertEqual([o["name"] for o in groups[0]["options"]], ["عادي", "كبير جدًا", "عائلي"])
        self.assertEqual(groups[0]["options"][1]["id"], size["options"][1]["id"])
        # Ids from another dish are never hijacked: they just create new rows.
        foreign = {"id": self.size.pk, "name": "الحجم", "min_select": 1, "max_select": 1,
                   "options": [{"id": self.quarter.pk, "name": "صغير", "price_delta": "0"}]}
        login(self.manager).patch(f"/api/manage/products/{dish['id']}/", {"option_groups": [foreign]}, format="json")
        self.quarter.refresh_from_db()
        self.assertEqual(self.quarter.name, "ربع كيلو")
        self.assertEqual(self.kebab.option_groups.count(), 2)

    def test_invalid_dishes_are_explained(self):
        manager = login(self.manager)
        bad = [
            {"price": "0"},
            {"old_price": "100.00"},  # below the 150 price
            {"option_groups": [{"name": "الحجم", "min_select": 2, "max_select": 2, "options": [{"name": "عادي"}]}]},
            {"option_groups": [{"name": "الحجم", "min_select": 1, "max_select": 1, "options": [{"name": "عادي"}, {"name": "عادي"}]}]},
            {"option_groups": [{"name": "الحجم", "min_select": 1, "max_select": 1, "options": []}]},
            {"category": 9999},
            {"name": ""},
        ]
        for extra in bad:
            with self.subTest(extra=extra):
                self.assertEqual(self.new_dish(manager, **extra).status_code, status.HTTP_400_BAD_REQUEST)

    def test_photo_upload_is_resized_rotated_and_replaced(self):
        dish = self.new_dish().data
        manager = login(self.manager)
        url = f"/api/manage/products/{dish['id']}/image/"
        response = manager.post(url, {"image": photo(rotate_exif=True)}, format="multipart")
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        first = Path(MEDIA) / response.data["image"].split("/media/", 1)[1]
        with Image.open(first) as stored:
            self.assertEqual(stored.format, "WEBP")
            self.assertEqual(stored.size, (1067, 1600))  # portrait after EXIF rotation, max side 1600
        response = manager.post(url, {"image": photo(size=(800, 600), fmt="PNG")}, format="multipart")
        self.assertFalse(first.exists())  # old file cleaned up
        self.assertEqual(manager.post(url, {"image": SimpleUploadedFile("x.jpg", b"not an image")}, format="multipart").status_code, 400)
        self.assertEqual(login(self.cashier).post(url, {"image": photo()}, format="multipart").status_code, 403)
        self.assertIsNone(manager.delete(url).data["image"])

    def test_deleting_a_dish_hides_it_when_it_was_ordered(self):
        manager = login(self.manager)
        self.client.post("/api/orders/", self.payload(self.items), format="json")
        self.assertEqual(manager.delete(f"/api/manage/products/{self.kebab.pk}/").status_code, status.HTTP_204_NO_CONTENT)
        self.kebab.refresh_from_db()
        self.assertFalse(self.kebab.is_active)
        fresh = self.new_dish().data
        manager.delete(f"/api/manage/products/{fresh['id']}/")
        self.assertFalse(Product.objects.filter(pk=fresh["id"]).exists())
        self.assertEqual(Order.objects.count(), 1)

    def test_categories(self):
        manager = login(self.manager)
        response = manager.post("/api/manage/categories/", {"name": "حلويات", "description": "حاجة حلوة"}, format="json")
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(manager.post("/api/manage/categories/", {"name": "حلويات"}, format="json").status_code, 400)
        self.assertEqual(manager.post(f"/api/manage/categories/{response.data['id']}/image/", {"image": photo()}, format="multipart").status_code, 200)
        grills = Category.objects.get(slug="grills")
        self.assertEqual(manager.delete(f"/api/manage/categories/{grills.pk}/").status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(manager.delete(f"/api/manage/categories/{response.data['id']}/").status_code, status.HTTP_204_NO_CONTENT)
        listed = login(self.cashier).get("/api/manage/categories/").data
        self.assertEqual(listed[0]["product_count"], 1)
