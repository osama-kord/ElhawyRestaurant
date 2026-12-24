"""Keep API validation responses readable while using English field keys."""
from __future__ import annotations

import re

from rest_framework import status
from rest_framework.response import Response
from rest_framework.views import exception_handler as drf_exception_handler

from .i18n import is_english


_CODE_MESSAGES = {
    "required": "هذا الحقل مطلوب.",
    "null": "لا يمكن ترك هذا الحقل فارغًا.",
    "blank": "هذا الحقل لا يمكن أن يكون فارغًا.",
    "invalid": "القيمة المدخلة غير صالحة.",
    "invalid_choice": "اختر قيمة من الخيارات المتاحة.",
    "not_a_valid_integer": "أدخل عددًا صحيحًا صحيحًا.",
    "max_length": "القيمة أطول من الحد المسموح.",
    "min_length": "القيمة أقصر من الحد المطلوب.",
    "max_value": "القيمة أكبر من الحد المسموح.",
    "min_value": "القيمة أصغر من الحد المطلوب.",
}

_EXACT_MESSAGES = {
    "This field is required.": "هذا الحقل مطلوب.",
    "This field may not be null.": "لا يمكن ترك هذا الحقل فارغًا.",
    "This field may not be blank.": "هذا الحقل لا يمكن أن يكون فارغًا.",
    "Enter a valid email address.": "أدخل بريدًا إلكترونيًا صحيحًا.",
    "Enter a valid URL.": "أدخل رابطًا صحيحًا يبدأ بـ http أو https.",
    "Invalid page.": "رقم الصفحة غير صالح.",
    "Not found.": "العنصر المطلوب غير موجود.",
    "You do not have permission to perform this action.": "ليس لديك إذن لتنفيذ هذا الإجراء.",
    "Authentication credentials were not provided.": "يلزم تسجيل الدخول لتنفيذ هذا الإجراء.",
}


# English requests from the public site: DRF's own messages are already English, so only a
# leftover Arabic message (one with no English copy yet) is swapped for a generic one.
_CODE_MESSAGES_EN = {
    "required": "This field is required.",
    "null": "This field may not be empty.",
    "blank": "This field may not be blank.",
    "invalid": "The value entered is not valid.",
    "invalid_choice": "Choose one of the available options.",
    "max_length": "The value is too long.",
    "min_length": "The value is too short.",
    "max_value": "The value is too large.",
    "min_value": "The value is too small.",
}


def _has_arabic(text: str) -> bool:
    return any("\u0600" <= character <= "\u06ff" for character in text)


def _localize_en(value):
    if isinstance(value, dict):
        return {key: _localize_en(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_localize_en(item) for item in value]
    text = str(value)
    code = getattr(value, "code", None)
    # Arabic-only text; an English sentence quoting an Arabic dish name is kept.
    if _has_arabic(text) and not re.search("[A-Za-z]", text) and code in _CODE_MESSAGES_EN:
        return _CODE_MESSAGES_EN[code]
    return text


def _localize(value):
    if isinstance(value, dict):
        return {key: _localize(item) for key, item in value.items()}
    if isinstance(value, (list, tuple)):
        return [_localize(item) for item in value]
    text = str(value)
    if any("\u0600" <= character <= "\u06ff" for character in text):
        return text
    code = getattr(value, "code", None)
    if code in _CODE_MESSAGES:
        return _CODE_MESSAGES[code]
    if text in _EXACT_MESSAGES:
        return _EXACT_MESSAGES[text]
    greater = re.fullmatch(
        r"Ensure this value is greater than or equal to ([0-9.]+)\.", text
    )
    if greater:
        return f"يجب أن تكون القيمة {greater.group(1)} أو أكبر."
    less = re.fullmatch(
        r"Ensure this value is less than or equal to ([0-9.]+)\.", text
    )
    if less:
        return f"يجب ألا تتجاوز القيمة {less.group(1)}."
    return text


def api_exception_handler(exc, context):
    response = drf_exception_handler(exc, context)
    if response is None:
        return None
    if isinstance(exc, Exception) and exc.__class__.__name__ == "Throttled":
        wait = response.data.get("wait")
        suffix = f" حاول مرة أخرى بعد {wait} ثانية." if wait else " حاول مرة أخرى لاحقًا."
        response.data = {
            "detail": "تم إرسال طلبات كثيرة في وقت قصير." + suffix
        }
        if is_english():
            suffix = f" Please try again in {wait} seconds." if wait else " Please try again later."
            response.data = {"detail": "Too many requests in a short time." + suffix}
    elif is_english():
        response.data = _localize_en(response.data)
    else:
        response.data = _localize(response.data)
    return response
