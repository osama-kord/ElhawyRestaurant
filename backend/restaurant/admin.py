from django.contrib import admin
from django.db.models import Count
from django.utils.html import format_html

from .models import (
    Branch,
    Category,
    Coupon,
    DeliveryZone,
    Order,
    OrderItem,
    OrderStatusEvent,
    PaymentAttempt,
    PaymentEvent,
    Product,
    ProductOption,
    ProductOptionGroup,
    RestaurantSettings,
    WhatsAppNotification,
)
from .services.orders import transition_order_status


@admin.register(RestaurantSettings)
class RestaurantSettingsAdmin(admin.ModelAdmin):
    list_display = ("name", "phone", "delivery_fee", "minimum_order", "currency")
    search_fields = ("name", "phone", "whatsapp", "address")
    fieldsets = (
        ("هوية المطعم", {
            "fields": ("name", "tagline", "address", "opening_hours")
        }),
        ("التواصل", {"fields": ("phone", "whatsapp")}),
        ("الطلب والتوصيل", {
            "fields": ("delivery_fee", "minimum_order", "currency")
        }),
        ("مواعيد العمل", {
            "description": "لو وقت القفل قبل وقت الفتح يبقى الوردية بتعدي نص الليل. نفس الوقت = مفتوح 24 ساعة.",
            "fields": ("opens_at", "closes_at", "closed_days", "is_accepting_orders", "pause_message"),
        }),
    )

    def has_add_permission(self, request):
        return not RestaurantSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Category)
class CategoryAdmin(admin.ModelAdmin):
    list_display = ("name", "slug", "order", "is_active", "product_count")
    list_filter = ("is_active",)
    list_editable = ("order", "is_active")
    search_fields = ("name", "slug", "description", "icon")
    prepopulated_fields = {"slug": ("name",)}
    ordering = ("order", "name")
    fieldsets = (
        (None, {"fields": ("name", "slug", "description", "icon")}),
        ("الصورة والترتيب", {"fields": ("image", "order", "is_active")}),
    )

    def get_queryset(self, request):
        return super().get_queryset(request).annotate(_product_count=Count("products"))

    @admin.display(description="عدد الأصناف", ordering="_product_count")
    def product_count(self, obj):
        return obj._product_count

    @admin.action(description="تفعيل الأقسام المختارة")
    def activate(self, request, queryset):
        updated = queryset.update(is_active=True)
        self.message_user(request, f"تم تفعيل {updated} قسمًا.")

    @admin.action(description="إيقاف الأقسام المختارة")
    def deactivate(self, request, queryset):
        updated = queryset.update(is_active=False)
        self.message_user(request, f"تم إيقاف {updated} قسمًا.")

    actions = ["activate", "deactivate"]


class ProductOptionGroupInline(admin.TabularInline):
    model = ProductOptionGroup
    extra = 0
    fields = ("name", "min_select", "max_select", "order", "edit_options")
    readonly_fields = ("edit_options",)
    show_change_link = True

    @admin.display(description="الاختيارات")
    def edit_options(self, obj):
        if not obj.pk:
            return "احفظ أولًا ثم أضف الاختيارات"
        return ", ".join(option.name for option in obj.options.all()) or "—"


class ProductOptionInline(admin.TabularInline):
    model = ProductOption
    extra = 1
    fields = ("name", "price_delta", "is_available", "order")


@admin.register(ProductOptionGroup)
class ProductOptionGroupAdmin(admin.ModelAdmin):
    list_display = ("name", "product", "min_select", "max_select", "order")
    list_filter = ("product__category",)
    search_fields = ("name", "product__name")
    autocomplete_fields = ("product",)
    inlines = [ProductOptionInline]


@admin.register(DeliveryZone)
class DeliveryZoneAdmin(admin.ModelAdmin):
    list_display = ("name", "fee", "minimum_order", "extra_minutes", "is_active", "order")
    list_editable = ("fee", "minimum_order", "extra_minutes", "is_active", "order")
    search_fields = ("name",)


@admin.register(Coupon)
class CouponAdmin(admin.ModelAdmin):
    list_display = ("code", "kind", "value", "min_subtotal", "starts_at", "ends_at", "max_uses", "is_active")
    list_filter = ("kind", "is_active")
    search_fields = ("code", "description")


@admin.register(Product)
class ProductAdmin(admin.ModelAdmin):
    list_display = (
        "image_preview", "name", "category", "price", "old_price",
        "is_available", "is_featured", "is_popular", "preparation_minutes", "order",
    )
    list_filter = (
        "category", "is_active", "is_available", "is_featured", "is_popular"
    )
    list_editable = (
        "price", "old_price", "is_available", "is_featured", "is_popular",
        "preparation_minutes", "order",
    )
    search_fields = ("name", "slug", "description", "long_description")
    inlines = [ProductOptionGroupInline]
    prepopulated_fields = {"slug": ("name",)}
    autocomplete_fields = ("category",)
    ordering = ("category__order", "order", "name")
    fieldsets = (
        ("بيانات الصنف", {
            "fields": ("category", "name", "slug", "description", "long_description", "tags")
        }),
        ("الصورة", {"fields": ("image",)}),
        ("السعر والتوفر", {
            "fields": (
                "price", "old_price", "is_available", "is_active",
                "is_featured", "is_popular",
            )
        }),
        ("التحضير والترتيب", {
            "fields": ("preparation_minutes", "calories", "order")
        }),
    )

    @admin.display(description="الصورة")
    def image_preview(self, obj):
        if not obj.image:
            return "—"
        return format_html(
            '<img src="{}" style="width:48px;height:48px;object-fit:cover;border-radius:6px;" alt="">',
            obj.image.url,
        )

    @admin.action(description="تفعيل الأصناف المختارة")
    def activate(self, request, queryset):
        updated = queryset.update(is_available=True)
        self.message_user(request, f"تم تفعيل {updated} صنفًا.")

    @admin.action(description="إيقاف الأصناف المختارة")
    def deactivate(self, request, queryset):
        updated = queryset.update(is_available=False)
        self.message_user(request, f"تم إيقاف {updated} صنفًا.")

    @admin.action(description="إضافة إلى الأصناف المميزة")
    def mark_featured(self, request, queryset):
        updated = queryset.update(is_featured=True)
        self.message_user(request, f"تم تمييز {updated} صنفًا.")

    actions = ["activate", "deactivate", "mark_featured"]


@admin.register(Branch)
class BranchAdmin(admin.ModelAdmin):
    list_display = ("name", "phone", "address", "order", "is_active")
    list_filter = ("is_active",)
    list_editable = ("order", "is_active")
    search_fields = ("name", "slug", "address", "phone")
    prepopulated_fields = {"slug": ("name",)}
    ordering = ("order", "name")
    fieldsets = (
        (None, {"fields": ("name", "slug", "phone", "address", "opening_hours")}),
        ("الموقع", {"fields": ("map_url", "latitude", "longitude")}),
        ("الصورة والترتيب", {"fields": ("image", "order", "is_active")}),
    )

    @admin.action(description="تفعيل الفروع المختارة")
    def activate(self, request, queryset):
        updated = queryset.update(is_active=True)
        self.message_user(request, f"تم تفعيل {updated} فرعًا.")

    @admin.action(description="إيقاف الفروع المختارة")
    def deactivate(self, request, queryset):
        updated = queryset.update(is_active=False)
        self.message_user(request, f"تم إيقاف {updated} فرعًا.")

    actions = ["activate", "deactivate"]


class OrderItemInline(admin.TabularInline):
    model = OrderItem
    extra = 0
    fields = ("product", "product_name", "options", "unit_price", "quantity", "line_total")
    autocomplete_fields = ("product",)

    def formfield_for_dbfield(self, db_field, request, **kwargs):
        field = super().formfield_for_dbfield(db_field, request, **kwargs)
        if db_field.name == "line_total":
            field.help_text = "يُعاد حسابه تلقائيًا من سعر الوحدة والكمية عند الحفظ."
        return field


class OrderStatusEventInline(admin.TabularInline):
    model = OrderStatusEvent
    extra = 0
    can_delete = False
    fields = ("status", "created_at")
    readonly_fields = ("status", "created_at")

    def has_add_permission(self, request, obj=None):
        return False


@admin.register(Order)
class OrderAdmin(admin.ModelAdmin):
    list_display = (
        "code", "customer_name", "phone", "status", "payment_status",
        "fulfillment_type", "total", "created_at",
    )
    list_filter = (
        "status", "payment_status", "fulfillment_type", "payment_method", "branch", "created_at"
    )
    search_fields = (
        "code", "order_number", "customer_name", "phone", "email", "area", "address"
    )
    readonly_fields = (
        "code", "order_number", "status", "payment_method", "payment_status", "subtotal",
        "delivery_fee", "coupon", "coupon_code", "discount", "total", "eta_minutes", "created_at", "updated_at"
    )
    date_hierarchy = "created_at"
    ordering = ("-created_at",)
    autocomplete_fields = ("branch",)
    inlines = [OrderItemInline, OrderStatusEventInline]
    fieldsets = (
        ("الطلب", {"fields": (
            "code", "order_number", "status", "eta_minutes", "created_at", "updated_at"
        )}),
        ("العميل", {"fields": ("customer_name", "phone", "email")}),
        ("التوصيل والاستلام", {
            "fields": (
                "fulfillment_type", "branch", "delivery_zone", "address", "area", "notes"
            )
        }),
        ("الدفع", {"fields": ("payment_method", "payment_status")}),
        ("الإجماليات", {"fields": ("subtotal", "coupon_code", "discount", "delivery_fee", "total")}),
    )

    def transition_selected(self, request, queryset, status):
        updated = 0
        skipped = 0
        for order in queryset:
            try:
                updated += int(transition_order_status(order, status))
            except ValueError:
                skipped += 1
        message = f"تم تحديث {updated} طلبًا."
        if skipped:
            message += f" تم تخطي {skipped} طلبًا بسبب حالته أو انتظار الدفع."
        self.message_user(request, message)

    @admin.action(description="تأكيد الطلبات المختارة")
    def mark_confirmed(self, request, queryset):
        self.transition_selected(request, queryset.filter(status="pending"), "confirmed")

    @admin.action(description="بدء تحضير الطلبات المختارة")
    def mark_preparing(self, request, queryset):
        self.transition_selected(
            request, queryset.filter(status__in=["pending", "confirmed"]), "preparing"
        )

    @admin.action(description="إرسال طلبات التوصيل المختارة")
    def mark_on_the_way(self, request, queryset):
        self.transition_selected(
            request,
            queryset.filter(
                fulfillment_type="delivery", status__in=["confirmed", "preparing"]
            ),
            "on_the_way",
        )

    @admin.action(description="إكمال الطلبات المختارة")
    def mark_completed(self, request, queryset):
        self.transition_selected(
            request, queryset.exclude(status__in=["completed", "cancelled"]), "completed"
        )

    @admin.action(description="إلغاء الطلبات غير المكتملة")
    def mark_cancelled(self, request, queryset):
        self.transition_selected(
            request, queryset.exclude(status__in=["completed", "cancelled"]), "cancelled"
        )

    actions = [
        "mark_confirmed", "mark_preparing", "mark_on_the_way",
        "mark_completed", "mark_cancelled",
    ]


@admin.register(PaymentAttempt)
class PaymentAttemptAdmin(admin.ModelAdmin):
    list_display = (
        "order", "provider", "status", "amount", "currency", "transaction_id", "created_at"
    )
    list_filter = ("provider", "status", "currency", "created_at")
    search_fields = ("order__order_number", "intention_id", "transaction_id")
    readonly_fields = (
        "order", "provider", "intention_id", "status", "amount", "currency",
        "transaction_id", "error_code", "created_at", "updated_at",
    )

    def has_add_permission(self, request):
        return False


@admin.register(PaymentEvent)
class PaymentEventAdmin(admin.ModelAdmin):
    list_display = (
        "attempt", "event_type", "transaction_id", "amount", "currency", "success", "received_at"
    )
    list_filter = ("event_type", "success", "currency", "received_at")
    search_fields = ("transaction_id", "attempt__order__order_number")
    readonly_fields = (
        "attempt", "dedupe_key", "transaction_id", "event_type", "amount", "currency",
        "success", "details", "received_at",
    )

    def has_add_permission(self, request):
        return False


@admin.register(WhatsAppNotification)
class WhatsAppNotificationAdmin(admin.ModelAdmin):
    list_display = (
        "order", "audience", "recipient", "template_name", "status", "attempts", "created_at"
    )
    list_filter = ("audience", "status", "template_name", "created_at")
    search_fields = ("order__order_number", "recipient", "provider_message_id")
    readonly_fields = (
        "order", "audience", "recipient", "template_name", "language_code", "parameters",
        "status", "dedupe_key", "attempts", "next_attempt_at", "provider_message_id",
        "last_error", "created_at", "updated_at", "sent_at",
    )

    def has_add_permission(self, request):
        return False


@admin.register(OrderItem)
class OrderItemAdmin(admin.ModelAdmin):
    list_display = ("order", "product_name", "quantity", "unit_price", "line_total")
    list_filter = ("order__status",)
    search_fields = ("order__order_number", "product_name")
    autocomplete_fields = ("order", "product")
    readonly_fields = ("line_total",)

    def has_add_permission(self, request):
        return False
