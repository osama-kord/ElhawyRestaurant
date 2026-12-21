"""The kitchen screen: what to cook now, in the order it came in.

It shows dishes, choices, notes and timers only: no prices, phone numbers or addresses,
so a tablet on the kitchen wall can stay signed in with a kitchen account.
"""
from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.authentication import SessionAuthentication
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import Order
from .permissions import IsKitchenScreen
from .services import push
from .services.activity import record
from .services.orders import transition_order_status

RECENT = timedelta(minutes=15)
DEFAULT_PREP_MINUTES = 20


class KitchenThrottle(ScopedRateThrottle):
    scope = "manage"


class KitchenMixin:
    authentication_classes = [SessionAuthentication]
    permission_classes = [IsKitchenScreen]
    throttle_classes = [KitchenThrottle]
    throttle_scope = "manage"


def _event_time(order: Order, status_value: str):
    times = [event.created_at for event in order.status_events.all() if event.status == status_value]
    return times[-1].isoformat() if times else None


def kitchen_ticket(order: Order) -> dict:
    items = list(order.items.all())
    prep = [item.product.preparation_minutes for item in items if item.product and item.product.preparation_minutes]
    first_name = (order.customer_name or "").split(" ")[0]
    return {
        "order_number": str(order.order_number),
        "code": order.code,
        "status": order.status,
        "fulfillment_type": order.fulfillment_type,
        "branch_name": order.branch.name if order.branch else None,
        # Pickup orders are called out by name at the counter; delivery needs no name here.
        "customer_first_name": first_name if order.fulfillment_type in ("pickup", "dine_in") else "",
        "table_label": order.table_label,
        "notes": order.notes,
        "created_at": order.created_at.isoformat(),
        "confirmed_at": _event_time(order, "confirmed") or order.created_at.isoformat(),
        "started_at": _event_time(order, "preparing"),
        "ready_at": order.kitchen_ready_at.isoformat() if order.kitchen_ready_at else None,
        "cancelled_at": _event_time(order, "cancelled"),
        "target_minutes": max(prep) if prep else DEFAULT_PREP_MINUTES,
        "items": [
            {"id": item.id, "name": item.product_name, "quantity": item.quantity,
             "options": [option.get("name", "") for option in (item.options or []) if isinstance(option, dict)]}
            for item in items
        ],
    }


def _orders():
    return Order.objects.select_related("branch").prefetch_related("items__product", "status_events")


class KitchenBoardView(KitchenMixin, APIView):
    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        now = timezone.now()
        active = _orders().filter(status__in=["confirmed", "preparing"], kitchen_ready_at__isnull=True).order_by("created_at")
        ready = _orders().filter(kitchen_ready_at__gte=now - RECENT).exclude(status="cancelled").order_by("-kitchen_ready_at")[:12]
        # Orders cancelled after the kitchen had them: the cooks must stop.
        cancelled = [
            order for order in _orders().filter(status="cancelled", updated_at__gte=now - RECENT).order_by("-updated_at")[:12]
            if any(event.status in ("confirmed", "preparing") for event in order.status_events.all())
        ]
        return Response({
            "server_time": now.isoformat(),
            "pending_count": Order.objects.filter(status="pending").count(),
            "orders": [kitchen_ticket(order) for order in active],
            "ready": [kitchen_ticket(order) for order in ready],
            "cancelled": [kitchen_ticket(order) for order in cancelled],
        })


class KitchenActionView(KitchenMixin, APIView):
    """POST start | ready | undo-ready."""

    @extend_schema(request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request, order_number, action):
        order = generics.get_object_or_404(_orders(), order_number=order_number)
        label = f"#{order.code}"
        if order.status == "cancelled":
            return Response({"detail": "الطلب ده اتلغى. وقّف تحضيره."}, status=status.HTTP_409_CONFLICT)
        if order.status == "pending":
            return Response({"detail": "الطلب لسه ما اتأكدش من الكاشير."}, status=status.HTTP_409_CONFLICT)

        if action in ("start", "ready") and order.status == "confirmed":
            try:
                transition_order_status(order, "preparing")
            except ValueError:
                return Response({"detail": "الطلب ده أونلاين ولسه ما اتدفعش."}, status=status.HTTP_409_CONFLICT)
            record(request.user, "order.preparing", "order", f"المطبخ بدأ يحضّر الطلب {label}",
                   target_id=order.order_number, label=label, changes={"status": ["تم التأكيد", "جارٍ التحضير"]})

        if action == "ready":
            with transaction.atomic():
                locked = Order.objects.select_for_update().get(pk=order.pk)
                if locked.kitchen_ready_at is None:
                    locked.kitchen_ready_at = timezone.now()
                    locked.save(update_fields=["kitchen_ready_at", "updated_at"])
                    record(request.user, "order.ready", "order", f"الطلب {label} جاهز من المطبخ",
                           target_id=order.order_number, label=label)
                    if locked.fulfillment_type == "pickup":
                        push.notify_order(locked, "kitchen_ready")
        elif action == "undo-ready":
            if not order.kitchen_ready_at or timezone.now() - order.kitchen_ready_at > RECENT:
                return Response({"detail": "مينفعش ترجّع الطلب ده للمطبخ دلوقتي."}, status=status.HTTP_409_CONFLICT)
            Order.objects.filter(pk=order.pk).update(kitchen_ready_at=None, updated_at=timezone.now())
            record(request.user, "order.unready", "order", f"رجوع الطلب {label} للمطبخ تاني",
                   target_id=order.order_number, label=label)
        elif action != "start":
            return Response({"detail": "Unknown action."}, status=status.HTTP_404_NOT_FOUND)

        return Response(kitchen_ticket(_orders().get(pk=order.pk)))
