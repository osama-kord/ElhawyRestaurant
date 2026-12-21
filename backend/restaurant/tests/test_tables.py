"""Ordering from a table's QR code, and managing tables from the dashboard."""
from decimal import Decimal

from rest_framework import status

from restaurant.models import ActivityLog, Branch, Coupon, DiningTable, Order
from restaurant.services.orders import transition_order_status
from restaurant.tests.test_kitchen import KitchenBase
from restaurant.tests.test_roles_menu import login


class TableBase(KitchenBase):
    def setUp(self):
        super().setUp()
        self.table = DiningTable.objects.create(branch=self.branch, label="5")
        self.settings.minimum_order = Decimal("500.00")
        self.settings.save()

    def dine_in(self, **extra):
        data = {
            "customer_name": "سارة", "table_token": self.table.token, "payment_method": "cash",
            "items": [{"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.quarter.pk]}],
            **extra,
        }
        return self.client.post("/api/orders/", data, format="json")


class DineInOrderTests(TableBase):
    def test_scanned_code_shows_the_table_and_branch(self):
        response = self.client.get(f"/api/tables/{self.table.token}/")
        self.assertEqual(response.data, {"token": self.table.token, "label": "5", "branch": self.branch.pk, "branch_name": self.branch.name})
        self.assertEqual(self.client.get("/api/tables/not-a-real-code/").status_code, 404)
        self.table.is_active = False
        self.table.save()
        self.assertEqual(self.client.get(f"/api/tables/{self.table.token}/").status_code, 404)

    def test_order_from_a_table_needs_no_phone_address_or_minimum(self):
        response = self.dine_in()
        self.assertEqual(response.status_code, 201, response.data)
        order = Order.objects.get(order_number=response.data["order_number"])
        self.assertEqual((order.fulfillment_type, order.table, order.table_label, order.branch), ("dine_in", self.table, "5", self.branch))
        self.assertEqual((order.phone, order.address, order.delivery_fee), ("", "", Decimal("0.00")))
        self.assertEqual(response.data["table_label"], "5")
        self.assertEqual(response.data["fulfillment_display"], "في المطعم")
        tracking = self.client.get(f"/api/orders/{order.order_number}/track/").data
        self.assertEqual(tracking["table_label"], "5")
        self.assertEqual(tracking["fulfillment_type"], "dine_in")

    def test_the_table_decides_the_branch_whatever_the_client_sends(self):
        other = Branch.objects.create(name="فرع تاني", slug="other", address="مكان تاني", phone="01000000001")
        response = self.dine_in(branch=other.pk, fulfillment_type="delivery", address="شارع طويل جدا 12", area="المعادي")
        self.assertEqual(response.status_code, 201, response.data)
        order = Order.objects.get(order_number=response.data["order_number"])
        self.assertEqual((order.branch, order.fulfillment_type, order.address), (self.branch, "dine_in", ""))

    def test_dead_or_missing_codes_are_refused(self):
        for token in ("", "nope"):
            with self.subTest(token=token):
                response = self.dine_in(table_token=token, fulfillment_type="dine_in")
                self.assertEqual(response.status_code, 400)
                self.assertIn("table_token", response.data)
        self.branch.is_active = False
        self.branch.save()
        self.assertIn("table_token", self.dine_in().data)

    def test_phone_still_required_elsewhere_and_for_online_payment(self):
        response = self.client.post("/api/orders/", self.payload(self.items, phone=""), format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("phone", response.data)
        self.assertIn("phone", self.dine_in(payment_method="paymob").data)
        self.assertIn("phone", self.dine_in(phone="12").data)
        response = self.dine_in(phone="0101 234 5678")
        self.assertEqual(Order.objects.get(order_number=response.data["order_number"]).phone, "01012345678")

    def test_per_phone_coupons_need_a_phone(self):
        Coupon.objects.create(code="ONCE", kind="fixed", value=Decimal("10"), max_uses_per_phone=1)
        Coupon.objects.create(code="OPEN", kind="fixed", value=Decimal("10"), max_uses_per_phone=None)
        self.assertIn("coupon_code", self.dine_in(coupon_code="ONCE").data)
        self.assertEqual(self.dine_in(coupon_code="ONCE", phone="01012345678").status_code, 201)
        response = self.dine_in(coupon_code="OPEN")
        self.assertEqual(response.status_code, 201, response.data)

    def test_kitchen_and_staff_see_the_table(self):
        order = Order.objects.get(order_number=self.dine_in().data["order_number"])
        transition_order_status(order, "confirmed")
        ticket = self.board()["orders"][0]
        self.assertEqual((ticket["fulfillment_type"], ticket["table_label"], ticket["customer_first_name"]), ("dine_in", "5", "سارة"))
        listed = login(self.cashier).get("/api/manage/orders/").data["results"][0]
        self.assertEqual((listed["table_label"], listed["fulfillment_display"]), ("5", "في المطعم"))
        transition_order_status(order, "preparing")
        transition_order_status(order, "completed")  # served at the table, never "on the way"

    def test_renamed_or_deleted_tables_keep_old_orders_readable(self):
        order = Order.objects.get(order_number=self.dine_in().data["order_number"])
        self.table.delete()
        order.refresh_from_db()
        self.assertEqual((order.table, order.table_label), (None, "5"))


class TableManagementTests(TableBase):
    def test_only_managers_manage_tables(self):
        for user in (self.cashier, self.chef):
            self.assertEqual(login(user).get("/api/manage/tables/").status_code, 403)
        self.assertEqual(self.client.get("/api/manage/tables/").status_code, 403)

    def test_add_rename_switch_off_and_delete(self):
        manager = login(self.manager)
        created = manager.post("/api/manage/tables/", {"branch": self.branch.pk, "label": " تراس 1 "}, format="json")
        self.assertEqual(created.status_code, 201, created.data)
        self.assertEqual((created.data["label"], created.data["branch_name"]), ("تراس 1", self.branch.name))
        self.assertTrue(len(created.data["token"]) >= 12)
        clash = manager.post("/api/manage/tables/", {"branch": self.branch.pk, "label": "5"}, format="json")
        self.assertEqual(clash.status_code, 400)
        self.assertIn("فيه ترابيزة اسمها «5»", clash.data["label"][0])
        table_id = created.data["id"]
        self.assertEqual(manager.patch(f"/api/manage/tables/{table_id}/", {"label": "تراس 2", "is_active": False}, format="json").status_code, 200)
        self.assertEqual(manager.patch(f"/api/manage/tables/{table_id}/", {"label": "5"}, format="json").status_code, 400)
        self.assertEqual(manager.delete(f"/api/manage/tables/{table_id}/").status_code, 204)
        self.assertEqual(
            list(ActivityLog.objects.filter(target_type="table").order_by("id").values_list("summary", flat=True)),
            [
                f"إضافة ترابيزة «تراس 1 — {self.branch.name}»",
                f"تعديل ترابيزة «تراس 2 — {self.branch.name}»: الرقم تراس 1 ← تراس 2، ظاهر: لا",
                f"مسح ترابيزة «تراس 2 — {self.branch.name}»",
            ],
        )

    def test_bulk_add_skips_numbers_that_exist(self):
        manager = login(self.manager)
        response = manager.post("/api/manage/tables/bulk/", {"branch": self.branch.pk, "start": 1, "end": 8}, format="json")
        self.assertEqual(response.data, {"created": 7, "skipped": 1})
        labels = list(DiningTable.objects.filter(branch=self.branch).values_list("label", flat=True))
        self.assertEqual(sorted(labels, key=int), [str(n) for n in range(1, 9)])
        self.assertEqual(len(set(DiningTable.objects.values_list("token", flat=True))), 8)
        prefixed = manager.post("/api/manage/tables/bulk/", {"branch": self.branch.pk, "start": 1, "end": 2, "prefix": "تراس"}, format="json")
        self.assertEqual(prefixed.data["created"], 2)
        self.assertTrue(DiningTable.objects.filter(label="تراس 2").exists())
        for bad in ({"start": 5, "end": 2}, {"start": 1, "end": 500}, {"start": "x", "end": 2}, {"branch": 999, "end": 3}):
            with self.subTest(bad=bad):
                self.assertEqual(manager.post("/api/manage/tables/bulk/", {"branch": self.branch.pk, **bad}, format="json").status_code, 400)
        listed = manager.get(f"/api/manage/tables/?branch={self.branch.pk}").data
        self.assertEqual(len(listed), 10)

    def test_new_code_retires_the_printed_one(self):
        old = self.table.token
        response = login(self.manager).post(f"/api/manage/tables/{self.table.pk}/rotate/")
        self.assertNotEqual(response.data["token"], old)
        self.assertEqual(self.client.get(f"/api/tables/{old}/").status_code, 404)
        self.assertEqual(self.client.get(f"/api/tables/{response.data['token']}/").status_code, 200)
        self.assertIn("الكود القديم بطّل يشتغل", ActivityLog.objects.get(action="table.rotate").summary)

    def test_table_pages_are_not_indexed(self):
        response = self.client.get(f"/t/{self.table.token}")
        self.assertEqual(response.status_code, 200)
        self.assertIn("noindex", response["X-Robots-Tag"])
