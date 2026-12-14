from __future__ import annotations

from decimal import Decimal

from rest_framework import serializers

from .models import Branch, Order, Product, RestaurantSettings


class OrderStatusUpdateSerializer(serializers.Serializer):
    status = serializers.ChoiceField(
        choices=Order.STATUS_CHOICES,
        error_messages={
            "required": "حالة الطلب مطلوبة.",
            "invalid_choice": "اختر حالة صحيحة للطلب.",
        },
    )


class ManageProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)

    class Meta:
        model = Product
        fields = [
            "id", "category", "category_name", "name", "slug", "description",
            "price", "old_price", "is_active", "is_available", "is_featured",
            "is_popular", "order",
        ]


class ManageProductUpdateSerializer(serializers.ModelSerializer):
    price = serializers.DecimalField(
        max_digits=10, decimal_places=2, min_value=Decimal("0.01"),
        error_messages={"min_value": "سعر الصنف يجب أن يكون أكبر من صفر."},
    )

    class Meta:
        model = Product
        fields = [
            "name", "price", "is_available", "is_active", "is_featured",
            "is_popular", "description",
        ]

    def validate_price(self, value: Decimal) -> Decimal:
        if value <= 0:
            raise serializers.ValidationError("سعر الصنف يجب أن يكون أكبر من صفر.")
        return value

    def validate(self, attrs: dict) -> dict:
        price = attrs.get("price")
        old_price = self.instance.old_price if self.instance else None
        # The database enforces old_price >= price; surface a clear error instead of a 500.
        if price is not None and old_price is not None and price > old_price:
            raise serializers.ValidationError({
                "price": "السعر الجديد أعلى من السعر القديم المعروض؛ عدّل السعر القديم أولًا."
            })
        return attrs


class ManageSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = RestaurantSettings
        fields = [
            "id", "name", "tagline", "phone", "whatsapp", "address",
            "opening_hours", "delivery_fee", "minimum_order", "currency",
        ]
        read_only_fields = ["id"]


class ManageBranchSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = ["id", "name", "slug", "address", "phone", "is_active", "order"]


class ManageBranchUpdateSerializer(serializers.ModelSerializer):
    class Meta:
        model = Branch
        fields = ["name", "address", "phone", "is_active", "order"]