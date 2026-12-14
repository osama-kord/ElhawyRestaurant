from __future__ import annotations

import json
import uuid

from django.db import connection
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

from .models import Branch, Category, Order, Product, RestaurantSettings
from .serializers import (
    BranchSerializer,
    CategorySerializer,
    OrderCreateSerializer,
    OrderDetailSerializer,
    OrderTrackingSerializer,
    ProductSerializer,
    RestaurantSettingsSerializer,
)
from .services.paymob import PaymobError, create_checkout, process_webhook
from .services.whatsapp import enqueue_order_notifications


class PublicReadThrottle(ScopedRateThrottle):
    scope = "read"


class OrderCreationThrottle(ScopedRateThrottle):
    scope = "order_create"


class PaymentCreationThrottle(ScopedRateThrottle):
    scope = "payment_create"


class PaymentWebhookThrottle(ScopedRateThrottle):
    scope = "payment_webhook"


class RestaurantSettingsView(generics.RetrieveAPIView):
    serializer_class = RestaurantSettingsSerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"

    def get_object(self):
        return RestaurantSettings.get_solo()


class CategoryListView(generics.ListAPIView):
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


class ProductListView(generics.ListAPIView):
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
        ).select_related("category")
        params = self.request.query_params

        category_slug = params.get("category", "").strip()
        if category_slug:
            queryset = queryset.filter(category__slug=category_slug)

        search = params.get("search", "").strip()
        if search:
            # Cast JSON to text so tag search works on both SQLite and PostgreSQL.
            queryset = queryset.annotate(
                tags_text=Cast("tags", output_field=TextField())
            )
            queryset = queryset.filter(
                Q(name__icontains=search)
                | Q(description__icontains=search)
                | Q(long_description__icontains=search)
                | Q(tags_text__icontains=search)
                | Q(tags_text__icontains=json.dumps(search, ensure_ascii=True)[1:-1])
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
                    parameter: "استخدم true أو false لهذا المرشح."
                })
        return queryset


class ProductDetailView(generics.RetrieveAPIView):
    serializer_class = ProductSerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"
    lookup_field = "slug"

    def get_queryset(self):
        return Product.objects.filter(
            is_active=True, category__is_active=True
        ).select_related("category")


class BranchListView(generics.ListAPIView):
    serializer_class = BranchSerializer
    permission_classes = [AllowAny]
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"

    def get_queryset(self):
        return Branch.objects.filter(is_active=True)


class OrderCreateView(generics.GenericAPIView):
    serializer_class = OrderCreateSerializer
    permission_classes = [AllowAny]
    throttle_classes = [OrderCreationThrottle]
    throttle_scope = "order_create"

    def post(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order = serializer.save()
        if order.payment_method != "paymob":
            enqueue_order_notifications(order, "created")
        response_serializer = OrderDetailSerializer(
            order, context=self.get_serializer_context()
        )
        return Response(response_serializer.data, status=status.HTTP_201_CREATED)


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
        return generics.get_object_or_404(Order, order_number=order_number)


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
