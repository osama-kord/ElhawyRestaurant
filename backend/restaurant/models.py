from __future__ import annotations

import secrets
import uuid
from datetime import time
from decimal import Decimal

from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import (
    FileExtensionValidator,
    MaxValueValidator,
    MinValueValidator,
)
from django.db import models
from django.db.models import ProtectedError
from django.utils import timezone

from .validators import (
    ARABIC_NAME,
    SafeURLValidator,
    normalize_phone,
    quantize_money,
    validate_coordinate,
    validate_non_blank,
    validate_opening_hours,
    validate_phone,
    validate_tags,
    validate_weekdays,
)


class OrderedModel(models.Model):
    name = models.CharField(max_length=120, validators=[ARABIC_NAME, validate_non_blank])
    # English copy shown when the customer switches the site to English; blank = show Arabic.
    name_en = models.CharField(max_length=120, blank=True)
    slug = models.SlugField(max_length=140, unique=True)
    order = models.PositiveIntegerField(default=0, db_index=True)
    is_active = models.BooleanField(default=True)

    class Meta:
        abstract = True
        ordering = ["order", "name"]


class RestaurantSettings(models.Model):
    """A single editable settings row, always identified by primary key 1."""

    id = models.PositiveSmallIntegerField(primary_key=True, default=1, editable=False)
    name = models.CharField(
        max_length=120, default="مطعم الحاوي", validators=[ARABIC_NAME]
    )
    name_en = models.CharField(max_length=120, blank=True)
    tagline = models.CharField(max_length=200, blank=True)
    tagline_en = models.CharField(max_length=200, blank=True)
    phone = models.CharField(max_length=20, default="01000000000", validators=[validate_phone])
    whatsapp = models.CharField(max_length=20, default="01000000000", validators=[validate_phone])
    address = models.CharField(max_length=250, blank=True)
    address_en = models.CharField(max_length=250, blank=True)
    opening_hours = models.JSONField(
        default=dict, blank=True, validators=[validate_opening_hours]
    )
    delivery_fee = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("35.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    minimum_order = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("150.00"),
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    currency = models.CharField(max_length=3, default="EGP")
    # Structured hours drive the live "open now" badge and order acceptance.
    # A closing time at or before the opening time means the shift ends after midnight.
    opens_at = models.TimeField(default=time(12, 0))
    closes_at = models.TimeField(default=time(2, 0))
    closed_days = models.JSONField(
        default=list, blank=True, validators=[validate_weekdays],
        help_text="أيام الإغلاق: 0=الاثنين … 6=الأحد.",
    )
    is_accepting_orders = models.BooleanField(
        default=True, help_text="أوقف استقبال الطلبات مؤقتًا (زحمة أو عطل) بدون تعديل المواعيد."
    )
    pause_message = models.CharField(max_length=160, blank=True)
    pause_message_en = models.CharField(max_length=160, blank=True)

    class Meta:
        verbose_name = "إعدادات المطعم"
        verbose_name_plural = "إعدادات المطعم"

    def __str__(self) -> str:
        return self.name

    @classmethod
    def get_solo(cls) -> "RestaurantSettings":
        settings, _ = cls.objects.get_or_create(pk=1)
        return settings

    def save(self, *args, **kwargs):
        self.pk = 1
        if self._state.adding and RestaurantSettings.objects.filter(pk=1).exists():
            kwargs["force_update"] = True
        self.phone = normalize_phone(self.phone)
        self.whatsapp = normalize_phone(self.whatsapp)
        self.delivery_fee = quantize_money(self.delivery_fee)
        self.minimum_order = quantize_money(self.minimum_order)
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ProtectedError(
            "لا يمكن حذف إعدادات المطعم؛ يمكن تعديلها فقط.", [self]
        )


class Category(OrderedModel):
    description = models.TextField(max_length=600, blank=True)
    description_en = models.TextField(max_length=600, blank=True)
    image = models.ImageField(
        upload_to="categories/", blank=True, null=True,
        validators=[FileExtensionValidator(["jpg", "jpeg", "png", "webp"])],
    )
    icon = models.CharField(max_length=40, blank=True)

    class Meta(OrderedModel.Meta):
        verbose_name = "قسم"
        verbose_name_plural = "الأقسام"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(order__gte=0), name="category_order_nonnegative"
            )
        ]
        indexes = [
            models.Index(fields=["is_active", "order"], name="category_active_order_idx")
        ]

    def __str__(self) -> str:
        return self.name


class Product(OrderedModel):
    category = models.ForeignKey(
        Category, on_delete=models.PROTECT, related_name="products"
    )
    description = models.CharField(max_length=300, blank=True)
    description_en = models.CharField(max_length=300, blank=True)
    long_description = models.TextField(max_length=3000, blank=True)
    long_description_en = models.TextField(max_length=3000, blank=True)
    price = models.DecimalField(
        max_digits=10, decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    old_price = models.DecimalField(
        max_digits=10, decimal_places=2, blank=True, null=True,
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    image = models.ImageField(
        upload_to="products/", blank=True, null=True,
        validators=[FileExtensionValidator(["jpg", "jpeg", "png", "webp"])],
    )
    is_featured = models.BooleanField(default=False)
    is_popular = models.BooleanField(default=False)
    is_available = models.BooleanField(default=True)
    preparation_minutes = models.PositiveSmallIntegerField(
        default=15, validators=[MaxValueValidator(180)]
    )
    calories = models.PositiveSmallIntegerField(
        blank=True, null=True, validators=[MaxValueValidator(5000)]
    )
    tags = models.JSONField(default=list, blank=True, validators=[validate_tags])
    tags_en = models.JSONField(default=list, blank=True, validators=[validate_tags])

    class Meta(OrderedModel.Meta):
        verbose_name = "صنف"
        verbose_name_plural = "الأصناف"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(price__gt=0), name="product_price_positive"
            ),
            models.CheckConstraint(
                condition=models.Q(old_price__isnull=True) | models.Q(old_price__gte=models.F("price")),
                name="product_old_price_not_below_price",
            ),
            models.CheckConstraint(
                condition=models.Q(order__gte=0), name="product_order_nonnegative"
            ),
        ]
        indexes = [
            models.Index(
                fields=["category", "is_active", "is_available", "order"],
                name="product_menu_order_idx",
            ),
            models.Index(
                fields=["is_active", "is_featured", "order"], name="product_featured_idx"
            ),
            models.Index(
                fields=["is_active", "is_popular", "order"], name="product_popular_idx"
            ),
        ]

    def __str__(self) -> str:
        return self.name

    def clean(self) -> None:
        super().clean()
        if self.old_price is not None and self.old_price < self.price:
            raise ValidationError({"old_price": "السعر القديم يجب ألا يقل عن السعر الحالي."})

    def save(self, *args, **kwargs):
        self.price = quantize_money(self.price)
        if self.old_price is not None:
            self.old_price = quantize_money(self.old_price)
        super().save(*args, **kwargs)


class Branch(OrderedModel):
    address = models.CharField(max_length=250, validators=[validate_non_blank])
    address_en = models.CharField(max_length=250, blank=True)
    phone = models.CharField(max_length=20, validators=[validate_phone])
    map_url = models.URLField(
        max_length=500, blank=True, validators=[SafeURLValidator()]
    )
    latitude = models.DecimalField(
        max_digits=9, decimal_places=6, blank=True, null=True,
        validators=[MinValueValidator(Decimal("-90")), MaxValueValidator(Decimal("90"))],
    )
    longitude = models.DecimalField(
        max_digits=9, decimal_places=6, blank=True, null=True,
        validators=[MinValueValidator(Decimal("-180")), MaxValueValidator(Decimal("180"))],
    )
    opening_hours = models.JSONField(
        default=dict, blank=True, validators=[validate_opening_hours]
    )
    image = models.ImageField(
        upload_to="branches/", blank=True, null=True,
        validators=[FileExtensionValidator(["jpg", "jpeg", "png", "webp"])],
    )

    class Meta(OrderedModel.Meta):
        verbose_name = "فرع"
        verbose_name_plural = "الفروع"
        constraints = [
            models.CheckConstraint(
                condition=models.Q(order__gte=0), name="branch_order_nonnegative"
            )
        ]
        indexes = [
            models.Index(fields=["is_active", "order"], name="branch_active_order_idx")
        ]

    def __str__(self) -> str:
        return self.name

    def clean(self) -> None:
        super().clean()
        validate_coordinate(self.latitude, -90, 90, "خط العرض")
        validate_coordinate(self.longitude, -180, 180, "خط الطول")

    def save(self, *args, **kwargs):
        self.phone = normalize_phone(self.phone)
        super().save(*args, **kwargs)


class ProductOptionGroup(models.Model):
    """A choice the customer makes for a dish, e.g. size (pick 1) or extras (pick up to 3)."""

    product = models.ForeignKey(Product, on_delete=models.CASCADE, related_name="option_groups")
    name = models.CharField(max_length=80, validators=[validate_non_blank])
    name_en = models.CharField(max_length=80, blank=True)
    min_select = models.PositiveSmallIntegerField(
        default=0, validators=[MaxValueValidator(10)], help_text="0 = اختياري، 1 = إجباري."
    )
    max_select = models.PositiveSmallIntegerField(
        default=1, validators=[MinValueValidator(1), MaxValueValidator(10)]
    )
    order = models.PositiveIntegerField(default=0)

    class Meta:
        verbose_name = "مجموعة اختيارات"
        verbose_name_plural = "مجموعات الاختيارات"
        ordering = ["order", "id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(max_select__gte=models.F("min_select")) & models.Q(max_select__gte=1),
                name="option_group_select_range_valid",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.product.name} — {self.name}"

    def clean(self) -> None:
        super().clean()
        if self.max_select < self.min_select:
            raise ValidationError({"max_select": "الحد الأقصى يجب ألا يقل عن الحد الأدنى."})


class ProductOption(models.Model):
    group = models.ForeignKey(ProductOptionGroup, on_delete=models.CASCADE, related_name="options")
    name = models.CharField(max_length=80, validators=[validate_non_blank])
    name_en = models.CharField(max_length=80, blank=True)
    price_delta = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
        help_text="المبلغ المضاف على سعر الصنف.",
    )
    is_available = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        verbose_name = "اختيار"
        verbose_name_plural = "الاختيارات"
        ordering = ["order", "id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(price_delta__gte=0), name="product_option_price_nonnegative"
            ),
        ]

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        self.price_delta = quantize_money(self.price_delta)
        super().save(*args, **kwargs)


class DeliveryZone(models.Model):
    """Areas the restaurant delivers to, each with its own fee and travel time."""

    name = models.CharField(max_length=100, validators=[validate_non_blank])
    name_en = models.CharField(max_length=100, blank=True)
    fee = models.DecimalField(
        max_digits=10, decimal_places=2, validators=[MinValueValidator(Decimal("0.00"))]
    )
    minimum_order = models.DecimalField(
        max_digits=10, decimal_places=2, blank=True, null=True,
        validators=[MinValueValidator(Decimal("0.01"))],
        help_text="اتركه فارغًا لاستخدام الحد الأدنى العام.",
    )
    extra_minutes = models.PositiveSmallIntegerField(
        default=0, validators=[MaxValueValidator(180)],
        help_text="دقائق إضافية فوق وقت التوصيل العام لهذه المنطقة.",
    )
    is_active = models.BooleanField(default=True)
    order = models.PositiveIntegerField(default=0)

    class Meta:
        verbose_name = "منطقة توصيل"
        verbose_name_plural = "مناطق التوصيل"
        ordering = ["order", "name"]
        constraints = [
            models.UniqueConstraint(fields=["name"], name="delivery_zone_name_unique"),
            models.CheckConstraint(condition=models.Q(fee__gte=0), name="delivery_zone_fee_nonnegative"),
        ]

    def __str__(self) -> str:
        return self.name

    def save(self, *args, **kwargs):
        self.fee = quantize_money(self.fee)
        if self.minimum_order is not None:
            self.minimum_order = quantize_money(self.minimum_order)
        super().save(*args, **kwargs)


class Coupon(models.Model):
    """Promo code: a percentage or fixed amount off the items (never off delivery)."""

    KIND_CHOICES = (("percent", "نسبة مئوية"), ("fixed", "مبلغ ثابت"))

    code = models.CharField(
        max_length=32, unique=True, validators=[validate_non_blank],
        help_text="حروف إنجليزي وأرقام، مثال HAWY10. بيتحفظ كابيتال.",
    )
    description = models.CharField(max_length=120, blank=True)
    description_en = models.CharField(max_length=120, blank=True)
    kind = models.CharField(max_length=8, choices=KIND_CHOICES, default="percent")
    value = models.DecimalField(
        max_digits=10, decimal_places=2, validators=[MinValueValidator(Decimal("0.01"))],
        help_text="النسبة (1-100) أو المبلغ بالجنيه.",
    )
    max_discount = models.DecimalField(
        max_digits=10, decimal_places=2, blank=True, null=True,
        validators=[MinValueValidator(Decimal("0.01"))],
        help_text="أقصى خصم للكوبونات بالنسبة. فاضي = من غير حد.",
    )
    min_subtotal = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    starts_at = models.DateTimeField(blank=True, null=True)
    ends_at = models.DateTimeField(blank=True, null=True)
    max_uses = models.PositiveIntegerField(
        blank=True, null=True, help_text="عدد مرات الاستخدام الكلي. فاضي = مفتوح."
    )
    max_uses_per_phone = models.PositiveIntegerField(
        blank=True, null=True, default=1, help_text="لكل رقم موبايل. فاضي = مفتوح."
    )
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "كوبون خصم"
        verbose_name_plural = "كوبونات الخصم"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(kind__in=["percent", "fixed"]), name="coupon_valid_kind"
            ),
            models.CheckConstraint(
                condition=~models.Q(kind="percent") | models.Q(value__lte=100),
                name="coupon_percent_max_100",
            ),
            models.CheckConstraint(
                condition=models.Q(ends_at__isnull=True) | models.Q(starts_at__isnull=True)
                | models.Q(ends_at__gt=models.F("starts_at")),
                name="coupon_valid_window",
            ),
        ]

    def __str__(self) -> str:
        return self.code

    def clean(self) -> None:
        super().clean()
        if self.kind == "percent" and self.value is not None and self.value > 100:
            raise ValidationError({"value": "النسبة لازم تكون من 1 لـ 100."})
        if self.starts_at and self.ends_at and self.ends_at <= self.starts_at:
            raise ValidationError({"ends_at": "تاريخ النهاية لازم يكون بعد البداية."})

    def save(self, *args, **kwargs):
        self.code = self.code.strip().upper()
        super().save(*args, **kwargs)


def new_table_token() -> str:
    return secrets.token_urlsafe(9)


class DiningTable(models.Model):
    """A table in a branch. Its QR code opens the menu and orders straight to it."""

    branch = models.ForeignKey(Branch, on_delete=models.CASCADE, related_name="tables")
    label = models.CharField(max_length=30, validators=[validate_non_blank])
    # The secret in the QR link; rotating it retires printed codes that walked off.
    token = models.CharField(max_length=32, unique=True, default=new_table_token, editable=False)
    is_active = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "ترابيزة"
        verbose_name_plural = "الترابيزات"
        ordering = ["branch__order", "branch_id", "id"]
        constraints = [
            models.UniqueConstraint(fields=["branch", "label"], name="table_unique_label_per_branch"),
        ]

    def __str__(self) -> str:
        return f"ترابيزة {self.label} - {self.branch.name}"

    def save(self, *args, **kwargs):
        self.label = self.label.strip()
        super().save(*args, **kwargs)


class TableCall(models.Model):
    """A customer at a table pressing "call the waiter" or "bring the bill"."""

    KIND_CHOICES = (("waiter", "نداء الجرسون"), ("bill", "طلب الحساب"))
    PAYMENT_CHOICES = (("", "—"), ("cash", "كاش"), ("card", "كارت"))
    STATUS_CHOICES = (
        ("open", "مستني"),
        ("seen", "حد جاي"),
        ("done", "خلص"),
        ("cancelled", "اتلغى"),
    )
    ACTIVE = ("open", "seen")

    table = models.ForeignKey(DiningTable, on_delete=models.CASCADE, related_name="calls")
    kind = models.CharField(max_length=10, choices=KIND_CHOICES)
    payment = models.CharField(max_length=10, choices=PAYMENT_CHOICES, blank=True, default="")
    status = models.CharField(max_length=10, choices=STATUS_CHOICES, default="open", db_index=True)
    # What the table has ordered since its last bill, worked out when the bill was asked for.
    bill_total = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    bill_orders = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    seen_at = models.DateTimeField(null=True, blank=True)
    done_at = models.DateTimeField(null=True, blank=True)
    handled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name="+",
    )

    class Meta:
        verbose_name = "نداء ترابيزة"
        verbose_name_plural = "نداءات الترابيزات"
        ordering = ["created_at", "id"]

    def __str__(self) -> str:
        return f"{self.get_kind_display()} - ترابيزة {self.table.label}"


class Order(models.Model):
    FULFILLMENT_CHOICES = (
        ("delivery", "توصيل"),
        ("pickup", "استلام من الفرع"),
        ("dine_in", "في المطعم"),
    )
    PAYMENT_CHOICES = (
        ("cash", "نقدًا"),
        ("card_on_delivery", "بطاقة عند الاستلام"),
        ("paymob", "دفع أونلاين عبر Paymob"),
    )
    PAYMENT_STATUS_CHOICES = (
        ("not_required", "غير مطلوب"),
        ("pending", "بانتظار الدفع"),
        ("paid", "مدفوع"),
        ("failed", "فشل الدفع"),
        ("refunded", "مسترد"),
    )
    STATUS_CHOICES = (
        ("pending", "قيد الانتظار"),
        ("confirmed", "تم التأكيد"),
        ("preparing", "جارٍ التحضير"),
        ("on_the_way", "في الطريق"),
        ("completed", "مكتمل"),
        ("cancelled", "ملغي"),
    )

    order_number = models.UUIDField(
        default=uuid.uuid4, unique=True, editable=False
    )
    # Short reference customers can read out on the phone; the UUID stays the secret link.
    code = models.CharField(max_length=8, unique=True, editable=False)
    # Client-generated key that makes retrying POST /orders/ safe on flaky mobile networks.
    idempotency_key = models.CharField(
        max_length=64, unique=True, blank=True, null=True, editable=False
    )
    customer_name = models.CharField(
        max_length=80, validators=[ARABIC_NAME, validate_non_blank]
    )
    # Optional only for orders placed from a table.
    phone = models.CharField(max_length=20, blank=True, validators=[validate_phone])
    email = models.EmailField(blank=True)
    address = models.CharField(max_length=250, blank=True)
    area = models.CharField(max_length=100, blank=True)
    notes = models.CharField(max_length=500, blank=True)
    branch = models.ForeignKey(
        Branch, on_delete=models.SET_NULL, blank=True, null=True,
        related_name="orders",
    )
    delivery_zone = models.ForeignKey(
        DeliveryZone, on_delete=models.SET_NULL, blank=True, null=True,
        related_name="orders",
    )
    table = models.ForeignKey(
        DiningTable, on_delete=models.SET_NULL, blank=True, null=True, related_name="orders"
    )
    # Kept so old orders still say which table after the table is renamed or deleted.
    table_label = models.CharField(max_length=30, blank=True)
    coupon = models.ForeignKey(
        Coupon, on_delete=models.SET_NULL, blank=True, null=True, related_name="orders"
    )
    coupon_code = models.CharField(max_length=32, blank=True)
    fulfillment_type = models.CharField(
        max_length=12, choices=FULFILLMENT_CHOICES, default="delivery"
    )
    payment_method = models.CharField(
        max_length=20, choices=PAYMENT_CHOICES, default="cash"
    )
    payment_status = models.CharField(
        max_length=16, choices=PAYMENT_STATUS_CHOICES,
        default="not_required", db_index=True,
    )
    subtotal = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    delivery_fee = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    discount = models.DecimalField(
        max_digits=10, decimal_places=2, default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    total = models.DecimalField(
        max_digits=12, decimal_places=2, default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    status = models.CharField(
        max_length=16, choices=STATUS_CHOICES, default="pending", db_index=True
    )
    eta_minutes = models.PositiveSmallIntegerField(
        default=0, help_text="الوقت المتوقع للتجهيز (وللتوصيل إن وجد) بالدقائق."
    )
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)
    # Set when the kitchen taps "ready"; the order leaves the kitchen screen.
    kitchen_ready_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        verbose_name = "طلب"
        verbose_name_plural = "الطلبات"
        ordering = ["-created_at"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(subtotal__gte=0), name="order_subtotal_nonnegative"
            ),
            models.CheckConstraint(
                condition=models.Q(delivery_fee__gte=0), name="order_delivery_nonnegative"
            ),
            models.CheckConstraint(
                condition=models.Q(total__gte=0), name="order_total_nonnegative"
            ),
            models.CheckConstraint(
                condition=models.Q(discount__gte=0) & models.Q(discount__lte=models.F("subtotal")),
                name="order_discount_within_subtotal",
            ),
            models.CheckConstraint(
                condition=models.Q(fulfillment_type__in=["delivery", "pickup", "dine_in"]),
                name="order_valid_fulfillment",
            ),
            models.CheckConstraint(
                condition=models.Q(payment_method__in=["cash", "card_on_delivery", "paymob"]),
                name="order_valid_payment",
            ),
            models.CheckConstraint(
                condition=models.Q(payment_status__in=[
                    "not_required", "pending", "paid", "failed", "refunded"
                ]),
                name="order_valid_payment_status",
            ),
            models.CheckConstraint(
                condition=models.Q(status__in=[
                    "pending", "confirmed", "preparing", "on_the_way", "completed", "cancelled"
                ]),
                name="order_valid_status",
            ),
        ]
        indexes = [
            models.Index(fields=["status", "-created_at"], name="order_status_created_idx"),
            models.Index(fields=["phone", "-created_at"], name="order_phone_created_idx"),
        ]

    def __str__(self) -> str:
        return f"#{self.code} - {self.customer_name}"

    @staticmethod
    def generate_code() -> str:
        for _ in range(20):
            code = f"{secrets.randbelow(900000) + 100000}"
            if not Order.objects.filter(code=code).exists():
                return code
        raise RuntimeError("Could not generate a unique order code.")

    def clean(self) -> None:
        super().clean()
        if self.fulfillment_type == "delivery":
            if not self.address.strip():
                raise ValidationError({"address": "عنوان التوصيل مطلوب."})
            if not self.area.strip():
                raise ValidationError({"area": "المنطقة مطلوبة لخدمة التوصيل."})
        elif self.fulfillment_type == "pickup" and self.branch_id is None:
            raise ValidationError({"branch": "اختر فرعًا لاستلام الطلب."})
        elif self.fulfillment_type == "dine_in" and self.branch_id is None:
            raise ValidationError({"branch": "طلبات الترابيزات لازم تكون على فرع."})
        if self.fulfillment_type != "dine_in" and not self.phone.strip():
            raise ValidationError({"phone": "رقم الهاتف مطلوب."})
        if self.total != self.subtotal - self.discount + self.delivery_fee:
            raise ValidationError({"total": "إجمالي الطلب يجب أن يساوي الأصناف ناقص الخصم زائد التوصيل."})

    def save(self, *args, **kwargs):
        if not self.code:
            self.code = self.generate_code()
        self.phone = normalize_phone(self.phone)
        self.subtotal = quantize_money(self.subtotal)
        self.delivery_fee = quantize_money(self.delivery_fee)
        self.discount = quantize_money(self.discount)
        self.total = quantize_money(self.total)
        super().save(*args, **kwargs)


class OrderStatusEvent(models.Model):
    """Append-only timeline of status changes, shown to customers while tracking."""

    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="status_events")
    status = models.CharField(max_length=16, choices=Order.STATUS_CHOICES)
    created_at = models.DateTimeField(default=timezone.now)

    class Meta:
        verbose_name = "تغيير حالة"
        verbose_name_plural = "سجل حالات الطلب"
        ordering = ["created_at", "id"]
        indexes = [
            models.Index(fields=["order", "created_at"], name="order_status_event_idx")
        ]

    def __str__(self) -> str:
        return f"#{self.order.code} → {self.status}"


class OrderItem(models.Model):
    order = models.ForeignKey(Order, on_delete=models.CASCADE, related_name="items")
    product = models.ForeignKey(
        Product, on_delete=models.SET_NULL, blank=True, null=True,
        related_name="order_items",
    )
    product_name = models.CharField(max_length=140)
    product_name_en = models.CharField(max_length=140, blank=True)
    unit_price = models.DecimalField(
        max_digits=10, decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    quantity = models.PositiveIntegerField(
        validators=[MinValueValidator(1), MaxValueValidator(100)]
    )
    # Snapshot of chosen options: [{"group": "الحجم", "name": "نص كيلو", "price_delta": "120.00"}],
    # plus "group_en"/"name_en" when the dish has English names.
    # unit_price already includes the option deltas.
    options = models.JSONField(default=list, blank=True)
    line_total = models.DecimalField(
        max_digits=12, decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )

    class Meta:
        verbose_name = "صنف طلب"
        verbose_name_plural = "أصناف الطلب"
        ordering = ["id"]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity__gte=1) & models.Q(quantity__lte=100),
                name="order_item_quantity_valid",
            ),
            models.CheckConstraint(
                condition=models.Q(unit_price__gt=0) & models.Q(line_total__gt=0),
                name="order_item_money_positive",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.quantity} × {self.product_name}"

    def save(self, *args, **kwargs):
        self.unit_price = quantize_money(self.unit_price)
        self.line_total = quantize_money(self.unit_price * self.quantity)
        super().save(*args, **kwargs)


class PaymentAttempt(models.Model):
    PROVIDER_CHOICES = (("paymob", "Paymob"),)
    STATUS_CHOICES = (
        ("pending", "بانتظار الدفع"),
        ("paid", "مدفوع"),
        ("failed", "فشل الدفع"),
        ("expired", "منتهي"),
        ("refunded", "مسترد"),
    )

    order = models.ForeignKey(
        Order, on_delete=models.CASCADE, related_name="payment_attempts"
    )
    provider = models.CharField(max_length=20, choices=PROVIDER_CHOICES, default="paymob")
    intention_id = models.CharField(max_length=80, blank=True, null=True, unique=True)
    status = models.CharField(max_length=16, choices=STATUS_CHOICES, default="pending", db_index=True)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3, default="EGP")
    transaction_id = models.CharField(max_length=80, blank=True, null=True, unique=True)
    error_code = models.CharField(max_length=40, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "محاولة دفع"
        verbose_name_plural = "محاولات الدفع"
        ordering = ["-created_at"]
        indexes = [
            models.Index(fields=["order", "status"], name="payment_order_status_idx")
        ]

    def __str__(self) -> str:
        return f"{self.order.order_number} - {self.status}"

    def save(self, *args, **kwargs):
        self.amount = quantize_money(self.amount)
        super().save(*args, **kwargs)


class PaymentEvent(models.Model):
    attempt = models.ForeignKey(
        PaymentAttempt, on_delete=models.CASCADE, related_name="events"
    )
    dedupe_key = models.CharField(max_length=64, unique=True)
    transaction_id = models.CharField(max_length=80, db_index=True)
    event_type = models.CharField(max_length=30)
    amount = models.DecimalField(max_digits=12, decimal_places=2)
    currency = models.CharField(max_length=3)
    success = models.BooleanField(default=False)
    details = models.JSONField(default=dict, blank=True)
    received_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "حدث دفع"
        verbose_name_plural = "أحداث الدفع"
        ordering = ["-received_at"]

    def __str__(self) -> str:
        return f"{self.transaction_id} - {self.event_type}"

    def save(self, *args, **kwargs):
        self.amount = quantize_money(self.amount)
        super().save(*args, **kwargs)


class WhatsAppNotification(models.Model):
    AUDIENCE_CHOICES = (("customer", "العميل"), ("admin", "الإدارة"))
    STATUS_CHOICES = (
        ("pending", "في الانتظار"),
        ("sending", "جارٍ الإرسال"),
        ("sent", "تم الإرسال"),
        ("failed", "فشل الإرسال"),
    )

    order = models.ForeignKey(
        Order, on_delete=models.CASCADE, related_name="whatsapp_notifications"
    )
    audience = models.CharField(max_length=12, choices=AUDIENCE_CHOICES)
    recipient = models.CharField(max_length=20)
    template_name = models.CharField(max_length=80)
    language_code = models.CharField(max_length=10, default="ar")
    parameters = models.JSONField(default=list, blank=True)
    status = models.CharField(max_length=12, choices=STATUS_CHOICES, default="pending", db_index=True)
    dedupe_key = models.CharField(max_length=64, unique=True)
    attempts = models.PositiveSmallIntegerField(default=0)
    next_attempt_at = models.DateTimeField(default=timezone.now, db_index=True)
    provider_message_id = models.CharField(max_length=120, blank=True)
    last_error = models.CharField(max_length=300, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    sent_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        verbose_name = "إشعار واتساب"
        verbose_name_plural = "إشعارات واتساب"
        ordering = ["created_at"]
        indexes = [
            models.Index(fields=["status", "next_attempt_at"], name="whatsapp_queue_idx")
        ]

    def __str__(self) -> str:
        return f"{self.order.order_number} - {self.audience} - {self.status}"


class PushSubscription(models.Model):
    """A browser that asked for notifications: a customer about one order, or a staff device."""

    AUDIENCE_CHOICES = (("customer", "عميل"), ("staff", "الإدارة"))

    audience = models.CharField(max_length=10, choices=AUDIENCE_CHOICES)
    order = models.ForeignKey(
        Order, on_delete=models.CASCADE, blank=True, null=True, related_name="push_subscriptions"
    )
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, blank=True, null=True,
        related_name="push_subscriptions",
    )
    endpoint = models.URLField(max_length=600)
    p256dh = models.CharField(max_length=200)
    auth = models.CharField(max_length=100)
    user_agent = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    last_sent_at = models.DateTimeField(blank=True, null=True)
    failures = models.PositiveSmallIntegerField(default=0)

    class Meta:
        verbose_name = "اشتراك إشعارات"
        verbose_name_plural = "اشتراكات الإشعارات"
        constraints = [
            models.UniqueConstraint(
                fields=["endpoint", "order"], condition=models.Q(audience="customer"),
                name="push_customer_endpoint_order_unique",
            ),
            models.UniqueConstraint(
                fields=["endpoint"], condition=models.Q(audience="staff"),
                name="push_staff_endpoint_unique",
            ),
            models.CheckConstraint(
                condition=(
                    models.Q(audience="customer", order__isnull=False)
                    | models.Q(audience="staff", user__isnull=False)
                ),
                name="push_audience_target",
            ),
        ]

    def __str__(self) -> str:
        return f"{self.get_audience_display()} — {self.endpoint[:40]}…"


class ActivityLog(models.Model):
    """Who did what in the dashboard: order status changes, menu and price edits, settings,
    coupons, staff accounts and sign-ins. Rows are only ever added, never edited."""

    TARGET_CHOICES = (
        ("order", "طلب"),
        ("product", "صنف"),
        ("category", "قسم"),
        ("settings", "الإعدادات"),
        ("coupon", "كوبون"),
        ("zone", "منطقة توصيل"),
        ("branch", "فرع"),
        ("staff", "موظف"),
        ("auth", "دخول"),
        ("report", "تقرير"),
        ("table", "ترابيزة"),
    )

    created_at = models.DateTimeField(auto_now_add=True, db_index=True)
    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, blank=True, null=True,
        related_name="activity",
    )
    # Kept as text so the history still reads right if the account is renamed or removed.
    actor_name = models.CharField(max_length=150, blank=True)
    action = models.CharField(max_length=40, db_index=True)
    target_type = models.CharField(max_length=12, choices=TARGET_CHOICES)
    target_id = models.CharField(max_length=64, blank=True)
    target_label = models.CharField(max_length=200, blank=True)
    summary = models.CharField(max_length=400)
    changes = models.JSONField(default=dict, blank=True)

    class Meta:
        verbose_name = "حركة"
        verbose_name_plural = "سجل الحركات"
        ordering = ["-created_at", "-id"]
        indexes = [
            models.Index(fields=["target_type", "target_id"], name="activity_target_idx"),
            models.Index(fields=["actor", "-created_at"], name="activity_actor_idx"),
        ]

    def __str__(self) -> str:
        return f"{self.actor_name or '—'}: {self.summary}"
