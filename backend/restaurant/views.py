from __future__ import annotations

import json
import re
import uuid

from django.db import IntegrityError, connection, transaction
from django.db.models import Count, Q, TextField
from django.db.models.functions import Cast
from django.http import Http404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.exceptions import ValidationError
from rest_framework.filters import OrderingFilter
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers as drf_serializers

from .models import Branch, Category, DeliveryZone, Order, Product, RestaurantSettings
from .serializers import (
    BranchSerializer,
    CategorySerializer,
    CouponCheckSerializer,
    DeliveryZoneSerializer,
    OrderCreateSerializer,
    OrderDetailSerializer,
    OrderTrackingSerializer,
    ProductSerializer,
    RestaurantSettingsSerializer,
)
from .services.hours import hours_status
from .services.paymob import PaymobError, create_checkout, process_webhook
from .services.whatsapp import enqueue_order_notifications
from .i18n import t


class PublicReadThrottle(ScopedRateThrottle):
    scope = "read"


class OrderCreationThrottle(ScopedRateThrottle):
    scope = "order_create"


class PaymentCreationThrottle(ScopedRateThrottle):
    scope = "payment_create"


class PaymentWebhookThrottle(ScopedRateThrottle):
    scope = "payment_webhook"


class CouponCheckThrottle(ScopedRateThrottle):
    # Low enough that guessing codes by brute force is impractical.
    scope = "coupon_check"


class PublicCacheMixin:
    """Let browsers and proxies reuse public catalogue reads briefly.

    Menu edits still show up within a minute, and repeat visits cost the server nothing.
    """

    cache_seconds = 60

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        if request.method in ("GET", "HEAD") and response.status_code == 200:
            response["Cache-Control"] = (
                f"public, max-age={self.cache_seconds}, stale-while-revalidate=300"
            )
        return response


class RestaurantSettingsView(PublicCacheMixin, generics.RetrieveAPIView):
    serializer_class = RestaurantSettingsSerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"

    def get_object(self):
        return RestaurantSettings.get_solo()


class CategoryListView(PublicCacheMixin, generics.ListAPIView):
    serializer_class = CategorySerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"

    def get_queryset(self):
        return Category.objects.filter(is_active=True).annotate(
            product_count=Count(
                "products", filter=Q(products__is_available=True), distinct=True
            )
        )


@extend_schema(parameters=[
    OpenApiParameter("category", str, description="Category slug"),
    OpenApiParameter("search", str, description="Search name, description and tags (Arabic and English)"),
    OpenApiParameter("featured", bool),
    OpenApiParameter("popular", bool),
    OpenApiParameter("available", bool),
])
class ProductListView(PublicCacheMixin, generics.ListAPIView):
    serializer_class = ProductSerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"
    filter_backends = [OrderingFilter]
    ordering_fields = [
        "order", "name", "price", "preparation_minutes", "calories"
    ]
    ordering = ["order", "name"]

    def get_queryset(self):
        queryset = Product.objects.filter(
            is_active=True, category__is_active=True
        ).select_related("category").prefetch_related("option_groups__options")
        params = self.request.query_params

        category_slug = params.get("category", "").strip()
        if category_slug:
            queryset = queryset.filter(category__slug=category_slug)

        search = params.get("search", "").strip()
        if search:
            # Cast JSON to text so tag search works on both SQLite and PostgreSQL.
            queryset = queryset.annotate(
                tags_text=Cast("tags", output_field=TextField()),
                tags_en_text=Cast("tags_en", output_field=TextField()),
            )
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(description__icontains=search)
                | Q(long_description__icontains=search)
                | Q(tags_text__icontains=search)
                | Q(tags_text__icontains=json.dumps(search, ensure_ascii=True)[1:-1])
                # The English copies, so a customer on the English site finds "kebab" too.
                | Q(name_en__icontains=search)
                | Q(description_en__icontains=search)
                | Q(tags_en_text__icontains=search)
            )

        for field, parameter in (
            ("is_featured", "featured"),
            ("is_popular", "popular"),
            ("is_available", "available"),
        ):
            raw_value = params.get(parameter)
            if raw_value is None:
                continue
            normalized = raw_value.strip().lower()
            if normalized in {"true", "1", "yes", "on"}:
                queryset = queryset.filter(**{field: True})
            elif normalized in {"false", "0", "no", "off"}:
                queryset = queryset.filter(**{field: False})
            else:
                raise ValidationError({
                    parameter: t("استخدم true أو false لهذا المرشح.", "Use true or false for this filter.")
                })
        return queryset


class ProductDetailView(PublicCacheMixin, generics.RetrieveAPIView):
    serializer_class = ProductSerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"
    lookup_field = "slug"

    def get_queryset(self):
        return Product.objects.filter(
            is_active=True, category__is_active=True
        ).select_related("category").prefetch_related("option_groups__options")


class DeliveryZoneListView(PublicCacheMixin, generics.ListAPIView):
    serializer_class = DeliveryZoneSerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"
    pagination_class = None

    def get_queryset(self):
        return DeliveryZone.objects.filter(is_active=True)


class CouponCheckView(APIView):
    """POST {code, subtotal, phone?} → the discount that code gives right now, or 400 with a reason."""

    permission_classes = [AllowAny]
    authentication_classes: list = []
    throttle_classes = [CouponCheckThrottle]
    throttle_scope = "coupon_check"

    @extend_schema(request=CouponCheckSerializer, responses={200: CouponCheckSerializer})
    def post(self, request):
        serializer = CouponCheckSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        response = Response(serializer.data)
        response["Cache-Control"] = "no-store"
        return response


class BranchListView(PublicCacheMixin, generics.ListAPIView):
    serializer_class = BranchSerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"

    def get_queryset(self):
        return Branch.objects.filter(is_active=True)


IDEMPOTENCY_KEY_RE = re.compile(r"^[A-Za-z0-9_-]{8,64}$")


def _order_queryset():
    return Order.objects.select_related("branch", "delivery_zone").prefetch_related(
        "items", "status_events"
    )


class OrderCreateView(generics.GenericAPIView):
    """Create an order. Send an ``Idempotency-Key`` header so retries never duplicate it."""

    serializer_class = OrderCreateSerializer
    permission_classes = [AllowAny]
    throttle_classes = [OrderCreationThrottle]
    throttle_scope = "order_create"

    def _replay(self, order: Order) -> Response:
        data = OrderDetailSerializer(order, context=self.get_serializer_context()).data
        return Response(data, status=status.HTTP_200_OK, headers={"Idempotent-Replayed": "true"})

    @extend_schema(
        parameters=[OpenApiParameter(
            "Idempotency-Key", str, OpenApiParameter.HEADER,
            description="8-64 chars [A-Za-z0-9_-]. Retrying with the same key returns the first order (200).",
        )],
        responses={201: OrderDetailSerializer, 200: OrderDetailSerializer},
    )
    def post(self, request, *args, **kwargs):
        key = request.headers.get("Idempotency-Key", "").strip()
        if key and not IDEMPOTENCY_KEY_RE.match(key):
            raise ValidationError({"idempotency_key": t("مفتاح منع التكرار غير صالح.", "The idempotency key is not valid.")})
        if key:
            existing = _order_queryset().filter(idempotency_key=key).first()
            if existing:
                return self._replay(existing)

        status_now = hours_status(RestaurantSettings.get_solo())
        if not status_now.accepting_orders:
            return Response(
                {"detail": t(status_now.message, status_now.message_en), "code": "restaurant_closed", "status": status_now.as_dict()},
                status=status.HTTP_409_CONFLICT,
            )

        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                order = serializer.save(idempotency_key=key or None)
        except IntegrityError:
            # Two identical submissions raced; return the one that won.
            existing = _order_queryset().filter(idempotency_key=key).first() if key else None
            if existing is None:
                raise
            return self._replay(existing)
        if order.payment_method != "paymob":
            enqueue_order_notifications(order, "created")
        order = _order_queryset().get(pk=order.pk)
        response_serializer = OrderDetailSerializer(
            order, context=self.get_serializer_context()
        )
        return Response(
            response_serializer.data,
            status=status.HTTP_201_CREATED,
            headers={"Location": f"/api/orders/{order.order_number}/track/"},
        )


class OrderTrackingView(generics.RetrieveAPIView):
    serializer_class = OrderTrackingSerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"
    lookup_field = "order_number"
    lookup_url_kwarg = "order_number"

    def get_object(self):
        raw_number = self.kwargs[self.lookup_url_kwarg]
        try:
            order_number = uuid.UUID(str(raw_number))
        except (ValueError, TypeError, AttributeError):
            raise Http404
        return generics.get_object_or_404(_order_queryset(), order_number=order_number)

    def finalize_response(self, request, response, *args, **kwargs):
        response = super().finalize_response(request, response, *args, **kwargs)
        response["Cache-Control"] = "no-store"
        return response


CheckoutResponse = inline_serializer("PaymobCheckoutResponse", {
    "order_number": drf_serializers.UUIDField(),
    "payment_status": drf_serializers.CharField(),
    "checkout_url": drf_serializers.URLField(),
})


@extend_schema(request=None, responses={200: CheckoutResponse})
class PaymobCheckoutView(generics.GenericAPIView):
    permission_classes = [AllowAny]
    throttle_classes = [PaymentCreationThrottle]
    throttle_scope = "payment_create"

    def post(self, request, order_number):
        try:
            parsed_number = uuid.UUID(str(order_number))
        except (ValueError, TypeError, AttributeError):
            raise Http404
        order = generics.get_object_or_404(Order, order_number=parsed_number)
        try:
            _, checkout_url = create_checkout(order)
        except PaymobError as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        return Response({
            "order_number": str(order.order_number),
            "payment_status": order.payment_status,
            "checkout_url": checkout_url,
        })


@extend_schema(
    request=OpenApiTypes.OBJECT,
    parameters=[OpenApiParameter("hmac", str, required=True)],
    responses={200: inline_serializer("WebhookAck", {"received": drf_serializers.BooleanField()})},
)
class PaymobWebhookView(APIView):
    authentication_classes = []
    permission_classes = [AllowAny]
    throttle_classes = [PaymentWebhookThrottle]
    throttle_scope = "payment_webhook"

    def post(self, request):
        payload = request.data
        if not isinstance(payload, dict):
            return Response(
                {"detail": "بيانات حدث الدفع غير صالحة."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            process_webhook(payload, request.query_params.get("hmac", ""))
        except PaymobError as exc:
            return Response({"detail": str(exc)}, status=exc.status_code)
        return Response({"received": True})


@extend_schema(responses={200: OpenApiTypes.OBJECT, 503: OpenApiTypes.OBJECT})
@api_view(["GET"])
@permission_classes([AllowAny])
def health_view(request):
    try:
        connection.ensure_connection()
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
            cursor.fetchone()
    except Exception:
        return Response(
            {"status": "error", "database": "unavailable", "service": "elhawy-restaurant"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return Response({
        "status": "ok",
        "database": "ok",
        "service": "elhawy-restaurant",
        "timestamp": timezone.now().isoformat(),
    })
