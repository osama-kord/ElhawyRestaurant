from __future__ import annotations

from collections import OrderedDict
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from rest_framework import serializers

from .models import (
    Branch,
    Category,
    Order,
    OrderItem,
    OrderStatusEvent,
    Product,
    RestaurantSettings,
)
from .validators import ARABIC_NAME, normalize_phone, quantize_money, validate_phone


def _context_currency(serializer: serializers.Serializer) -> str:
    """Read the currency once per response instead of once per order (avoids N+1)."""
    context = serializer.context
    if "_currency" not in context:
        context["_currency"] = RestaurantSettings.get_solo().currency
    return context["_currency"]


def image_url(image) -> str | None:
    if not image:
        return None
    name = str(image)
    if name.startswith(("http://", "https://", "/")):
        return name
    return f"{settings.MEDIA_URL}{name.lstrip('/')}"


class RestaurantSettingsSerializer(serializers.ModelSerializer):
    online_payment_enabled = serializers.SerializerMethodField()
    delivery_minutes = serializers.SerializerMethodField()

    class Meta:
        model = RestaurantSettings
        fields = [
            "id", "name", "tagline", "phone", "whatsapp", "address",
            "opening_hours", "delivery_fee", "minimum_order", "currency",
            "online_payment_enabled", "delivery_minutes",
        ]

    def get_online_payment_enabled(self, obj) -> bool:
        return bool(settings.PAYMOB_ENABLED)

    def get_delivery_minutes(self, obj) -> int:
        return settings.ORDER_DELIVERY_MINUTES


class CategorySerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()
    product_count = serializers.SerializerMethodField()

    class Meta:
        model = Category
        fields = [
            "id", "name", "slug", "description", "image", "icon", "order",
            "product_count",
        ]

    def get_image(self, obj: Category) -> str | None:
        return image_url(obj.image)

    def get_product_count(self, obj: Category) -> int:
        count = getattr(obj, "product_count", None)
        return count if count is not None else obj.products.filter(is_available=True).count()


class ProductSerializer(serializers.ModelSerializer):
    category_name = serializers.CharField(source="category.name", read_only=True)
    category_slug = serializers.SlugField(source="category.slug", read_only=True)
    image = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id", "category", "category_name", "category_slug", "name", "slug",
            "description", "long_description", "price", "old_price", "image",
            "is_featured", "is_popular", "is_available", "preparation_minutes",
            "calories", "tags", "order",
        ]

    def get_image(self, obj: Product) -> str | None:
        return image_url(obj.image)


class BranchSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()

    class Meta:
        model = Branch
        fields = [
            "id", "name", "slug", "address", "phone", "map_url", "latitude",
            "longitude", "opening_hours", "image", "order",
        ]

    def get_image(self, obj: Branch) -> str | None:
        return image_url(obj.image)


class OrderItemInputSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(
        min_value=1,
        error_messages={
            "required": "معرّف الصنف مطلوب.",
            "invalid": "معرّف الصنف يجب أن يكون عددًا صحيحًا.",
            "min_value": "معرّف الصنف غير صالح.",
        },
    )
    quantity = serializers.IntegerField(
        min_value=1,
        max_value=100,
        error_messages={
            "required": "الكمية مطلوبة.",
            "invalid": "الكمية يجب أن تكون عددًا صحيحًا.",
            "min_value": "يجب أن تكون الكمية 1 على الأقل.",
            "max_value": "الحد الأقصى للكمية هو 100.",
        },
    )


class OrderCreateSerializer(serializers.Serializer):
    customer_name = serializers.CharField(
        max_length=80, min_length=2, validators=[ARABIC_NAME],
        error_messages={"required": "اسم العميل مطلوب."},
    )
    phone = serializers.CharField(
        max_length=20, validators=[validate_phone],
        error_messages={"required": "رقم الهاتف مطلوب."},
    )
    email = serializers.EmailField(
        required=False, allow_blank=True, max_length=120,
        error_messages={"invalid": "أدخل بريدًا إلكترونيًا صحيحًا."},
    )
    address = serializers.CharField(
        required=False, allow_blank=True, max_length=250, min_length=8,
        error_messages={"min_length": "اكتب عنوان توصيل واضحًا من 8 أحرف على الأقل."},
    )
    area = serializers.CharField(
        required=False, allow_blank=True, max_length=100, min_length=2,
        error_messages={"min_length": "اسم المنطقة قصير جدًا."},
    )
    notes = serializers.CharField(
        required=False, allow_blank=True, max_length=500,
        error_messages={"max_length": "الملاحظات يجب ألا تتجاوز 500 حرف."},
    )
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.all(), required=False, allow_null=True,
        error_messages={
            "does_not_exist": "الفرع المختار غير موجود.",
            "incorrect_type": "اختر فرعًا صحيحًا.",
        },
    )
    fulfillment_type = serializers.ChoiceField(
        choices=Order.FULFILLMENT_CHOICES, default="delivery",
        error_messages={"invalid_choice": "اختر التوصيل أو الاستلام من الفرع."},
    )
    payment_method = serializers.ChoiceField(
        choices=Order.PAYMENT_CHOICES, default="cash",
        error_messages={"invalid_choice": "اختر الدفع نقدًا أو بالبطاقة عند الاستلام أو الدفع أونلاين."},
    )
    items = serializers.ListField(
        child=OrderItemInputSerializer(), min_length=1, max_length=50,
        error_messages={
            "required": "أضف صنفًا واحدًا على الأقل إلى الطلب.",
            "not_a_list": "يجب إرسال الأصناف كقائمة.",
            "empty": "أضف صنفًا واحدًا على الأقل إلى الطلب.",
            "max_length": "يمكن طلب 50 صنفًا مختلفًا كحد أقصى.",
        },
    )
    # Monetary fields are read-only so client-supplied totals can never affect prices.
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    delivery_fee = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    def validate_customer_name(self, value: str) -> str:
        value = value.strip()
        if any(character.isdigit() for character in value):
            raise serializers.ValidationError("اسم العميل يجب ألا يحتوي على أرقام.")
        return value

    def validate_phone(self, value: str) -> str:
        return normalize_phone(value)

    def validate_address(self, value: str) -> str:
        return value.strip()

    def validate_area(self, value: str) -> str:
        return value.strip()

    def validate_branch(self, value: Branch | None) -> Branch | None:
        if value is not None and not value.is_active:
            raise serializers.ValidationError("هذا الفرع غير متاح حاليًا.")
        return value

    def validate(self, attrs: dict) -> dict:
        fulfillment_type = attrs.get("fulfillment_type", "delivery")
        branch = attrs.get("branch")
        if fulfillment_type == "delivery":
            if not attrs.get("address"):
                raise serializers.ValidationError({"address": "عنوان التوصيل مطلوب."})
            if not attrs.get("area"):
                raise serializers.ValidationError({"area": "المنطقة مطلوبة لخدمة التوصيل."})
        elif not branch:
            raise serializers.ValidationError({"branch": "اختر فرعًا لاستلام الطلب."})
        else:
            attrs["address"] = ""
            attrs["area"] = ""

        products = Product.objects.filter(
            pk__in=[item["product_id"] for item in attrs["items"]]
        ).select_related("category")
        active_products = {
            product.pk: product
            for product in products
            if product.is_available and product.is_active and product.category.is_active
        }
        errors = {}
        for index, item in enumerate(attrs["items"]):
            if item["product_id"] not in active_products:
                errors[str(index)] = {
                    "product_id": "هذا الصنف غير موجود أو غير متاح حاليًا."
                }
        if errors:
            raise serializers.ValidationError({"items": errors})

        merged: OrderedDict[int, dict] = OrderedDict()
        for item in attrs["items"]:
            product_id = item["product_id"]
            merged[product_id] = merged.get(product_id, 0) + item["quantity"]
        for index, item in enumerate(attrs["items"]):
            if merged[item["product_id"]] > 100:
                errors[str(index)] = {
                    "quantity": "الحد الأقصى للكمية الإجمالية للصنف الواحد هو 100."
                }
        if errors:
            raise serializers.ValidationError({"items": errors})

        attrs["_merged_items"] = merged
        subtotal = sum(
            (active_products[product_id].price * quantity for product_id, quantity in merged.items()),
            Decimal("0.00"),
        )
        restaurant_settings = RestaurantSettings.get_solo()
        if subtotal < restaurant_settings.minimum_order:
            raise serializers.ValidationError({
                "items": (
                    f"الحد الأدنى للطلب {restaurant_settings.minimum_order:.2f} "
                    f"{restaurant_settings.currency}، وقيمة أصنافك {subtotal:.2f} "
                    f"{restaurant_settings.currency}."
                )
            })
        attrs["_restaurant_settings"] = restaurant_settings
        return attrs

    @transaction.atomic
    def create(self, validated_data: dict) -> Order:
        merged = validated_data["_merged_items"]
        # Re-read and lock products so availability and prices are stable while ordering.
        products = {
            product.pk: product
            for product in Product.objects.select_for_update()
            .filter(pk__in=list(merged))
            .select_related("category")
            .order_by("pk")
            if product.is_available and product.is_active and product.category.is_active
        }
        if set(products) != set(merged):
            raise serializers.ValidationError({
                "items": "أحد الأصناف لم يعد متاحًا. يرجى تحديث الطلب والمحاولة مجددًا."
            })

        restaurant_settings = RestaurantSettings.objects.select_for_update().get(pk=1)
        subtotal = sum(
            (products[product_id].price * quantity for product_id, quantity in merged.items()),
            Decimal("0.00"),
        )
        if subtotal < restaurant_settings.minimum_order:
            raise serializers.ValidationError({
                "items": (
                    f"الحد الأدنى للطلب {restaurant_settings.minimum_order:.2f} "
                    f"{restaurant_settings.currency}."
                )
            })

        branch = validated_data.get("branch")
        if branch is not None:
            branch = Branch.objects.select_for_update().get(pk=branch.pk)
            if not branch.is_active:
                raise serializers.ValidationError({"branch": "هذا الفرع غير متاح حاليًا."})

        delivery_fee = (
            restaurant_settings.delivery_fee
            if validated_data["fulfillment_type"] == "delivery"
            else Decimal("0.00")
        )
        total = quantize_money(subtotal + delivery_fee)
        eta_minutes = max(
            (products[product_id].preparation_minutes for product_id in merged), default=15
        )
        if validated_data["fulfillment_type"] == "delivery":
            eta_minutes += settings.ORDER_DELIVERY_MINUTES
        order = Order.objects.create(
            idempotency_key=validated_data.get("idempotency_key") or None,
            eta_minutes=eta_minutes,
            customer_name=validated_data["customer_name"],
            phone=validated_data["phone"],
            email=validated_data.get("email", ""),
            address=validated_data.get("address", ""),
            area=validated_data.get("area", ""),
            notes=validated_data.get("notes", ""),
            branch=branch,
            fulfillment_type=validated_data["fulfillment_type"],
            payment_method=validated_data["payment_method"],
            payment_status=(
                "pending" if validated_data["payment_method"] == "paymob" else "not_required"
            ),
            subtotal=subtotal,
            delivery_fee=delivery_fee,
            total=total,
        )
        OrderItem.objects.bulk_create([
            OrderItem(
                order=order,
                product=products[product_id],
                product_name=products[product_id].name,
                unit_price=products[product_id].price,
                quantity=quantity,
                line_total=quantize_money(products[product_id].price * quantity),
            )
            for product_id, quantity in merged.items()
        ])
        OrderStatusEvent.objects.create(order=order, status=order.status, created_at=order.created_at)
        return order


class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = [
            "id", "product", "product_name", "unit_price", "quantity", "line_total"
        ]


class OrderStatusEventSerializer(serializers.ModelSerializer):
    status_display = serializers.CharField(source="get_status_display", read_only=True)

    class Meta:
        model = OrderStatusEvent
        fields = ["status", "status_display", "created_at"]


class OrderDetailSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    timeline = OrderStatusEventSerializer(source="status_events", many=True, read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    fulfillment_display = serializers.CharField(source="get_fulfillment_type_display", read_only=True)
    payment_display = serializers.CharField(source="get_payment_method_display", read_only=True)
    currency = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "order_number", "code", "customer_name", "phone", "email", "address", "area",
            "notes", "branch", "branch_name", "fulfillment_type", "fulfillment_display",
            "payment_method", "payment_display", "payment_status", "subtotal",
            "delivery_fee", "total", "currency", "status", "status_display",
            "eta_minutes", "created_at", "updated_at", "items", "timeline",
        ]

    def get_currency(self, obj: Order) -> str:
        return _context_currency(self)


class OrderTrackingSerializer(serializers.ModelSerializer):
    """Deliberately excludes name, contacts, address, area, and private notes."""

    items = OrderItemSerializer(many=True, read_only=True)
    timeline = OrderStatusEventSerializer(source="status_events", many=True, read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    currency = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "order_number", "code", "branch_name", "fulfillment_type", "payment_method",
            "payment_status", "subtotal", "delivery_fee", "total", "currency", "status",
            "status_display", "eta_minutes", "created_at", "updated_at", "items", "timeline",
        ]

    def get_currency(self, obj: Order) -> str:
        return _context_currency(self)
