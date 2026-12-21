"""Web Push: the public key, and subscribing a browser (customer per order, or a staff device)."""
from __future__ import annotations

import re
import uuid

from django.conf import settings
from django.http import Http404
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import Order, PushSubscription
from .services.push import endpoint_allowed, is_configured
from .views_manage import ManageAuthMixin

KEY_RE = re.compile(r"^[A-Za-z0-9_-]+=*$")
MAX_DEVICES_PER_ORDER = 5


class PushSubscribeThrottle(ScopedRateThrottle):
    scope_attr = "throttle_scope"


class PushKeysSerializer(serializers.Serializer):
    p256dh = serializers.CharField(min_length=80, max_length=200)
    auth = serializers.CharField(min_length=16, max_length=100)

    def validate(self, attrs):
        if not all(KEY_RE.match(value) for value in attrs.values()):
            raise serializers.ValidationError("مفاتيح الإشعارات مش صحيحة.")
        return attrs


class PushSubscriptionSerializer(serializers.Serializer):
    endpoint = serializers.URLField(max_length=600)
    keys = PushKeysSerializer()

    def validate_endpoint(self, value):
        if not endpoint_allowed(value):
            raise serializers.ValidationError("خدمة الإشعارات دي مش مدعومة.")
        return value


class EndpointSerializer(serializers.Serializer):
    endpoint = serializers.URLField(max_length=600)


def _require_configured():
    if not is_configured():
        return Response(
            {"detail": "الإشعارات مش متفعّلة على السيرفر.", "code": "push_disabled"},
            status=status.HTTP_503_SERVICE_UNAVAILABLE,
        )
    return None


def _user_agent(request) -> str:
    return request.headers.get("User-Agent", "")[:200]


class PushKeyView(APIView):
    """GET → {enabled, public_key}: what the browser needs to subscribe."""

    permission_classes = [AllowAny]
    authentication_classes: list = []

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        response = Response({"enabled": is_configured(), "public_key": settings.VAPID_PUBLIC_KEY if is_configured() else ""})
        response["Cache-Control"] = "public, max-age=3600"
        return response


class OrderPushView(APIView):
    """A customer's browser asks to hear about one order's progress (or stops asking)."""

    permission_classes = [AllowAny]
    authentication_classes: list = []
    throttle_classes = [PushSubscribeThrottle]
    throttle_scope = "push_subscribe"

    def _order(self, order_number) -> Order:
        try:
            return Order.objects.get(order_number=uuid.UUID(str(order_number)))
        except (ValueError, Order.DoesNotExist):
            raise Http404

    @extend_schema(request=PushSubscriptionSerializer, responses={201: OpenApiTypes.OBJECT})
    def post(self, request, order_number):
        if (blocked := _require_configured()) is not None:
            return blocked
        order = self._order(order_number)
        if order.status in ("completed", "cancelled"):
            return Response({"detail": "الطلب ده خلص خلاص."}, status=status.HTTP_400_BAD_REQUEST)
        serializer = PushSubscriptionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        existing = order.push_subscriptions.filter(audience="customer", endpoint=data["endpoint"]).first()
        if existing is None and order.push_subscriptions.filter(audience="customer").count() >= MAX_DEVICES_PER_ORDER:
            return Response({"detail": "الطلب ده متفعّل عليه إشعارات على أجهزة كتير."}, status=status.HTTP_400_BAD_REQUEST)
        PushSubscription.objects.update_or_create(
            audience="customer", order=order, endpoint=data["endpoint"],
            defaults={"p256dh": data["keys"]["p256dh"], "auth": data["keys"]["auth"],
                      "user_agent": _user_agent(request), "failures": 0},
        )
        return Response({"subscribed": True}, status=status.HTTP_201_CREATED)

    @extend_schema(request=EndpointSerializer, responses={204: None})
    def delete(self, request, order_number):
        order = self._order(order_number)
        serializer = EndpointSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        order.push_subscriptions.filter(audience="customer", endpoint=serializer.validated_data["endpoint"]).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManagePushView(ManageAuthMixin, APIView):
    """A staff device asks to hear about every new order (or stops asking)."""

    @extend_schema(request=PushSubscriptionSerializer, responses={201: OpenApiTypes.OBJECT})
    def post(self, request):
        if (blocked := _require_configured()) is not None:
            return blocked
        serializer = PushSubscriptionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        PushSubscription.objects.update_or_create(
            audience="staff", endpoint=data["endpoint"],
            defaults={"user": request.user, "p256dh": data["keys"]["p256dh"], "auth": data["keys"]["auth"],
                      "user_agent": _user_agent(request), "failures": 0},
        )
        return Response({"subscribed": True, "devices": PushSubscription.objects.filter(audience="staff").count()},
                        status=status.HTTP_201_CREATED)

    @extend_schema(request=EndpointSerializer, responses={204: None})
    def delete(self, request):
        serializer = EndpointSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        PushSubscription.objects.filter(audience="staff", endpoint=serializer.validated_data["endpoint"]).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)
