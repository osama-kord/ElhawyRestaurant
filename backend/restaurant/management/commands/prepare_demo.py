"""Get the site ready to show a client: clean menu content, a coupon and realistic orders.

    python manage.py prepare_demo                  # menu + coupons + 14 days of sample orders
    python manage.py prepare_demo --phone 01xxxxxxxxx   # your number on call/WhatsApp buttons
    python manage.py prepare_demo --clear          # remove the sample orders only

Sample orders are marked (see services/demo.py) and never send notifications.
Running it again replaces the old sample orders with fresh ones.
"""
from __future__ import annotations

import random
import uuid
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.core.management import call_command
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from restaurant.demo_english import english
from restaurant.models import (
    Branch, Coupon, DeliveryZone, DiningTable, Order, OrderItem, OrderStatusEvent, Product, RestaurantSettings,
)
from restaurant.services.coupons import compute_discount
from restaurant.services.demo import DEMO_KEY_PREFIX
from restaurant.validators import normalize_phone, quantize_money, validate_phone

NAMES = [
    "أحمد محمود", "محمد علي", "مصطفى حسن", "كريم سامي", "عمر خالد", "يوسف إبراهيم", "سارة أحمد",
    "منى عبد الله", "نورهان طارق", "هدى سعيد", "إسلام فتحي", "محمود عادل", "آية مصطفى",
    "خالد ممدوح", "رنا حسام", "عبد الرحمن جمال", "مريم وليد", "شريف نبيل", "ياسمين عمرو", "طارق رضا",
]
STREETS = [
    "شارع مكرم عبيد", "شارع عباس العقاد", "شارع الطيران", "شارع النزهة", "شارع الحجاز",
    "شارع التسعين الشمالي", "شارع مصطفى النحاس", "شارع جسر السويس", "شارع الميرغني",
]
NOTES = ["", "", "", "", "من غير بصل لو سمحت", "زوّد الطحينة", "الجرس مش شغال، كلمني أول ما توصل", "سخن لو سمحت"]
COUPONS = [
    {"code": "HAWY10", "description": "خصم 10% على طلبك (لحد 50 جنيه)", "kind": "percent",
     "value": Decimal("10"), "max_discount": Decimal("50"), "min_subtotal": Decimal("0")},
    {"code": "AHLAN25", "description": "25 جنيه خصم على الطلبات فوق 200 جنيه", "kind": "fixed",
     "value": Decimal("25"), "max_discount": None, "min_subtotal": Decimal("200")},
]
# Hours people order at (weights): a lunch bump and a bigger dinner rush.
ORDER_HOURS = {12: 2, 13: 5, 14: 6, 15: 4, 16: 3, 17: 3, 18: 4, 19: 7, 20: 9, 21: 10, 22: 8, 23: 6, 24: 3, 25: 1}
# Orders that are still moving in the dashboard right now: (minutes ago, status).
LIVE_ORDERS = [(3, "pending"), (6, "pending"), (11, "confirmed"), (17, "preparing"), (24, "preparing"), (36, "on_the_way")]
STEP_MINUTES = {"confirmed": 2, "preparing": 5, "on_the_way": 22, "completed": 48}


class Command(BaseCommand):
    help = "تجهيز الموقع للعرض: محتوى المنيو، كوبونات، وطلبات تجريبية بإحصائياتها."

    def add_arguments(self, parser):
        parser.add_argument("--days", type=int, default=14, help="عدد أيام الطلبات التجريبية (الافتراضي 14).")
        parser.add_argument("--phone", default="", help="رقمك اللي يظهر في زرار الاتصال وواتساب أثناء العرض.")
        parser.add_argument("--seed", type=int, default=None, help="رقم ثابت لتكرار نفس البيانات (للاختبارات).")
        parser.add_argument("--clear", action="store_true", help="امسح الطلبات التجريبية بس ومتعملش حاجة تانية.")
        parser.add_argument("--keep-menu", action="store_true", help="متعدلش المنيو والإعدادات (لو عدلتهم بإيدك).")

    def handle(self, *args, days, phone, seed, clear, keep_menu, **options):
        removed = self.clear_demo_orders()
        if clear:
            self.stdout.write(self.style.SUCCESS(f"اتمسح {removed} طلب تجريبي. الطلبات الحقيقية زي ما هي."))
            return
        if not 1 <= days <= 60:
            raise CommandError("--days لازم يكون بين 1 و 60.")
        if phone:
            phone = normalize_phone(phone)
            validate_phone(phone)

        if not keep_menu:
            call_command("seed_restaurant", stdout=self.stdout)
            self.prepare_settings(phone)
        self.prepare_coupons()
        tables = self.prepare_tables()
        created = self.create_orders(days, random.Random(seed))
        self.stdout.write(self.style.SUCCESS(
            f"الديمو جاهز: {created} طلب تجريبي على {days} يوم (منهم {len(LIVE_ORDERS)} شغالين دلوقتي)، "
            "وكوبونات HAWY10 و AHLAN25."
        ))
        if tables:
            self.stdout.write(f"واتضاف {tables} ترابيزة (1 لـ 8 في كل فرع) — أكوادها في لوحة التحكم ← الترابيزات و QR.")
        if not phone:
            self.stdout.write("تلميح: ضيف --phone 01xxxxxxxxx عشان زرار الاتصال وواتساب يظهروا برقمك.")
        self.stdout.write("قبل الاستخدام الحقيقي: python manage.py prepare_demo --clear")

    # --- pieces -------------------------------------------------------------------------
    def clear_demo_orders(self) -> int:
        demo = Order.objects.filter(idempotency_key__startswith=DEMO_KEY_PREFIX)
        count = demo.count()
        demo.delete()
        return count

    def prepare_settings(self, phone: str) -> None:
        restaurant = RestaurantSettings.get_solo()
        # Wide hours so the client can place an order whenever the meeting happens.
        restaurant.opens_at = time(10, 0)
        restaurant.closes_at = time(3, 0)
        restaurant.closed_days = []
        restaurant.is_accepting_orders = True
        restaurant.pause_message = ""
        restaurant.opening_hours = {"daily": "10:00 ص – 3:00 ص"}
        if phone:
            restaurant.phone = restaurant.whatsapp = phone
        restaurant.save()
        branches = Branch.objects.all()
        for branch in branches:
            branch.opening_hours = {"daily": "10:00 ص – 3:00 ص"}
            if phone:
                branch.phone = phone
            branch.save()

    def prepare_coupons(self) -> None:
        for data in COUPONS:
            Coupon.objects.update_or_create(
                code=data["code"],
                defaults={**data, "description_en": english(data["description"]),
                          "is_active": True, "starts_at": None, "ends_at": None,
                          "max_uses": None, "max_uses_per_phone": None},
            )

    def prepare_tables(self) -> int:
        """Tables 1–8 per active branch, so the QR flow can be shown. Existing ones stay as they are."""
        created = 0
        for branch in Branch.objects.filter(is_active=True):
            for number in range(1, 9):
                _, made = DiningTable.objects.get_or_create(branch=branch, label=str(number))
                created += made
        return created

    @transaction.atomic
    def create_orders(self, days: int, rng: random.Random) -> int:
        products = list(
            Product.objects.filter(is_active=True, is_available=True, category__is_active=True)
            .prefetch_related("option_groups__options")
        )
        if not products:
            raise CommandError("المنيو فاضي. شغّل seed_restaurant الأول أو شيل --keep-menu.")
        zones = list(DeliveryZone.objects.filter(is_active=True))
        branches = list(Branch.objects.filter(is_active=True))
        self.tables = {}
        for table in DiningTable.objects.filter(is_active=True, branch__in=branches):
            self.tables.setdefault(table.branch_id, []).append(table)
        coupons = {coupon.code: coupon for coupon in Coupon.objects.filter(code__in=[c["code"] for c in COUPONS])}
        now = timezone.localtime()
        today = now.date()
        tz = timezone.get_current_timezone()
        created = 0

        for back in range(days - 1, -1, -1):
            day = today - timedelta(days=back)
            busy = day.weekday() in (3, 4)  # Thursday and Friday nights are busier
            count = rng.randint(9, 15) + (5 if busy else 0) + rng.randint(0, back % 3)
            hours, weights = zip(*ORDER_HOURS.items())
            for _ in range(count):
                hour = rng.choices(hours, weights)[0]
                when = timezone.make_aware(datetime.combine(day, time.min), tz) + timedelta(hours=hour, minutes=rng.randint(0, 59))
                if when > now - timedelta(minutes=60):
                    continue  # recent minutes belong to the live orders below
                status = "cancelled" if rng.random() < 0.06 else "completed"
                self.make_order(rng, products, zones, branches, coupons, when, status, now)
                created += 1

        for minutes_ago, status in LIVE_ORDERS:
            when = now - timedelta(minutes=minutes_ago, seconds=rng.randint(0, 50))
            self.make_order(rng, products, zones, branches, coupons, when, status, now)
            created += 1
        return created

    def make_order(self, rng, products, zones, branches, coupons, when, status, now) -> Order:
        lines = self.pick_lines(rng, products)
        subtotal = quantize_money(sum(line["unit_price"] * line["quantity"] for line in lines))
        delivery = status == "on_the_way" or rng.random() < 0.78 or not branches
        zone = rng.choice(zones) if delivery and zones else None
        fee = (zone.fee if zone else RestaurantSettings.get_solo().delivery_fee) if delivery else Decimal("0")
        coupon = None
        if rng.random() < 0.15:
            candidate = coupons.get(rng.choice(["HAWY10", "HAWY10", "AHLAN25"]))
            if candidate and subtotal >= candidate.min_subtotal:
                coupon = candidate
        discount = compute_discount(coupon, subtotal) if coupon else Decimal("0")
        name = rng.choice(NAMES)
        branch = None if delivery else rng.choice(branches)
        table = None
        if branch and self.tables.get(branch.pk) and rng.random() < 0.5:
            table = rng.choice(self.tables[branch.pk])  # eaten in the restaurant, ordered by QR
        order = Order.objects.create(
            idempotency_key=f"{DEMO_KEY_PREFIX}{uuid.uuid4().hex}",
            customer_name=name,
            phone="" if table and rng.random() < 0.6 else f"0100000{rng.randint(1000, 9999)}",
            address=f"{rng.randint(1, 90)} {rng.choice(STREETS)} - الدور {rng.randint(1, 9)}" if delivery else "",
            area=zone.name if zone else ("القاهرة" if delivery else ""),
            notes=rng.choice(NOTES),
            branch=branch,
            table=table,
            table_label=table.label if table else "",
            delivery_zone=zone,
            coupon=coupon,
            coupon_code=coupon.code if coupon else "",
            fulfillment_type="delivery" if delivery else ("dine_in" if table else "pickup"),
            payment_method="card_on_delivery" if rng.random() < 0.2 else "cash",
            subtotal=subtotal,
            delivery_fee=fee,
            discount=discount,
            total=subtotal - discount + fee,
            status=status,
            eta_minutes=max(p["prep"] for p in lines) + (30 + (zone.extra_minutes if zone else 0) if delivery else 0),
        )
        OrderItem.objects.bulk_create([
            OrderItem(order=order, product=line["product"], product_name=line["product"].name,
                      unit_price=line["unit_price"], quantity=line["quantity"], options=line["options"],
                      line_total=quantize_money(line["unit_price"] * line["quantity"]))
            for line in lines
        ])
        Order.objects.filter(pk=order.pk).update(created_at=when, updated_at=when)
        OrderStatusEvent.objects.bulk_create(self.timeline(order, status, when, delivery, now))
        return order

    def timeline(self, order, status, when, delivery, now) -> list[OrderStatusEvent]:
        events = [OrderStatusEvent(order=order, status="pending", created_at=when)]
        if status == "cancelled":
            return events + [OrderStatusEvent(order=order, status="cancelled", created_at=when + timedelta(minutes=4))]
        path = ["confirmed", "preparing", "on_the_way", "completed"] if delivery else ["confirmed", "preparing", "completed"]
        if status != "pending":
            for step in path[: path.index(status) + 1]:
                at = min(when + timedelta(minutes=STEP_MINUTES[step]), now)
                events.append(OrderStatusEvent(order=order, status=step, created_at=at))
        return events

    def pick_lines(self, rng, products) -> list[dict]:
        weights = [4 if p.is_popular else (2 if p.is_featured else 1) for p in products]
        chosen = []
        for product in rng.choices(products, weights, k=rng.choices([1, 2, 3, 4], [3, 5, 3, 1])[0]):
            if product not in chosen:
                chosen.append(product)
        lines = []
        for product in chosen:
            options, extra = [], Decimal("0")
            for group in product.option_groups.all():
                available = [o for o in group.options.all() if o.is_available]
                if not available:
                    continue
                if group.min_select >= 1:
                    picks = [rng.choices(available, [len(available) - i for i in range(len(available))])[0]]
                elif rng.random() < 0.3:
                    picks = rng.sample(available, k=min(len(available), rng.randint(1, max(1, group.max_select))))
                else:
                    picks = []
                for option in picks:
                    options.append({"id": option.pk, "group": group.name, "name": option.name,
                                    "price_delta": f"{option.price_delta:.2f}"})
                    extra += option.price_delta
            lines.append({
                "product": product, "options": options, "unit_price": product.price + extra,
                "quantity": rng.choices([1, 2, 3], [7, 3, 1])[0], "prep": product.preparation_minutes,
            })
        return lines
