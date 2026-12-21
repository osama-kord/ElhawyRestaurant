"""Owner reports: the end-of-day summary and the Excel export.

A restaurant "day" starts at opening time, not midnight: with hours 10:00 → 03:00, an
order at 01:30 on Tuesday belongs to Monday. Both reports use that definition.
"""
from __future__ import annotations

import io
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal

from django.db.models import Count, Sum
from django.utils import timezone

from ..models import Order, OrderItem, RestaurantSettings

WEEKDAY_NAMES = ["الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت", "الحد"]
MONTHS = ["يناير", "فبراير", "مارس", "أبريل", "مايو", "يونيو", "يوليو", "أغسطس", "سبتمبر", "أكتوبر", "نوفمبر", "ديسمبر"]
MAX_EXPORT_DAYS = 366


def _settings() -> RestaurantSettings:
    return RestaurantSettings.get_solo()


def day_start(day: date, settings: RestaurantSettings | None = None) -> datetime:
    settings = settings or _settings()
    return timezone.make_aware(datetime.combine(day, settings.opens_at))


def business_day(moment: datetime | None = None, settings: RestaurantSettings | None = None) -> date:
    """The restaurant day a moment belongs to (before opening time = the previous day)."""
    settings = settings or _settings()
    local = timezone.localtime(moment or timezone.now())
    return local.date() if local.time() >= settings.opens_at else local.date() - timedelta(days=1)


def last_finished_day(moment: datetime | None = None, settings: RestaurantSettings | None = None) -> date:
    """The latest restaurant day whose closing time has passed (what a night-time summary reports)."""
    settings = settings or _settings()
    now = timezone.localtime(moment or timezone.now())
    day = business_day(now, settings)
    end = timezone.make_aware(datetime.combine(day, settings.closes_at))
    if settings.closes_at <= settings.opens_at:
        end += timedelta(days=1)
    return day if now >= end else day - timedelta(days=1)


def day_label(day: date) -> str:
    return f"{WEEKDAY_NAMES[day.weekday()]} {day.day} {MONTHS[day.month - 1]}"


def money_text(value) -> str:
    value = Decimal(value or 0)
    return f"{value:,.0f}" if value == value.to_integral() else f"{value:,.2f}"


def orders_between(first: date, last: date):
    settings = _settings()
    return Order.objects.filter(
        created_at__gte=day_start(first, settings), created_at__lt=day_start(last + timedelta(days=1), settings)
    )


@dataclass
class DaySummary:
    day: date
    orders: int
    cancelled: int
    revenue: Decimal
    avg_order: Decimal
    delivery: int
    pickup: int
    discounts: Decimal
    top: list[dict]
    last_week_revenue: Decimal
    busiest_hour: int | None
    dine_in: int = 0

    @property
    def change_vs_last_week(self) -> int | None:
        if not self.last_week_revenue:
            return None
        return round((self.revenue - self.last_week_revenue) * 100 / self.last_week_revenue)

    def as_dict(self) -> dict:
        return {
            "date": self.day.isoformat(),
            "label": day_label(self.day),
            "orders": self.orders,
            "cancelled": self.cancelled,
            "revenue": f"{self.revenue:.2f}",
            "avg_order": f"{self.avg_order:.2f}",
            "delivery": self.delivery,
            "pickup": self.pickup,
            "dine_in": self.dine_in,
            "discounts": f"{self.discounts:.2f}",
            "top": self.top,
            "last_week_revenue": f"{self.last_week_revenue:.2f}",
            "change_vs_last_week": self.change_vs_last_week,
            "busiest_hour": self.busiest_hour,
            "message": push_message(self),
        }


def summarize(day: date) -> DaySummary:
    rows = orders_between(day, day)
    active = rows.exclude(status="cancelled")
    totals = active.aggregate(revenue=Sum("total"), discounts=Sum("discount"), count=Count("id"))
    revenue = Decimal(totals["revenue"] or 0)
    count = totals["count"] or 0
    top = [
        {"name": row["product_name"], "quantity": row["quantity"], "revenue": f"{Decimal(row['revenue'] or 0):.2f}"}
        for row in OrderItem.objects.filter(order__in=active)
        .values("product_name").annotate(quantity=Sum("quantity"), revenue=Sum("line_total"))
        .order_by("-quantity", "-revenue")[:3]
    ]
    hours: dict[int, int] = {}
    for created in active.values_list("created_at", flat=True):
        hour = timezone.localtime(created).hour
        hours[hour] = hours.get(hour, 0) + 1
    opens = _settings().opens_at.hour
    last_week = orders_between(day - timedelta(days=7), day - timedelta(days=7)).exclude(status="cancelled")
    return DaySummary(
        day=day,
        orders=count,
        cancelled=rows.filter(status="cancelled").count(),
        revenue=revenue,
        avg_order=(revenue / count).quantize(Decimal("0.01")) if count else Decimal("0.00"),
        delivery=active.filter(fulfillment_type="delivery").count(),
        pickup=active.filter(fulfillment_type="pickup").count(),
        dine_in=active.filter(fulfillment_type="dine_in").count(),
        discounts=Decimal(totals["discounts"] or 0),
        top=top,
        last_week_revenue=Decimal(last_week.aggregate(value=Sum("total"))["value"] or 0),
        # Ties go to the earlier hour of the shift (13:00 comes before 01:00 the next night).
        busiest_hour=max(hours, key=lambda h: (hours[h], -((h - opens) % 24))) if hours else None,
    )


def _hour_text(hour: int) -> str:
    if 5 <= hour < 12:
        suffix = "الصبح"
    elif 12 <= hour < 15:
        suffix = "الضهر"
    elif 15 <= hour < 18:
        suffix = "العصر"
    else:
        suffix = "بالليل"
    shown = hour % 12 or 12
    return f"{shown} {suffix}"


def push_message(summary: DaySummary) -> dict:
    title = f"ملخص يوم {day_label(summary.day)} 📊"
    if not summary.orders:
        body = "مفيش طلبات اتسجلت في اليوم ده."
        if summary.cancelled:
            body += f" ({summary.cancelled} ملغي)"
        return {"title": title, "body": body, "url": "/dashboard/stats", "tag": f"daily-{summary.day.isoformat()}"}
    lines = [f"{summary.orders} طلب · {money_text(summary.revenue)} ج.م · متوسط {summary.avg_order:,.0f}"]
    if summary.top:
        lines.append(f"الأكثر طلبًا: {summary.top[0]['name']} ({summary.top[0]['quantity']})")
    extras = []
    change = summary.change_vs_last_week
    if change is not None:
        extras.append(f"{'↑' if change >= 0 else '↓'} {abs(change)}% عن {WEEKDAY_NAMES[summary.day.weekday()]} اللي فات")
    if summary.cancelled:
        extras.append(f"{summary.cancelled} ملغي")
    if summary.busiest_hour is not None:
        extras.append(f"الذروة {_hour_text(summary.busiest_hour)}")
    if extras:
        lines.append(" · ".join(extras))
    return {"title": title, "body": "\n".join(lines), "url": "/dashboard/stats", "tag": f"daily-{summary.day.isoformat()}"}


def send_summary(summary: DaySummary, subscriptions=None) -> int:
    """Push the summary to every manager's phone (or to the given devices)."""
    from . import push

    if not push.is_configured():
        return 0
    subscriptions = push.staff_subscriptions(managers_only=True) if subscriptions is None else subscriptions
    payload = push_message(summary)
    return sum(push.send(sub, payload) for sub in subscriptions)


# --- Excel -------------------------------------------------------------------------------

def build_orders_workbook(first: date, last: date) -> bytes:
    from openpyxl import Workbook
    from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
    from openpyxl.utils import get_column_letter

    settings = _settings()
    orders = list(
        orders_between(first, last).select_related("branch", "delivery_zone").prefetch_related("items")
        .order_by("created_at")
    )
    header_font = Font(bold=True, color="FFFFFF")
    header_fill = PatternFill("solid", fgColor="352219")
    accent_fill = PatternFill("solid", fgColor="FBE7C2")
    thin = Side(style="thin", color="E3D8CB")
    money = '#,##0.00'

    wb = Workbook()

    def sheet(title: str, headers: list[str], widths: list[int]):
        ws = wb.create_sheet(title)
        ws.sheet_view.rightToLeft = True
        ws.append(headers)
        for index, width in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(index)].width = width
            cell = ws.cell(row=1, column=index)
            cell.font, cell.fill = header_font, header_fill
            cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        ws.freeze_panes = "A2"
        ws.row_dimensions[1].height = 28
        return ws

    def write(ws, row: list, money_columns=()):
        ws.append(row)
        current = ws.max_row
        for index, value in enumerate(row, start=1):
            cell = ws.cell(row=current, column=index)
            if isinstance(value, str):
                cell.data_type = "s"  # a customer typing "=…" stays plain text
            if index in money_columns:
                cell.number_format = money
            cell.alignment = Alignment(vertical="top", wrap_text=isinstance(value, str) and len(value) > 30)
            cell.border = Border(bottom=thin)

    # Orders, one per row.
    ws_orders = sheet(
        "الطلبات",
        ["الكود", "يوم العمل", "التاريخ", "الساعة", "العميل", "الموبايل", "النوع", "المنطقة / الفرع", "العنوان",
         "الأصناف", "الدفع", "حالة الدفع", "الحالة", "قيمة الأكل", "التوصيل", "الخصم", "الكوبون", "الإجمالي", "ملاحظات"],
        [10, 12, 12, 8, 20, 14, 10, 16, 30, 45, 14, 12, 12, 12, 10, 10, 12, 12, 30],
    )
    per_day: dict[date, dict] = {}
    payment_totals: dict[str, list] = {}
    for order in orders:
        local = timezone.localtime(order.created_at)
        day = business_day(order.created_at, settings)
        items = " + ".join(
            f"{item.quantity}× {item.product_name}"
            + (f" ({'، '.join(option.get('name', '') for option in item.options)})" if getattr(item, "options", None) else "")
            for item in order.items.all()
        )
        if order.fulfillment_type == "delivery":
            place = order.delivery_zone.name if order.delivery_zone else order.area
        else:
            place = order.branch.name if order.branch else ""
            if order.table_label:
                place = f"{place} · ترابيزة {order.table_label}"
        write(ws_orders, [
            order.code, day, local.date(), local.strftime("%H:%M"), order.customer_name, order.phone,
            order.get_fulfillment_type_display(), place or "", order.address, items,
            order.get_payment_method_display(), order.get_payment_status_display(), order.get_status_display(),
            order.subtotal, order.delivery_fee, order.discount, order.coupon_code, order.total, order.notes,
        ], money_columns=(14, 15, 16, 18))
        for column in (2, 3):
            ws_orders.cell(row=ws_orders.max_row, column=column).number_format = "yyyy-mm-dd"
        bucket = per_day.setdefault(day, {"orders": 0, "cancelled": 0, "food": Decimal(0), "delivery": Decimal(0), "discount": Decimal(0), "total": Decimal(0)})
        if order.status == "cancelled":
            bucket["cancelled"] += 1
            continue
        bucket["orders"] += 1
        bucket["food"] += order.subtotal
        bucket["delivery"] += order.delivery_fee
        bucket["discount"] += order.discount
        bucket["total"] += order.total
        pay = payment_totals.setdefault(order.get_payment_method_display(), [0, Decimal(0)])
        pay[0] += 1
        pay[1] += order.total
    if orders:
        ws_orders.auto_filter.ref = ws_orders.dimensions

    # Dishes.
    ws_items = sheet("الأصناف", ["الصنف", "الكمية", "عدد الطلبات", "الإيراد"], [32, 10, 12, 14])
    item_rows = (
        OrderItem.objects.filter(order__in=[o.pk for o in orders if o.status != "cancelled"])
        .values("product_name").annotate(quantity=Sum("quantity"), orders=Count("order", distinct=True), revenue=Sum("line_total"))
        .order_by("-quantity", "-revenue")
    )
    for row in item_rows:
        write(ws_items, [row["product_name"], row["quantity"], row["orders"], row["revenue"]], money_columns=(4,))

    # Summary first.
    ws = wb.active
    ws.title = "الملخص"
    ws.sheet_view.rightToLeft = True
    ws.column_dimensions["A"].width = 22
    for letter in "BCDEFG":
        ws.column_dimensions[letter].width = 14
    ws["A1"] = f"تقرير طلبات {settings.name}"
    ws["A1"].font = Font(bold=True, size=15)
    ws["A2"] = f"من {day_label(first)} {first.year} لـ {day_label(last)} {last.year}"
    ws["A3"] = f"اليوم بيبدأ من ميعاد الفتح ({settings.opens_at.strftime('%H:%M')}). الملغي مش محسوب في الإيراد."
    ws["A3"].font = Font(italic=True, color="7A6A5C")
    active_days = list(per_day.values())
    total_orders = sum(d["orders"] for d in active_days)
    total_revenue = sum((d["total"] for d in active_days), Decimal(0))
    totals = [
        ("عدد الطلبات", total_orders, False),
        ("الملغي", sum(d["cancelled"] for d in active_days), False),
        ("إجمالي المبيعات", total_revenue, True),
        ("منها رسوم توصيل", sum((d["delivery"] for d in active_days), Decimal(0)), True),
        ("خصومات الكوبونات", sum((d["discount"] for d in active_days), Decimal(0)), True),
        ("متوسط الطلب", (total_revenue / total_orders).quantize(Decimal("0.01")) if total_orders else Decimal(0), True),
    ]
    for offset, (label, value, is_money) in enumerate(totals):
        ws.cell(row=5 + offset, column=1, value=label).font = Font(bold=True)
        cell = ws.cell(row=5 + offset, column=2, value=value)
        cell.fill = accent_fill
        if is_money:
            cell.number_format = money
    start = 5 + len(totals) + 1
    headers = ["اليوم", "الطلبات", "الملغي", "قيمة الأكل", "التوصيل", "الخصم", "الإجمالي"]
    for index, title in enumerate(headers, start=1):
        cell = ws.cell(row=start, column=index, value=title)
        cell.font, cell.fill = header_font, header_fill
    row_number = start
    for day in sorted(per_day):
        d = per_day[day]
        row_number += 1
        values = [f"{day_label(day)}", d["orders"], d["cancelled"], d["food"], d["delivery"], d["discount"], d["total"]]
        for index, value in enumerate(values, start=1):
            cell = ws.cell(row=row_number, column=index, value=value)
            if index >= 4:
                cell.number_format = money
    if payment_totals:
        row_number += 2
        ws.cell(row=row_number, column=1, value="طريقة الدفع").font = Font(bold=True)
        ws.cell(row=row_number, column=2, value="الطلبات").font = Font(bold=True)
        ws.cell(row=row_number, column=3, value="المبلغ").font = Font(bold=True)
        for method, (count, amount) in sorted(payment_totals.items(), key=lambda item: -item[1][1]):
            row_number += 1
            ws.cell(row=row_number, column=1, value=method)
            ws.cell(row=row_number, column=2, value=count)
            ws.cell(row=row_number, column=3, value=amount).number_format = money
    wb.properties.title = f"طلبات {first.isoformat()} - {last.isoformat()}"

    buffer = io.BytesIO()
    wb.save(buffer)
    return buffer.getvalue()
