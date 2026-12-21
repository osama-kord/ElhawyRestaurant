from __future__ import annotations

import uuid
from datetime import datetime, time, timedelta
from decimal import Decimal

from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDate
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.authentication import SessionAuthentication
from rest_framework.pagination import PageNumberPagination
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema

from .models import Branch, Coupon, DeliveryZone, Order, OrderItem, Product, RestaurantSettings
from .serializers import OrderDetailSerializer
from .serializers_manage import (
    ManageBranchSerializer,
    ManageBranchUpdateSerializer,
    ManageCouponSerializer,
    ManageDeliveryZoneSerializer,
    ManageSettingsSerializer,
    OrderStatusUpdateSerializer,
)
from .permissions import IsManager, IsStaffMember, is_manager
from .services.orders import transition_order_status


class ManageThrottle(ScopedRateThrottle):
    scope = "manage"


class ManagePagination(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 100


class ManageAuthMixin:
    """Any active staff member (manager or cashier)."""

    authentication_classes = [SessionAuthentication]
    permission_classes = [IsStaffMember]
    throttle_classes = [ManageThrottle]
    throttle_scope = "manage"


class ManagerAuthMixin(ManageAuthMixin):
    """Managers only: money, menu structure, settings and staff."""

    permission_classes = [IsManager]


# What a cashier may change without a manager.
CASHIER_PRODUCT_FIELDS = {"is_available"}
CASHIER_SETTINGS_FIELDS = {"is_accepting_orders", "pause_message"}


def _cashier_blocked(request, allowed: set[str]) -> Response | None:
    if is_manager(request.user):
        return None
    if set(request.data.keys()) - allowed:
        return Response({"detail": IsManager.message}, status=status.HTTP_403_FORBIDDEN)
    return None


@extend_schema(parameters=[
    OpenApiParameter("status", str),
    OpenApiParameter("search", str, description="Order code, full order number, name or phone"),
])
class ManageOrderListView(ManageAuthMixin, generics.ListAPIView):
    serializer_class = OrderDetailSerializer
    pagination_class = ManagePagination

    def get_queryset(self):
        queryset = Order.objects.select_related("branch", "delivery_zone").prefetch_related(
            "items", "status_events"
        )
        params = self.request.query_params
        status_filter = params.get("status", "").strip()
        if status_filter:
            queryset = queryset.filter(status=status_filter)
        search = params.get("search", "").strip()
        if search:
            try:
                # A full order link/UUID: exact match works on every database backend.
                return queryset.filter(order_number=uuid.UUID(search))
            except ValueError:
                pass
            queryset = queryset.filter(
                Q(code__icontains=search.lstrip("#"))
                | Q(customer_name__icontains=search)
                | Q(phone__icontains=search)
            )
        return queryset


class ManageOrderDetailView(ManageAuthMixin, generics.RetrieveAPIView):
    serializer_class = OrderDetailSerializer
    queryset = Order.objects.select_related("branch", "delivery_zone").prefetch_related(
        "items", "status_events"
    )
    lookup_field = "order_number"
    lookup_url_kwarg = "order_number"


class ManageOrderStatusView(ManageAuthMixin, APIView):
    @extend_schema(request=OrderStatusUpdateSerializer, responses={200: OrderDetailSerializer})
    def post(self, request, order_number):
        order = generics.get_object_or_404(Order, order_number=order_number)
        serializer = OrderStatusUpdateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            transition_order_status(order, serializer.validated_data["status"])
        except ValueError:
            return Response(
                {"detail": "لا يمكن نقل الطلب إلى هذه الحالة الآن."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        order = (
            Order.objects.select_related("branch", "delivery_zone")
            .prefetch_related("items", "status_events")
            .get(pk=order.pk)
        )
        return Response(OrderDetailSerializer(order).data)


class ManageSettingsView(ManageAuthMixin, APIView):
    serializer_class = ManageSettingsSerializer

    @extend_schema(responses={200: ManageSettingsSerializer})
    def get(self, request):
        return Response(ManageSettingsSerializer(RestaurantSettings.get_solo()).data)

    @extend_schema(request=ManageSettingsSerializer, responses={200: ManageSettingsSerializer})
    def patch(self, request):
        if (blocked := _cashier_blocked(request, CASHIER_SETTINGS_FIELDS)) is not None:
            return blocked
        instance = RestaurantSettings.get_solo()
        serializer = ManageSettingsSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ManageDeliveryZoneListView(ManagerAuthMixin, generics.ListCreateAPIView):
    serializer_class = ManageDeliveryZoneSerializer
    pagination_class = None
    queryset = DeliveryZone.objects.order_by("order", "name")


class ManageDeliveryZoneDetailView(ManagerAuthMixin, generics.RetrieveUpdateDestroyAPIView):
    """Zones already used by orders are deactivated instead of deleted, to keep history."""

    serializer_class = ManageDeliveryZoneSerializer
    queryset = DeliveryZone.objects.all()

    def perform_destroy(self, instance):
        if instance.orders.exists():
            instance.is_active = False
            instance.save(update_fields=["is_active"])
        else:
            instance.delete()


def _coupon_queryset():
    used = Q(orders__status__in=[s for s, _ in Order.STATUS_CHOICES if s != "cancelled"])
    return Coupon.objects.annotate(
        uses_count=Count("orders", filter=used),
        discount_total=Sum("orders__discount", filter=used),
    ).order_by("-created_at")


class ManageCouponListView(ManagerAuthMixin, generics.ListCreateAPIView):
    serializer_class = ManageCouponSerializer
    pagination_class = None

    def get_queryset(self):
        return _coupon_queryset()


class ManageCouponDetailView(ManagerAuthMixin, generics.RetrieveUpdateDestroyAPIView):
    """Codes already used by orders are deactivated instead of deleted, to keep history."""

    serializer_class = ManageCouponSerializer

    def get_queryset(self):
        return _coupon_queryset()

    def perform_destroy(self, instance):
        if instance.orders.exists():
            instance.is_active = False
            instance.save(update_fields=["is_active"])
        else:
            instance.delete()


class ManageBranchListView(ManagerAuthMixin, generics.ListAPIView):
    serializer_class = ManageBranchSerializer
    pagination_class = None
    queryset = Branch.objects.order_by("order", "name")


class ManageBranchUpdateView(ManagerAuthMixin, generics.UpdateAPIView):
    serializer_class = ManageBranchUpdateSerializer
    queryset = Branch.objects.all()


def _money(value) -> str:
    return str(Decimal(value or 0).quantize(Decimal("0.01")))


class ManageStatsView(ManagerAuthMixin, APIView):
    """Owner sales overview. Revenue counts every order except cancelled ones."""

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        today = timezone.localdate()
        week_start = today - timedelta(days=6)
        week_start_dt = timezone.make_aware(datetime.combine(week_start, time.min))
        active = Order.objects.exclude(status="cancelled")

        today_rows = active.filter(created_at__date=today)
        total_revenue = active.aggregate(value=Sum("total"))["value"]
        total_orders = active.count()

        status_counts = {key: 0 for key, _ in Order.STATUS_CHOICES}
        for row in Order.objects.values("status").annotate(count=Count("id")):
            status_counts[row["status"]] = row["count"]

        daily_rows = (
            active.filter(created_at__gte=week_start_dt)
            .annotate(day=TruncDate("created_at", tzinfo=timezone.get_current_timezone()))
            .values("day")
            .annotate(orders=Count("id"), revenue=Sum("total"))
        )
        by_day = {row["day"]: row for row in daily_rows}
        daily = []
        for offset in range(7):
            day = week_start + timedelta(days=offset)
            row = by_day.get(day)
            daily.append({
                "date": day.isoformat(),
                "orders": row["orders"] if row else 0,
                "revenue": _money(row["revenue"] if row else 0),
            })

        top_products = [
            {
                "name": row["product_name"],
                "quantity": row["quantity"],
                "revenue": _money(row["revenue"]),
            }
            for row in (
                OrderItem.objects.exclude(order__status="cancelled")
                .values("product_name")
                .annotate(quantity=Sum("quantity"), revenue=Sum("line_total"))
                .order_by("-quantity", "-revenue")[:5]
            )
        ]

        return Response({
            "currency": RestaurantSettings.get_solo().currency,
            "today": {
                "orders": today_rows.count(),
                "revenue": _money(today_rows.aggregate(value=Sum("total"))["value"]),
                "pending": status_counts["pending"],
            },
            "totals": {
                "orders": total_orders,
                "revenue": _money(total_revenue),
                "avg_order": _money(
                    Decimal(total_revenue or 0) / total_orders if total_orders else 0
                ),
                "completed": status_counts["completed"],
            },
            "status_counts": status_counts,
            "daily": daily,
            "top_products": top_products,
        })