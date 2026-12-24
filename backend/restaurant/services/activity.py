"""The dashboard's activity log: one readable Arabic line per change, plus the old → new
values of every field that changed. Logging never breaks the action it describes."""
from __future__ import annotations

import logging
from datetime import date, datetime, time, timedelta
from decimal import Decimal

from django.db import models
from django.utils import timezone

from ..models import ActivityLog

logger = logging.getLogger(__name__)

FIELD_LABELS = {
    # menu
    "name": "الاسم", "price": "السعر", "old_price": "السعر قبل الخصم", "is_available": "متاح",
    "is_active": "ظاهر", "is_featured": "مميز", "is_popular": "الأكثر طلبًا", "description": "الوصف",
    "long_description": "التفاصيل", "name_en": "الاسم بالإنجليزي",
    "description_en": "الوصف بالإنجليزي", "long_description_en": "التفاصيل بالإنجليزي",
    "tags_en": "كلمات البحث بالإنجليزي", "address_en": "العنوان بالإنجليزي",
    "tagline_en": "الشعار بالإنجليزي", "pause_message_en": "رسالة الإيقاف بالإنجليزي", "category": "القسم", "slug": "الرابط",
    "preparation_minutes": "وقت التحضير", "calories": "السعرات", "tags": "كلمات البحث",
    "order": "الترتيب", "option_groups": "الاختيارات والإضافات", "image": "الصورة", "icon": "الأيقونة",
    # settings
    "tagline": "الشعار", "phone": "التليفون", "whatsapp": "واتساب", "address": "العنوان",
    "opening_hours": "مواعيد العمل (نص)", "delivery_fee": "رسوم التوصيل", "minimum_order": "أقل طلب",
    "currency": "العملة", "opens_at": "ميعاد الفتح", "closes_at": "ميعاد القفل",
    "closed_days": "أيام الإجازة", "is_accepting_orders": "استقبال الطلبات", "pause_message": "رسالة الإيقاف",
    # coupons and zones
    "code": "الكود", "kind": "النوع", "value": "القيمة", "max_discount": "أقصى خصم",
    "min_subtotal": "أقل طلب", "starts_at": "يبدأ", "ends_at": "ينتهي", "max_uses": "عدد الاستخدامات",
    "max_uses_per_phone": "لكل رقم", "fee": "رسوم التوصيل", "extra_minutes": "وقت إضافي",
    # tables
    "label": "الرقم", "branch": "الفرع",
    # staff
    "role": "الصلاحية", "password": "كلمة السر", "username": "اسم الدخول",
}
WEEKDAYS = ["الاتنين", "التلات", "الأربع", "الخميس", "الجمعة", "السبت", "الحد"]
VALUE_LABELS = {
    "role": {"manager": "مدير", "cashier": "كاشير", "kitchen": "مطبخ"},
    "kind": {"percent": "نسبة", "fixed": "مبلغ ثابت"},
}
SKIP_FIELDS = {"id", "status", "uses_count", "discount_total", "created_at", "product_count",
               "order_count", "category_name", "is_me", "last_login", "date_joined", "is_superuser"}


def display(field: str, value) -> str:
    """A short human value for the log, e.g. True → "نعم", 190.00 → "190"."""
    if value is None or value == "":
        return "—"
    if field in VALUE_LABELS:
        return VALUE_LABELS[field].get(value, str(value))
    if isinstance(value, bool):
        return "نعم" if value else "لا"
    if isinstance(value, Decimal):
        return f"{value.normalize():f}" if value == value.to_integral() else f"{value:.2f}"
    if isinstance(value, models.Model):
        return str(value)
    if field == "closed_days" and isinstance(value, (list, tuple)):
        return "، ".join(WEEKDAYS[day] for day in sorted(value) if 0 <= day < 7) or "—"
    if isinstance(value, (list, tuple)):
        return "، ".join(str(item) for item in value) or "—"
    if isinstance(value, datetime):
        return timezone.localtime(value).strftime("%Y-%m-%d %H:%M") if timezone.is_aware(value) else value.strftime("%Y-%m-%d %H:%M")
    if isinstance(value, time):
        return value.strftime("%H:%M")
    if isinstance(value, date):
        return value.isoformat()
    text = str(value)
    return text if len(text) <= 80 else text[:77] + "…"


def snapshot(instance, fields) -> dict:
    out = {}
    for field in fields:
        if field in SKIP_FIELDS:
            continue
        value = getattr(instance, field, None)
        if isinstance(value, models.fields.files.FieldFile):
            value = value.name or None
        out[field] = display(field, value)
    return out


def option_summary(product) -> str:
    from ..models import ProductOptionGroup

    groups = []
    # Fresh query on purpose: the view's prefetched groups are stale right after an edit.
    for group in ProductOptionGroup.objects.filter(product=product).order_by("order", "id").prefetch_related("options"):
        options = "، ".join(
            f"{option.name}" + (f" +{display('price', option.price_delta)}" if option.price_delta else "")
            + ("" if option.is_available else " (خلص)")
            for option in sorted(group.options.all(), key=lambda o: (o.order, o.id))
        )
        groups.append(f"{group.name}: {options}")
    return " | ".join(groups) or "—"


def diff(before: dict, after: dict) -> dict:
    return {field: [before.get(field, "—"), value] for field, value in after.items() if before.get(field, "—") != value}


def describe_changes(changes: dict, limit: int = 3) -> str:
    """"السعر 190 ← 200، متاح: لا" (the first few changes, newest value last)."""
    parts = []
    for field, (old, new) in list(changes.items())[:limit]:
        label = FIELD_LABELS.get(field, field)
        if field == "password":
            parts.append("غيّر كلمة السر")
        elif old in ("نعم", "لا") and new in ("نعم", "لا"):
            parts.append(f"{label}: {new}")
        elif len(old) + len(new) > 60:
            parts.append(label)
        else:
            parts.append(f"{label} {old} ← {new}")
    if len(changes) > limit:
        parts.append(f"و{len(changes) - limit} حاجات تانية")
    return "، ".join(parts)


def actor_label(user) -> str:
    if user is None or not getattr(user, "is_authenticated", False):
        return ""
    return user.get_full_name() or user.username


def record(user, action: str, target_type: str, summary: str, *, target=None, target_id="",
           label: str = "", changes: dict | None = None, actor_name: str = "") -> ActivityLog | None:
    try:
        return ActivityLog.objects.create(
            actor=user if getattr(user, "is_authenticated", False) else None,
            actor_name=(actor_name or actor_label(user))[:150],
            action=action[:40],
            target_type=target_type,
            target_id=str(target_id or getattr(target, "pk", "") or "")[:64],
            target_label=(label or (str(target) if target is not None else ""))[:200],
            summary=summary[:400],
            changes=changes or {},
        )
    except Exception:  # pragma: no cover - the log must never block real work
        logger.exception("Could not record activity %s", action)
        return None


def purge(days: int = 180) -> int:
    deleted, _ = ActivityLog.objects.filter(created_at__lt=timezone.now() - timedelta(days=days)).delete()
    return deleted
