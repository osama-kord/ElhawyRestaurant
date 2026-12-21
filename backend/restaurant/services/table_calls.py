"""Customers at a table calling the waiter or asking for the bill."""
from __future__ import annotations

import logging
from datetime import timedelta
from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from ..models import Order, RestaurantSettings, TableCall
from . import push

logger = logging.getLogger(__name__)

# A sitting rarely lasts longer than this; older orders on the table belong to someone else.
SITTING = timedelta(hours=6)
# A call nobody answered for this long is stale (the shift ended, the customer left).
STALE = timedelta(hours=2)


def sitting_orders(table):
    """Orders on the table since its last settled bill, within one sitting."""
    since = timezone.now() - SITTING
    last_bill = (
        table.calls.filter(kind="bill", status="done", done_at__gte=since)
        .order_by("-done_at").values_list("done_at", flat=True).first()
    )
    orders = Order.objects.filter(table=table, created_at__gte=last_bill or since).exclude(status="cancelled")
    return orders


def bill_for(table) -> tuple[Decimal, int]:
    orders = sitting_orders(table)
    total = orders.aggregate(total=Sum("total"))["total"] or Decimal("0")
    return total, orders.count()


def active_calls(table=None):
    calls = TableCall.objects.filter(status__in=TableCall.ACTIVE, created_at__gte=timezone.now() - STALE)
    return calls.filter(table=table) if table is not None else calls


@transaction.atomic
def create_call(table, kind: str, payment: str = "") -> tuple[TableCall, bool]:
    """One open call of each kind per table: pressing again returns the one already waiting."""
    existing = active_calls(table).select_for_update().filter(kind=kind).first()
    if existing:
        if kind == "bill" and payment and existing.payment != payment:
            existing.payment = payment
            existing.save(update_fields=["payment"])
        return existing, False
    call = TableCall(table=table, kind=kind, payment=payment if kind == "bill" else "")
    if kind == "bill":
        call.bill_total, call.bill_orders = bill_for(table)
    call.save()
    call_id = call.pk
    transaction.on_commit(lambda: _safe_notify(call_id))
    return call, True


def money(amount: Decimal | None) -> str:
    currency = RestaurantSettings.get_solo().currency
    return f"{(amount or 0):.0f} {'ج.م' if currency in ('EGP', 'ج.م') else currency}"


def staff_message(call: TableCall) -> dict:
    table = call.table
    if call.kind == "bill":
        title = f"ترابيزة {table.label} عاوزة الحساب 🧾"
        parts = [table.branch.name]
        if call.bill_orders:
            parts.append(money(call.bill_total))
        if call.payment:
            parts.append(call.get_payment_display())
    else:
        title = f"ترابيزة {table.label} بتنادي الجرسون 🙋"
        parts = [table.branch.name]
    return {
        "title": title,
        "body": " · ".join(parts),
        "url": "/dashboard",
        "tag": f"table-call-{call.pk}",
        "renotify": True,
    }


def notify_staff(call_id: int) -> int:
    if not push.is_configured():
        return 0
    call = TableCall.objects.select_related("table__branch").filter(pk=call_id).first()
    if call is None or call.status not in TableCall.ACTIVE:
        return 0
    payload = staff_message(call)
    return sum(push.send(sub, payload) for sub in push.staff_subscriptions())


def _safe_notify(call_id: int) -> None:
    try:
        notify_staff(call_id)
    except Exception:  # pragma: no cover - a failed push must never fail the call
        logger.exception("Push for table call %s crashed", call_id)
