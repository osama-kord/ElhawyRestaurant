"""Coupon rules, shared by the public "check code" endpoint and order creation."""
from __future__ import annotations

from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal

from django.utils import timezone

from ..models import Coupon, Order
from ..validators import normalize_phone, quantize_money
from ..i18n import lt, t

INVALID = lt("الكود ده مش صحيح.", "This code isn't valid.")


def normalize_code(value: str) -> str:
    return (value or "").strip().upper()


def compute_discount(coupon: Coupon, subtotal: Decimal) -> Decimal:
    """Discount on the items only; never more than the items themselves."""
    if coupon.kind == "percent":
        discount = (subtotal * coupon.value / Decimal("100")).quantize(Decimal("0.01"), ROUND_HALF_UP)
        if coupon.max_discount is not None:
            discount = min(discount, coupon.max_discount)
    else:
        discount = coupon.value
    return quantize_money(max(Decimal("0.00"), min(discount, subtotal)))


def phone_key(phone: str) -> str:
    """Same Egyptian number in any spelling (+20 10…, 0020 10…, 010…) gives the same key."""
    digits = "".join(ch for ch in normalize_phone(phone) if ch.isdigit())
    if digits.startswith("00"):
        digits = digits[2:]
    if digits.startswith("20") and len(digits) == 12:
        digits = "0" + digits[2:]
    return digits


def _uses(coupon: Coupon, phone: str | None = None) -> int:
    orders = Order.objects.filter(coupon=coupon).exclude(status="cancelled")
    if not phone:
        return orders.count()
    key = phone_key(phone)
    # Per-coupon order counts are small; comparing canonical keys catches "+20…" vs "0…".
    return sum(1 for stored in orders.values_list("phone", flat=True) if phone_key(stored) == key)


def coupon_error(
    coupon: Coupon | None, subtotal: Decimal, currency: str, phone: str = "",
    now: datetime | None = None,
) -> str | None:
    """Arabic reason the coupon cannot be used, or None when it applies."""
    if coupon is None or not coupon.is_active:
        return INVALID
    now = now or timezone.now()
    if coupon.starts_at and now < coupon.starts_at:
        return t("الكود ده لسه مبدأش.", "This code hasn't started yet.")
    if coupon.ends_at and now >= coupon.ends_at:
        return t("الكود ده انتهى.", "This code has expired.")
    if subtotal < coupon.min_subtotal:
        return t(f"الكود ده محتاج طلب بـ {coupon.min_subtotal:.2f} {currency} على الأقل.", f"This code needs an order of at least {coupon.min_subtotal:.2f} {currency}.")
    # Cancelled orders give their use back.
    if coupon.max_uses is not None and _uses(coupon) >= coupon.max_uses:
        return t("الكود ده خلص.", "This code has been used up.")
    if phone and coupon.max_uses_per_phone is not None and _uses(coupon, phone) >= coupon.max_uses_per_phone:
        return t("استخدمت الكود ده قبل كده.", "You've already used this code.")
    return None


def find_coupon(code: str) -> Coupon | None:
    code = normalize_code(code)
    return Coupon.objects.filter(code=code).first() if code else None
