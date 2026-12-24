from __future__ import annotations

from collections import OrderedDict
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import serializers

from .models import (
    Branch,
    Category,
    Coupon,
    DeliveryZone,
    DiningTable,
    Order,
    OrderItem,
    OrderStatusEvent,
    Product,
    ProductOption,
    ProductOptionGroup,
    RestaurantSettings,
)
from .services.coupons import compute_discount, coupon_error, find_coupon, normalize_code
from .services.hours import hours_status
from .validators import ARABIC_NAME, normalize_phone, quantize_money, validate_phone
from .i18n import localized, lt, t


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
    status = serializers.SerializerMethodField()
    has_delivery_zones = serializers.SerializerMethodField()

    class Meta:
        model = RestaurantSettings
        fields = [
            "id", "name", "name_en", "tagline", "tagline_en", "phone", "whatsapp",
            "address", "address_en",
            "opening_hours", "delivery_fee", "minimum_order", "currency",
            "opens_at", "closes_at", "closed_days",
            "online_payment_enabled", "delivery_minutes", "has_delivery_zones", "status",
        ]

    def get_status(self, obj) -> dict:
        return hours_status(obj).as_dict()

    def get_has_delivery_zones(self, obj) -> bool:
        return DeliveryZone.objects.filter(is_active=True).exists()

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
            "id", "name", "name_en", "slug", "description", "description_en", "image",
            "icon", "order",
            "product_count",
        ]

    def get_image(self, obj: Category) -> str | None:
        return image_url(obj.image)

    def get_product_count(self, obj: Category) -> int:
        count = getattr(obj, "product_count", None)
        return count if count is not None else obj.products.filter(is_available=True).count()


class ProductOptionSerializer(serializers.ModelSerializer):
    class Meta:
        model = ProductOption
        fields = ["id", "name", "name_en", "price_delta", "is_available"]


class ProductOptionGroupSerializer(serializers.ModelSerializer):
    options = ProductOptionSerializer(many=True, read_only=True)

    class Meta:
        model = ProductOptionGroup
        fields = ["id", "name", "name_en", "min_select", "max_select", "options"]


class DeliveryZoneSerializer(serializers.ModelSerializer):
    class Meta:
        model = DeliveryZone
        fields = ["id", "name", "name_en", "fee", "minimum_order", "extra_minutes"]


class ProductSerializer(serializers.ModelSerializer):
    option_groups = ProductOptionGroupSerializer(many=True, read_only=True)
    category_name = serializers.CharField(source="category.name", read_only=True)
    category_name_en = serializers.CharField(source="category.name_en", read_only=True)
    category_slug = serializers.SlugField(source="category.slug", read_only=True)
    image = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = [
            "id", "category", "category_name", "category_name_en", "category_slug", "name",
            "name_en", "slug", "description", "description_en", "long_description",
            "long_description_en", "price", "old_price", "image",
            "is_featured", "is_popular", "is_available", "preparation_minutes",
            "calories", "tags", "tags_en", "order", "option_groups",
        ]

    def get_image(self, obj: Product) -> str | None:
        return image_url(obj.image)


class BranchSerializer(serializers.ModelSerializer):
    image = serializers.SerializerMethodField()

    class Meta:
        model = Branch
        fields = [
            "id", "name", "name_en", "slug", "address", "address_en", "phone", "map_url", "latitude",
            "longitude", "opening_hours", "image", "order",
        ]

    def get_image(self, obj: Branch) -> str | None:
        return image_url(obj.image)


class OrderItemInputSerializer(serializers.Serializer):
    product_id = serializers.IntegerField(
        min_value=1,
        error_messages={
            "required": lt("معرّف الصنف مطلوب.", "The dish ID is required."),
            "invalid": lt("معرّف الصنف يجب أن يكون عددًا صحيحًا.", "The dish ID must be a whole number."),
            "min_value": lt("معرّف الصنف غير صالح.", "The dish ID is not valid."),
        },
    )
    quantity = serializers.IntegerField(
        min_value=1,
        max_value=100,
        error_messages={
            "required": lt("الكمية مطلوبة.", "Quantity is required."),
            "invalid": lt("الكمية يجب أن تكون عددًا صحيحًا.", "Quantity must be a whole number."),
            "min_value": lt("يجب أن تكون الكمية 1 على الأقل.", "Quantity must be at least 1."),
            "max_value": lt("الحد الأقصى للكمية هو 100.", "The maximum quantity is 100."),
        },
    )
    option_ids = serializers.ListField(
        child=serializers.IntegerField(min_value=1), required=False, default=list, max_length=30,
        error_messages={"not_a_list": lt("يجب إرسال الاختيارات كقائمة.", "Options must be sent as a list.")},
    )

    def validate_option_ids(self, value: list[int]) -> list[int]:
        if len(set(value)) != len(value):
            raise serializers.ValidationError(t("لا يمكن تكرار نفس الاختيار.", "The same option can't be chosen twice."))
        return sorted(value)


def _options_error(product: Product, option_ids: list[int]) -> str | None:
    """Return an Arabic error if the chosen options break the product's rules."""
    groups = list(product.option_groups.all())
    valid = {
        option.pk: (group, option)
        for group in groups
        for option in group.options.all()
    }
    for option_id in option_ids:
        if option_id not in valid:
            return t("أحد الاختيارات غير موجود لهذا الصنف.", "One of the options doesn't exist for this dish.")
        if not valid[option_id][1].is_available:
            return t(f"«{valid[option_id][1].name}» غير متاح حاليًا.", f"“{localized(valid[option_id][1], 'name')}” is not available right now.")
    for group in groups:
        chosen = sum(1 for option_id in option_ids if valid[option_id][0].pk == group.pk)
        if chosen < group.min_select:
            return t(f"اختر {group.name}.", f"Choose {localized(group, 'name')}.")
        if chosen > group.max_select:
            return t(f"يمكنك اختيار {group.max_select} كحد أقصى من «{group.name}».", f"You can choose up to {group.max_select} from “{localized(group, 'name')}”.")
    return None


def _option_snapshot(product: Product, option_ids: list[int]) -> tuple[list[dict], Decimal]:
    lookup = {
        option.pk: (group, option)
        for group in product.option_groups.all()
        for option in group.options.all()
    }
    snapshot, extra = [], Decimal("0.00")
    for option_id in option_ids:
        group, option = lookup[option_id]
        snapshot.append({
            "id": option.pk, "group": group.name, "name": option.name,
            "group_en": group.name_en, "name_en": option.name_en,
            "price_delta": f"{option.price_delta:.2f}",
        })
        extra += option.price_delta
    return snapshot, extra


def _priced_lines(products: dict[int, Product], merged: dict) -> tuple[list[dict], Decimal]:
    lines, subtotal = [], Decimal("0.00")
    for (product_id, option_ids), quantity in merged.items():
        product = products[product_id]
        snapshot, extra = _option_snapshot(product, list(option_ids))
        unit_price = quantize_money(product.price + extra)
        lines.append({
            "product": product, "options": snapshot,
            "unit_price": unit_price, "quantity": quantity,
        })
        subtotal += unit_price * quantity
    return lines, quantize_money(subtotal)


def _product_queryset():
    return Product.objects.select_related("category").prefetch_related("option_groups__options")


class OrderCreateSerializer(serializers.Serializer):
    customer_name = serializers.CharField(
        max_length=80, min_length=2, validators=[ARABIC_NAME],
        error_messages={"required": lt("اسم العميل مطلوب.", "Your name is required.")},
    )
    # Required except for orders placed from a table (checked in validate()).
    phone = serializers.CharField(
        max_length=20, required=False, allow_blank=True, default="",
    )
    # The secret from a table's QR code; makes this a dine-in order at that table.
    table_token = serializers.CharField(required=False, allow_blank=True, max_length=32, write_only=True)
    email = serializers.EmailField(
        required=False, allow_blank=True, max_length=120,
        error_messages={"invalid": lt("أدخل بريدًا إلكترونيًا صحيحًا.", "Enter a valid email address.")},
    )
    address = serializers.CharField(
        required=False, allow_blank=True, max_length=250, min_length=8,
        error_messages={"min_length": lt("اكتب عنوان توصيل واضحًا من 8 أحرف على الأقل.", "Write a clear delivery address of at least 8 characters.")},
    )
    area = serializers.CharField(
        required=False, allow_blank=True, max_length=100, min_length=2,
        error_messages={"min_length": lt("اسم المنطقة قصير جدًا.", "The area name is too short.")},
    )
    notes = serializers.CharField(
        required=False, allow_blank=True, max_length=500,
        error_messages={"max_length": lt("الملاحظات يجب ألا تتجاوز 500 حرف.", "Notes can't be longer than 500 characters.")},
    )
    branch = serializers.PrimaryKeyRelatedField(
        queryset=Branch.objects.all(), required=False, allow_null=True,
        error_messages={
            "does_not_exist": lt("الفرع المختار غير موجود.", "The chosen branch doesn't exist."),
            "incorrect_type": lt("اختر فرعًا صحيحًا.", "Choose a valid branch."),
        },
    )
    delivery_zone = serializers.PrimaryKeyRelatedField(
        queryset=DeliveryZone.objects.all(), required=False, allow_null=True,
        error_messages={
            "does_not_exist": lt("منطقة التوصيل المختارة غير موجودة.", "The chosen delivery area doesn't exist."),
            "incorrect_type": lt("اختر منطقة توصيل صحيحة.", "Choose a valid delivery area."),
        },
    )
    fulfillment_type = serializers.ChoiceField(
        choices=Order.FULFILLMENT_CHOICES, default="delivery",
        error_messages={"invalid_choice": lt("اختر التوصيل أو الاستلام من الفرع أو الطلب من الترابيزة.", "Choose delivery, pickup from a branch, or ordering from your table.")},
    )
    payment_method = serializers.ChoiceField(
        choices=Order.PAYMENT_CHOICES, default="cash",
        error_messages={"invalid_choice": lt("اختر الدفع نقدًا أو بالبطاقة عند الاستلام أو الدفع أونلاين.", "Choose cash, card on delivery, or online payment.")},
    )
    items = serializers.ListField(
        child=OrderItemInputSerializer(), min_length=1, max_length=50,
        error_messages={
            "required": lt("أضف صنفًا واحدًا على الأقل إلى الطلب.", "Add at least one dish to your order."),
            "not_a_list": lt("يجب إرسال الأصناف كقائمة.", "Items must be sent as a list."),
            "empty": lt("أضف صنفًا واحدًا على الأقل إلى الطلب.", "Add at least one dish to your order."),
            "max_length": lt("يمكن طلب 50 صنفًا مختلفًا كحد أقصى.", "You can order up to 50 different dishes."),
        },
    )
    coupon_code = serializers.CharField(required=False, allow_blank=True, max_length=32)
    # Monetary fields are read-only so client-supplied totals can never affect prices.
    subtotal = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)
    discount = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    delivery_fee = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    total = serializers.DecimalField(max_digits=12, decimal_places=2, read_only=True)

    def validate_customer_name(self, value: str) -> str:
        value = value.strip()
        if any(character.isdigit() for character in value):
            raise serializers.ValidationError(t("اسم العميل يجب ألا يحتوي على أرقام.", "Your name can't contain numbers."))
        return value

    def validate_phone(self, value: str) -> str:
        value = normalize_phone(value)
        if value:
            try:
                validate_phone(value)
            except DjangoValidationError as error:
                raise serializers.ValidationError(error.messages)
        return value

    def validate_address(self, value: str) -> str:
        return value.strip()

    def validate_area(self, value: str) -> str:
        return value.strip()

    def validate_branch(self, value: Branch | None) -> Branch | None:
        if value is not None and not value.is_active:
            raise serializers.ValidationError(t("هذا الفرع غير متاح حاليًا.", "This branch isn't available right now."))
        return value

    def validate_delivery_zone(self, value: DeliveryZone | None) -> DeliveryZone | None:
        if value is not None and not value.is_active:
            raise serializers.ValidationError(t("التوصيل لهذه المنطقة متوقف حاليًا.", "Delivery to this area is paused right now."))
        return value

    def validate(self, attrs: dict) -> dict:
        token = attrs.pop("table_token", "").strip()
        if token:
            attrs["fulfillment_type"] = "dine_in"
        fulfillment_type = attrs.get("fulfillment_type", "delivery")
        zone = attrs.get("delivery_zone")
        if fulfillment_type != "dine_in" and not attrs.get("phone"):
            raise serializers.ValidationError({"phone": t("رقم الهاتف مطلوب.", "A phone number is required.")})
        if attrs.get("payment_method") == "paymob" and not attrs.get("phone"):
            raise serializers.ValidationError({"phone": t("اكتب رقم موبايلك عشان الدفع أونلاين.", "Enter your mobile number to pay online.")})
        if fulfillment_type == "dine_in":
            table = (
                DiningTable.objects.select_related("branch")
                .filter(token=token, is_active=True, branch__is_active=True).first()
                if token else None
            )
            if table is None:
                raise serializers.ValidationError({
                    "table_token": t("كود الترابيزة ده مش شغال. امسح الكود اللي على الترابيزة تاني أو اسأل الجرسون.", "This table code isn't working. Scan the code on your table again or ask the waiter.")
                })
            attrs["table"] = table
            attrs["branch"] = table.branch
            attrs["address"] = ""
            attrs["area"] = ""
            attrs["delivery_zone"] = None
        elif fulfillment_type == "delivery":
            zones_enabled = DeliveryZone.objects.filter(is_active=True).exists()
            if zones_enabled and zone is None:
                raise serializers.ValidationError({"delivery_zone": t("اختر منطقة التوصيل.", "Choose your delivery area.")})
            if zone is not None and not attrs.get("area"):
                attrs["area"] = zone.name
            if not attrs.get("address"):
                raise serializers.ValidationError({"address": t("عنوان التوصيل مطلوب.", "A delivery address is required.")})
            if not attrs.get("area"):
                raise serializers.ValidationError({"area": t("المنطقة مطلوبة لخدمة التوصيل.", "The area is required for delivery.")})
            attrs["branch"] = attrs.get("branch")
        elif not attrs.get("branch"):
            raise serializers.ValidationError({"branch": t("اختر فرعًا لاستلام الطلب.", "Choose a branch to pick up your order.")})
        else:
            attrs["address"] = ""
            attrs["area"] = ""
            attrs["delivery_zone"] = None

        products = _product_queryset().filter(
            pk__in=[item["product_id"] for item in attrs["items"]]
        )
        active_products = {
            product.pk: product
            for product in products
            if product.is_available and product.is_active and product.category.is_active
        }
        errors = {}
        for index, item in enumerate(attrs["items"]):
            product = active_products.get(item["product_id"])
            if product is None:
                errors[str(index)] = {"product_id": t("هذا الصنف غير موجود أو غير متاح حاليًا.", "This dish doesn't exist or isn't available right now.")}
                continue
            option_error = _options_error(product, item["option_ids"])
            if option_error:
                errors[str(index)] = {"option_ids": option_error}
        if errors:
            raise serializers.ValidationError({"items": errors})

        # Identical product + options lines are merged; the 100 cap applies per product.
        merged: OrderedDict[tuple, int] = OrderedDict()
        per_product: dict[int, int] = {}
        for item in attrs["items"]:
            key = (item["product_id"], tuple(item["option_ids"]))
            merged[key] = merged.get(key, 0) + item["quantity"]
            per_product[item["product_id"]] = per_product.get(item["product_id"], 0) + item["quantity"]
        for index, item in enumerate(attrs["items"]):
            if per_product[item["product_id"]] > 100:
                errors[str(index)] = {
                    "quantity": t("الحد الأقصى للكمية الإجمالية للصنف الواحد هو 100.", "The maximum total quantity for one dish is 100.")
                }
        if errors:
            raise serializers.ValidationError({"items": errors})

        attrs["_merged_items"] = merged
        _, subtotal = _priced_lines(active_products, merged)
        restaurant_settings = RestaurantSettings.get_solo()
        minimum = self._minimum_order(restaurant_settings, attrs)
        if subtotal < minimum:
            raise serializers.ValidationError({
                "items": (
                    t(
                        f"الحد الأدنى للطلب {minimum:.2f} {restaurant_settings.currency}، "
                        f"وقيمة أصنافك {subtotal:.2f} {restaurant_settings.currency}.",
                        f"The minimum order is {minimum:.2f} {restaurant_settings.currency}, "
                        f"and your items come to {subtotal:.2f} {restaurant_settings.currency}.",
                    )
                )
            })
        attrs["_restaurant_settings"] = restaurant_settings
        attrs["coupon_code"] = normalize_code(attrs.get("coupon_code", ""))
        if attrs["coupon_code"]:
            coupon = find_coupon(attrs["coupon_code"])
            error = coupon_error(coupon, subtotal, restaurant_settings.currency, attrs["phone"])
            if not error and coupon.max_uses_per_phone is not None and not attrs["phone"]:
                error = t("اكتب رقم موبايلك عشان تستخدم الكوبون ده.", "Enter your mobile number to use this coupon.")
            if error:
                raise serializers.ValidationError({"coupon_code": error})
        return attrs

    @staticmethod
    def _minimum_order(restaurant_settings: RestaurantSettings, attrs: dict) -> Decimal:
        zone = attrs.get("delivery_zone")
        if attrs.get("fulfillment_type") == "dine_in":
            return Decimal("0.00")  # the minimum exists to make delivery worth the trip
        if attrs.get("fulfillment_type", "delivery") == "delivery" and zone and zone.minimum_order:
            return zone.minimum_order
        return restaurant_settings.minimum_order

    @transaction.atomic
    def create(self, validated_data: dict) -> Order:
        merged = validated_data["_merged_items"]
        product_ids = sorted({product_id for product_id, _ in merged})
        # Re-read and lock products so availability and prices are stable while ordering.
        products = {
            product.pk: product
            for product in _product_queryset().select_for_update(of=("self",))
            .filter(pk__in=product_ids)
            .order_by("pk")
            if product.is_available and product.is_active and product.category.is_active
        }
        if set(products) != set(product_ids) or any(
            _options_error(products[product_id], list(option_ids))
            for product_id, option_ids in merged
        ):
            raise serializers.ValidationError({
                "items": t("أحد الأصناف أو الاختيارات لم يعد متاحًا. يرجى تحديث الطلب والمحاولة مجددًا.", "One of the dishes or options is no longer available. Please update your order and try again.")
            })

        restaurant_settings = RestaurantSettings.objects.select_for_update().get(pk=1)
        lines, subtotal = _priced_lines(products, merged)
        minimum = self._minimum_order(restaurant_settings, validated_data)
        if subtotal < minimum:
            raise serializers.ValidationError({
                "items": t(f"الحد الأدنى للطلب {minimum:.2f} {restaurant_settings.currency}.", f"The minimum order is {minimum:.2f} {restaurant_settings.currency}.")
            })

        branch = validated_data.get("branch")
        if branch is not None:
            branch = Branch.objects.select_for_update().get(pk=branch.pk)
            if not branch.is_active:
                raise serializers.ValidationError({"branch": t("هذا الفرع غير متاح حاليًا.", "This branch isn't available right now.")})

        zone = validated_data.get("delivery_zone")
        is_delivery = validated_data["fulfillment_type"] == "delivery"
        if is_delivery:
            delivery_fee = zone.fee if zone else restaurant_settings.delivery_fee
        else:
            delivery_fee = Decimal("0.00")
        coupon = None
        discount = Decimal("0.00")
        if validated_data.get("coupon_code"):
            # Locking the coupon serialises concurrent orders, so usage limits hold.
            coupon = Coupon.objects.select_for_update().filter(
                code=validated_data["coupon_code"]
            ).first()
            error = coupon_error(
                coupon, subtotal, restaurant_settings.currency, validated_data["phone"]
            )
            if error:
                raise serializers.ValidationError({"coupon_code": error})
            discount = compute_discount(coupon, subtotal)
        total = quantize_money(subtotal - discount + delivery_fee)
        eta_minutes = max((product.preparation_minutes for product in products.values()), default=15)
        if is_delivery:
            eta_minutes += settings.ORDER_DELIVERY_MINUTES + (zone.extra_minutes if zone else 0)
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
            table=validated_data.get("table"),
            table_label=validated_data["table"].label if validated_data.get("table") else "",
            delivery_zone=zone if is_delivery else None,
            fulfillment_type=validated_data["fulfillment_type"],
            payment_method=validated_data["payment_method"],
            payment_status=(
                "pending" if validated_data["payment_method"] == "paymob" else "not_required"
            ),
            subtotal=subtotal,
            delivery_fee=delivery_fee,
            coupon=coupon,
            coupon_code=coupon.code if coupon else "",
            discount=discount,
            total=total,
        )
        OrderItem.objects.bulk_create([
            OrderItem(
                order=order,
                product=line["product"],
                product_name=line["product"].name,
                product_name_en=line["product"].name_en,
                unit_price=line["unit_price"],
                quantity=line["quantity"],
                options=line["options"],
                line_total=quantize_money(line["unit_price"] * line["quantity"]),
            )
            for line in lines
        ])
        OrderStatusEvent.objects.create(order=order, status=order.status, created_at=order.created_at)
        return order


class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = [
            "id", "product", "product_name", "product_name_en", "options", "unit_price",
            "quantity", "line_total",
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
    branch_name_en = serializers.CharField(source="branch.name_en", read_only=True, default=None)
    delivery_zone_name = serializers.CharField(source="delivery_zone.name", read_only=True, default=None)
    delivery_zone_name_en = serializers.CharField(source="delivery_zone.name_en", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    fulfillment_display = serializers.CharField(source="get_fulfillment_type_display", read_only=True)
    payment_display = serializers.CharField(source="get_payment_method_display", read_only=True)
    currency = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "order_number", "code", "customer_name", "phone", "email", "address", "area",
            "notes", "branch", "branch_name", "branch_name_en", "delivery_zone",
            "delivery_zone_name", "delivery_zone_name_en",
            "fulfillment_type", "fulfillment_display",
            "payment_method", "payment_display", "payment_status", "subtotal",
            "delivery_fee", "coupon_code", "discount", "total", "currency", "status",
            "status_display", "eta_minutes", "created_at", "updated_at", "items", "timeline",
            "kitchen_ready_at", "table_label",
        ]

    def get_currency(self, obj: Order) -> str:
        return _context_currency(self)


class OrderTrackingSerializer(serializers.ModelSerializer):
    """Deliberately excludes name, contacts, address, area, and private notes."""

    items = OrderItemSerializer(many=True, read_only=True)
    timeline = OrderStatusEventSerializer(source="status_events", many=True, read_only=True)
    branch_name = serializers.CharField(source="branch.name", read_only=True, default=None)
    branch_name_en = serializers.CharField(source="branch.name_en", read_only=True, default=None)
    status_display = serializers.CharField(source="get_status_display", read_only=True)
    currency = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            "order_number", "code", "branch_name", "branch_name_en", "fulfillment_type", "payment_method",
            "payment_status", "subtotal", "delivery_fee", "discount", "total", "currency", "status",
            "status_display", "eta_minutes", "created_at", "updated_at", "items", "timeline",
            "kitchen_ready_at", "table_label",
        ]

    def get_currency(self, obj: Order) -> str:
        return _context_currency(self)


class CouponCheckSerializer(serializers.Serializer):
    """Customer types a code in the cart: is it valid for this subtotal, and how much off?"""

    code = serializers.CharField(max_length=32)
    subtotal = serializers.DecimalField(
        max_digits=12, decimal_places=2, min_value=Decimal("0.00")
    )
    phone = serializers.CharField(required=False, allow_blank=True, max_length=20)

    def validate(self, attrs: dict) -> dict:
        restaurant_settings = RestaurantSettings.get_solo()
        coupon = find_coupon(attrs["code"])
        phone = normalize_phone(attrs.get("phone", "")) if attrs.get("phone") else ""
        error = coupon_error(coupon, attrs["subtotal"], restaurant_settings.currency, phone)
        if error:
            raise serializers.ValidationError({"code": error})
        attrs["coupon"] = coupon
        return attrs

    def to_representation(self, instance: dict) -> dict:
        coupon: Coupon = instance["coupon"]
        return {
            "code": coupon.code,
            "description": coupon.description,
            "description_en": coupon.description_en,
            "kind": coupon.kind,
            "value": f"{coupon.value:.2f}",
            "max_discount": f"{coupon.max_discount:.2f}" if coupon.max_discount is not None else None,
            "min_subtotal": f"{coupon.min_subtotal:.2f}",
            "discount": f"{compute_discount(coupon, instance['subtotal']):.2f}",
        }
