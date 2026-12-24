"""Shared Arabic-friendly validators."""
from __future__ import annotations

import re
from decimal import Decimal

from django.core.exceptions import ValidationError
from django.core.validators import URLValidator, RegexValidator
from django.utils.deconstruct import deconstructible

from .i18n import lt, t


ARABIC_NAME = RegexValidator(
    regex=r"^[\u0600-\u06FFA-Za-z0-9][\u0600-\u06FFA-Za-z0-9\s&'’.,()/+:-]{1,119}$",
    message=lt(
        "يجب أن يتكون الاسم من حروف عربية أو إنجليزية وأرقام ومسافات فقط.",
        "Names can only contain Arabic or English letters, numbers and spaces.",
    ),
)

_ARABIC_DIGITS = str.maketrans("٠١٢٣٤٥٦٧٨٩", "0123456789")
_PERSIAN_DIGITS = str.maketrans("۰۱۲۳۴۵۶۷۸۹", "0123456789")


def normalize_phone(value: str) -> str:
    value = str(value or "").translate(_ARABIC_DIGITS).translate(_PERSIAN_DIGITS)
    value = re.sub(r"[()\s-]", "", value.strip())
    return value


def validate_phone(value: str) -> None:
    normalized = normalize_phone(value)
    if not re.fullmatch(r"\+?[0-9]{8,15}", normalized):
        raise ValidationError(
            t(
                "أدخل رقم هاتف صحيحًا من 8 إلى 15 رقمًا، مع رمز الدولة عند الحاجة.",
                "Enter a valid phone number of 8 to 15 digits, with the country code if needed.",
            )
        )


def validate_non_blank(value: str) -> None:
    if not str(value or "").strip():
        raise ValidationError(t("هذا الحقل مطلوب ولا يمكن أن يكون مسافات فقط.", "This field is required and can't be only spaces."))


def validate_opening_hours(value) -> None:
    if value not in (None, {}, [], "") and not isinstance(value, (dict, list, str)):
        raise ValidationError("مواعيد العمل يجب أن تكون نصًا أو كائنًا منظمًا.")


def validate_tags(value) -> None:
    if not isinstance(value, (list, tuple)):
        raise ValidationError("الوسوم يجب أن تكون قائمة من النصوص.")
    if len(value) > 20:
        raise ValidationError("يمكن إضافة 20 وسمًا كحد أقصى.")
    if any(not isinstance(tag, str) or not tag.strip() or len(tag) > 40 for tag in value):
        raise ValidationError("كل وسم يجب أن يكون نصًا غير فارغ بطول 40 حرفًا كحد أقصى.")


@deconstructible
class SafeURLValidator(URLValidator):
    schemes = ["http", "https"]


def validate_coordinate(value: Decimal, minimum: int, maximum: int, label: str) -> None:
    if value is not None and not Decimal(minimum) <= value <= Decimal(maximum):
        raise ValidationError(f"{label} يجب أن يكون بين {minimum} و{maximum}.")


def quantize_money(value: Decimal) -> Decimal:
    return Decimal(value).quantize(Decimal("0.01"))


def validate_weekdays(value) -> None:
    if not isinstance(value, list) or any(
        not isinstance(day, int) or isinstance(day, bool) or not 0 <= day <= 6 for day in value
    ):
        raise ValidationError("أيام الإغلاق يجب أن تكون أرقامًا من 0 (الاثنين) إلى 6 (الأحد).")
    if len(set(value)) == 7:
        raise ValidationError("لا يمكن إغلاق المطعم كل أيام الأسبوع.")
