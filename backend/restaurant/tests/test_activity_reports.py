"""Activity log, end-of-day summary and the Excel export."""
import io
import json
import tarfile
import tempfile
from datetime import date, datetime, time
from decimal import Decimal
from pathlib import Path
from unittest import mock

import http_ece
from django.core.management import call_command
from django.test import override_settings
from django.utils import timezone
from openpyxl import load_workbook
from rest_framework import status
from rest_framework.test import APIClient

from restaurant.models import ActivityLog, Order, PushSubscription
from restaurant.services import reports
from restaurant.tests.test_push import VAPID, browser, ok
from restaurant.tests.test_roles_menu import RolesBase, login


def at(day: date, hour: int, minute: int = 0) -> datetime:
    return timezone.make_aware(datetime.combine(day, time(hour, minute)))


class ActivityLogTests(RolesBase):
    def log(self):
        return list(ActivityLog.objects.order_by("id"))

    def test_menu_settings_coupon_and_staff_changes_are_recorded_with_who_and_what(self):
        manager = login(self.manager)
        manager.patch(f"/api/manage/products/{self.kebab.pk}/", {"price": "120.00", "is_featured": True}, format="json")
        login(self.cashier).patch(f"/api/manage/products/{self.kebab.pk}/", {"is_available": False}, format="json")
        login(self.cashier).patch("/api/manage/settings/", {"is_accepting_orders": False, "pause_message": "زحمة"}, format="json")
        manager.patch("/api/manage/settings/", {"delivery_fee": "40.00"}, format="json")
        manager.post("/api/manage/coupons/", {"code": "hawy10", "kind": "percent", "value": "10"}, format="json")
        manager.post("/api/manage/staff/", {"username": "mona", "name": "منى", "password": "Kitchen-2026!"}, format="json")
        mona = self.cashier.__class__.objects.get(username="mona")
        manager.patch(f"/api/manage/staff/{mona.pk}/", {"role": "manager"}, format="json")
        manager.patch(f"/api/manage/staff/{mona.pk}/", {"password": "Another-pass-77"}, format="json")

        rows = self.log()
        self.assertEqual([row.summary for row in rows], [
            "تعديل صنف «كباب»: السعر 100 ← 120، مميز: نعم",
            "«كباب» خلص",
            "إيقاف استقبال الطلبات مؤقتًا: «زحمة»",
            "تعديل الإعدادات: رسوم التوصيل 35 ← 40",
            "إضافة كوبون «HAWY10»: خصم 10%",
            "إضافة موظف «منى» باسم دخول mona (كاشير)",
            "تغيير صلاحية «منى»: كاشير ← مدير",
            "تغيير كلمة سر «منى»",
        ])
        self.assertEqual(rows[0].actor, self.manager)
        self.assertEqual(rows[0].changes, {"price": ["100", "120"], "is_featured": ["لا", "نعم"]})
        self.assertEqual(rows[1].actor_name, "cashier")
        self.assertNotIn("Another-pass-77", json.dumps([row.changes for row in rows], ensure_ascii=False))

    def test_saving_without_changes_and_refused_actions_log_nothing(self):
        login(self.manager).patch(f"/api/manage/products/{self.kebab.pk}/", {"price": "100.00"}, format="json")
        login(self.cashier).patch(f"/api/manage/products/{self.kebab.pk}/", {"price": "1.00"}, format="json")
        self.assertEqual(self.log(), [])

    def test_dish_choices_photo_and_delete(self):
        manager = login(self.manager)
        product = manager.get(f"/api/manage/products/{self.kebab.pk}/").data
        size = product["option_groups"][0]
        size["options"][1]["price_delta"] = "120.00"
        manager.patch(f"/api/manage/products/{self.kebab.pk}/", {"option_groups": [size, product["option_groups"][1]]}, format="json")
        row = self.log()[-1]
        self.assertEqual(row.summary, "تعديل صنف «كباب»: الاختيارات والإضافات")
        self.assertIn("نص كيلو +90", row.changes["option_groups"][0])
        self.assertIn("نص كيلو +120", row.changes["option_groups"][1])

        self.client.post("/api/orders/", self.payload([{"product_id": self.kebab.pk, "quantity": 1, "option_ids": [self.quarter.pk]}]), format="json")
        manager.delete(f"/api/manage/products/{self.kebab.pk}/")
        self.assertEqual(self.log()[-1].action, "product.hide")
        self.assertIn("إخفاء صنف «كباب»", self.log()[-1].summary)

    def test_order_status_changes_and_cancellations(self):
        order_number = self.client.post("/api/orders/", self.payload(self.items), format="json").data["order_number"]
        order = Order.objects.get(order_number=order_number)
        cashier = login(self.cashier)
        cashier.post(f"/api/manage/orders/{order_number}/status/", {"status": "confirmed"}, format="json")
        cashier.post(f"/api/manage/orders/{order_number}/status/", {"status": "confirmed"}, format="json")  # no change
        cashier.post(f"/api/manage/orders/{order_number}/status/", {"status": "cancelled"}, format="json")
        rows = self.log()
        self.assertEqual(len(rows), 2)
        self.assertEqual(rows[0].summary, f"الطلب #{order.code}: قيد الانتظار ← تم التأكيد")
        self.assertTrue(rows[1].summary.startswith(f"إلغاء الطلب #{order.code}"))
        self.assertEqual(rows[1].target_id, str(order.order_number))

    def test_sign_ins_and_wrong_passwords_on_staff_accounts(self):
        APIClient().post("/api/auth/login/", {"username": "cashier", "password": "Strong-pass-9876"}, format="json")
        APIClient().post("/api/auth/login/", {"username": "cashier", "password": "wrong"}, format="json")
        APIClient().post("/api/auth/login/", {"username": "nobody", "password": "wrong"}, format="json")  # not logged
        rows = self.log()
        self.assertEqual([row.action for row in rows], ["auth.login", "auth.failed"])
        self.assertIsNone(rows[1].actor)

    def test_only_managers_read_the_log_with_filters(self):
        login(self.manager).patch(f"/api/manage/products/{self.kebab.pk}/", {"price": "120.00"}, format="json")
        login(self.cashier).patch(f"/api/manage/products/{self.kebab.pk}/", {"is_available": False}, format="json")
        self.assertEqual(login(self.cashier).get("/api/manage/activity/").status_code, status.HTTP_403_FORBIDDEN)
        manager = login(self.owner)
        data = manager.get("/api/manage/activity/").data
        self.assertEqual(data["count"], 2)
        self.assertEqual(data["results"][0]["summary"], "«كباب» خلص")  # newest first
        self.assertEqual(data["results"][1]["changes"], [{"field": "price", "label": "السعر", "old": "100", "new": "120"}])
        self.assertEqual(manager.get(f"/api/manage/activity/?actor={self.cashier.pk}").data["count"], 1)
        self.assertEqual(manager.get("/api/manage/activity/?type=order,settings").data["count"], 0)
        self.assertEqual(manager.get("/api/manage/activity/?q=السعر").data["count"], 1)
        today = timezone.localdate().isoformat()
        self.assertEqual(manager.get(f"/api/manage/activity/?date={today}").data["count"], 2)


class ReportsBase(RolesBase):
    def setUp(self):
        super().setUp()
        self.settings.opens_at, self.settings.closes_at = time(10, 0), time(3, 0)
        self.settings.save()
        self.day = date(2026, 12, 14)  # a Monday

    def order(self, when: datetime, quantity=1, status_value="completed", **extra) -> Order:
        with mock.patch("restaurant.services.hours.hours_status") as hours:
            hours.return_value.accepting_orders = True
            response = self.client.post("/api/orders/", self.payload([{"product_id": self.kebab.pk, "quantity": quantity, "option_ids": [self.quarter.pk]}], **extra), format="json")
        self.assertEqual(response.status_code, 201, response.data)
        Order.objects.filter(order_number=response.data["order_number"]).update(created_at=when, status=status_value)
        return Order.objects.get(order_number=response.data["order_number"])


class DailySummaryTests(ReportsBase):
    def test_a_restaurant_day_runs_from_opening_to_opening(self):
        self.assertEqual(reports.business_day(at(self.day, 9, 59)), date(2026, 12, 13))
        self.assertEqual(reports.business_day(at(self.day, 10, 0)), self.day)
        # At 02:00 Tuesday Monday's shift is still running; at 04:00 it has closed.
        self.assertEqual(reports.last_finished_day(at(date(2026, 12, 15), 2)), date(2026, 12, 13))
        self.assertEqual(reports.last_finished_day(at(date(2026, 12, 15), 4)), self.day)

    def test_numbers_include_after_midnight_orders_and_compare_with_last_week(self):
        self.order(at(self.day, 13), quantity=2)                         # 200 + 35
        self.order(at(date(2026, 12, 15), 1, 30))                        # after midnight: still Monday
        self.order(at(self.day, 20), status_value="cancelled")           # not revenue
        self.order(at(date(2026, 12, 15), 11))                           # Tuesday
        self.order(at(date(2026, 12, 7), 14))                            # last Monday: 135
        summary = reports.summarize(self.day)
        self.assertEqual((summary.orders, summary.cancelled), (2, 1))
        self.assertEqual(summary.revenue, Decimal("370.00"))
        self.assertEqual(summary.top[0], {"name": "كباب", "quantity": 3, "revenue": "300.00"})
        self.assertEqual(summary.change_vs_last_week, 174)
        message = reports.push_message(summary)
        self.assertEqual(message["title"], "ملخص يوم الاتنين 14 ديسمبر 📊")
        self.assertEqual(message["body"], "2 طلب · 370 ج.م · متوسط 185\nالأكثر طلبًا: كباب (3)\n↑ 174% عن الاتنين اللي فات · 1 ملغي · الذروة 1 الضهر")

    def test_empty_day(self):
        self.assertEqual(reports.push_message(reports.summarize(self.day))["body"], "مفيش طلبات اتسجلت في اليوم ده.")

    def test_dashboard_reads_the_summary_but_cashiers_do_not(self):
        self.order(at(self.day, 13))
        self.assertEqual(login(self.cashier).get("/api/manage/reports/daily/?date=2026-12-14").status_code, 403)
        data = login(self.manager).get("/api/manage/reports/daily/?date=2026-12-14").data
        self.assertEqual((data["orders"], data["revenue"], data["label"]), (1, "135.00", "الاتنين 14 ديسمبر"))
        self.assertEqual(login(self.manager).get("/api/manage/reports/daily/?date=bad").status_code, 400)

    @override_settings(**VAPID)
    def test_managers_phones_get_it_and_cashiers_or_switched_off_accounts_do_not(self):
        self.order(at(self.day, 13))
        subs = {}
        for user in (self.owner, self.manager, self.cashier):
            sub, key, auth = browser(f"https://fcm.googleapis.com/fcm/send/{user.username}")
            PushSubscription.objects.create(audience="staff", user=user, endpoint=sub["endpoint"], **sub["keys"])
            subs[sub["endpoint"]] = (key, auth)
        self.manager.is_active = False
        self.manager.save()
        out = io.StringIO()
        with mock.patch("requests.post", return_value=ok()) as post:
            call_command("send_daily_summary", "--date", "2026-12-14", stdout=out)
        self.assertEqual([call.args[0] for call in post.call_args_list], ["https://fcm.googleapis.com/fcm/send/owner"])
        key, auth = subs["https://fcm.googleapis.com/fcm/send/owner"]
        message = json.loads(http_ece.decrypt(post.call_args.kwargs["data"], private_key=key, auth_secret=auth, version="aes128gcm"))
        self.assertEqual(message["url"], "/dashboard/stats")
        self.assertIn("1 طلب · 135 ج.م", message["body"])
        self.assertIn("Sent to 1 of 1", out.getvalue())

    @override_settings(**VAPID)
    def test_try_it_now_button_sends_only_to_my_phone(self):
        manager = login(self.owner)
        self.assertEqual(manager.post("/api/manage/reports/daily/", {"date": "2026-12-14"}, format="json").status_code, 400)
        sub, _, _ = browser()
        PushSubscription.objects.create(audience="staff", user=self.owner, endpoint=sub["endpoint"], **sub["keys"])
        other, _, _ = browser("https://fcm.googleapis.com/fcm/send/other")
        PushSubscription.objects.create(audience="staff", user=self.manager, endpoint=other["endpoint"], **other["keys"])
        with mock.patch("requests.post", return_value=ok()) as post:
            response = manager.post("/api/manage/reports/daily/", {"date": "2026-12-14"}, format="json")
        self.assertEqual(response.data, {"sent": 1, "devices": 1})
        self.assertEqual(post.call_args.args[0], sub["endpoint"])

    def test_new_order_alerts_skip_switched_off_accounts(self):
        from restaurant.services.push import staff_subscriptions

        for user in (self.manager, self.cashier):
            sub, _, _ = browser(f"https://fcm.googleapis.com/fcm/send/{user.username}")
            PushSubscription.objects.create(audience="staff", user=user, endpoint=sub["endpoint"], **sub["keys"])
        self.cashier.is_active = False
        self.cashier.save()
        self.assertEqual([sub.user for sub in staff_subscriptions()], [self.manager])


class ExcelExportTests(ReportsBase):
    def test_workbook_has_summary_orders_and_dishes(self):
        first = self.order(at(self.day, 13), quantity=2, notes="=HYPERLINK(\"http://x\")")
        self.order(at(date(2026, 12, 15), 1, 30))
        self.order(at(self.day, 20), status_value="cancelled")
        self.order(at(date(2026, 12, 16), 12))  # outside the range
        response = login(self.manager).get("/api/manage/reports/orders.xlsx?from=2026-12-14&to=2026-12-15")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Disposition"], 'attachment; filename="elhawy-orders-2026-12-14_2026-12-15.xlsx"')
        book = load_workbook(io.BytesIO(response.content))
        self.assertEqual(book.sheetnames, ["الملخص", "الطلبات", "الأصناف"])
        orders = book["الطلبات"]
        self.assertTrue(orders.sheet_view.rightToLeft)
        rows = list(orders.iter_rows(min_row=2, values_only=True))
        self.assertEqual(len(rows), 3)
        self.assertEqual(rows[0][0], first.code)
        self.assertEqual(rows[0][5], first.phone)
        self.assertEqual(rows[0][9], "2× كباب (ربع كيلو)")
        self.assertEqual(rows[0][17], 235)
        self.assertEqual(rows[0][18], '=HYPERLINK("http://x")')
        self.assertEqual(orders.cell(row=2, column=19).data_type, "s")  # text, not a live formula
        self.assertEqual(rows[1][1].date(), self.day)  # 01:30 Tuesday counts for Monday
        summary = book["الملخص"]
        self.assertEqual(summary["B5"].value, 2)
        self.assertEqual(summary["B6"].value, 1)
        self.assertEqual(summary["B7"].value, 370)
        dishes = list(book["الأصناف"].iter_rows(min_row=2, values_only=True))
        self.assertEqual(dishes, [("كباب", 3, 2, 300)])
        self.assertEqual(ActivityLog.objects.get().action, "report.excel")

    def test_bad_ranges_and_cashiers_are_refused(self):
        manager = login(self.manager)
        self.assertEqual(manager.get("/api/manage/reports/orders.xlsx?from=2026-12-14&to=2026-12-01").status_code, 400)
        self.assertEqual(manager.get("/api/manage/reports/orders.xlsx?from=2024-01-01&to=2026-12-01").status_code, 400)
        self.assertEqual(login(self.cashier).get("/api/manage/reports/orders.xlsx").status_code, 403)
        empty = manager.get("/api/manage/reports/orders.xlsx?from=2026-01-01&to=2026-01-02")
        self.assertEqual(empty.status_code, 200)
        self.assertEqual(load_workbook(io.BytesIO(empty.content))["الملخص"]["B5"].value, 0)


class DailyTasksTests(ReportsBase):
    def test_runs_backup_photos_summary_and_cleanup(self):
        with tempfile.TemporaryDirectory() as base:
            media = Path(base) / "media"
            (media / "products").mkdir(parents=True)
            (media / "og" / "products").mkdir(parents=True)
            (media / "products" / "dish.webp").write_bytes(b"x")
            (media / "og" / "products" / "share.png").write_bytes(b"x")
            old = ActivityLog.objects.create(action="x", target_type="auth", summary="قديم")
            ActivityLog.objects.filter(pk=old.pk).update(created_at=timezone.now() - timezone.timedelta(days=200))
            ActivityLog.objects.create(action="x", target_type="auth", summary="جديد")
            out = io.StringIO()
            with override_settings(BASE_DIR=Path(base), MEDIA_ROOT=str(media)):
                call_command("daily_tasks", stdout=out)
            self.assertIn("Daily tasks done.", out.getvalue())
            backups = Path(base) / "backups"
            self.assertTrue(any(name.name.endswith(".json.gz") for name in backups.iterdir()))
            with tarfile.open(backups / "media-latest.tar.gz") as archive:
                names = archive.getnames()
            self.assertIn("media/products/dish.webp", names)
            self.assertFalse(any(name.startswith("media/og") for name in names))
            self.assertEqual(list(ActivityLog.objects.values_list("summary", flat=True)), ["جديد"])
