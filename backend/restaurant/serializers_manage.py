from __future__ import annotations

from decimal import Decimal

from rest_framework import serializers

from .models import Branch, Coupon, DeliveryZone, Order, RestaurantSettings


class OrderStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=Order.STATUS_CHOICES,
        error_messages={
            "required": "حالة الطلب مطلوبة.",
            "invalid_choice": "اختر حالة صحيحة للطلب.",
        },
    )


class ManageSettingsSerializer(serializers.ModelSerializer):
    status = serializers.SerializerMethodField()

    class Meta:
        model = RestaurantSettings
        fields = [
            "id", "name", "name_en", "tagline", "tagline_en", "phone", "whatsapp", "address",
            "address_en", "opening_hours", "delivery_fee", "minimum_order", "currency",
            "opens_at", "closes_at", "closed_days", "is_accepting_orders", "pause_message",
            "pause_message_en",
            "status",
        ]
        read_only_fields = ["id"]

    def get_status(self, obj) -> dict:
        from .services.hours import hours_status

        return hours_status(obj).as_dict()

    def validate_closed_days(self, value):
        from .validators import validate_weekdays
        from django.core.exceptions import ValidationError as DjangoValidationError

        try:
            validate_weekdays(value)
        except DjangoValidationError as exc:
            raise serializers.ValidationError(exc.messages)
        return sorted(set(value))


class ManageBranchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = ["id", "name", "name_en", "slug", "address", "address_en", "phone", "is_active", "order"]


class ManageBranchUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = ["name", "name_en", "address", "address_en", "phone", "is_active", "order"]

class ManageDeliveryZoneSerializer(serializers.ModelSerializer):
    order_count = serializers.IntegerField(source="orders.count", read_only=True)

    class Meta:
        model = DeliveryZone
        fields = [
            "id", "name", "name_en", "fee", "minimum_order", "extra_minutes", "is_active", "order",
            "order_count",
        ]

    def validate_name(self, value: str) -> str:
        value = value.strip()
        queryset = DeliveryZone.objects.filter(name=value)
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("توجد منطقة بنفس الاسم.")
        return value


class ManageCouponSerializer(serializers.ModelSerializer):
    # Annotated by the view: orders that used the code, excluding cancelled ones.
    uses_count = serializers.IntegerField(read_only=True, default=0)
    discount_total = serializers.DecimalField(
        max_digits=12, decimal_places=2, read_only=True, default=Decimal("0.00")
    )

    class Meta:
        model = Coupon
        fields = [
            "id", "code", "description", "description_en", "kind", "value", "max_discount", "min_subtotal",
            "starts_at", "ends_at", "max_uses", "max_uses_per_phone", "is_active",
            "created_at", "uses_count", "discount_total",
        ]
        read_only_fields = ["id", "created_at"]

    def validate_code(self, value: str) -> str:
        value = value.strip().upper()
        if not value.replace("-", "").replace("_", "").isalnum() or not value.isascii():
            raise serializers.ValidationError("الكود حروف إنجليزي وأرقام بس، من غير مسافات.")
        queryset = Coupon.objects.filter(code=value)
        if self.instance is not None:
            queryset = queryset.exclude(pk=self.instance.pk)
        if queryset.exists():
            raise serializers.ValidationError("فيه كوبون بنفس الكود.")
        return value

    def validate(self, attrs: dict) -> dict:
        kind = attrs.get("kind", getattr(self.instance, "kind", "percent"))
        value = attrs.get("value", getattr(self.instance, "value", None))
        if kind == "percent" and value is not None and value > 100:
            raise serializers.ValidationError({"value": "النسبة لازم تكون من 1 لـ 100."})
        starts = attrs.get("starts_at", getattr(self.instance, "starts_at", None))
        ends = attrs.get("ends_at", getattr(self.instance, "ends_at", None))
        if starts and ends and ends <= starts:
            raise serializers.ValidationError({"ends_at": "تاريخ النهاية لازم يكون بعد البداية."})
        return attrs
