from __future__ import annotations

import hashlib
import hmac
import json
import logging
import urllib.error
import urllib.request
import uuid
from decimal import Decimal
from urllib.parse import quote, urlencode

from django.conf import settings
from django.db import transaction

from ..models import Order, OrderStatusEvent, PaymentAttempt, PaymentEvent, RestaurantSettings
from ..validators import quantize_money
from .whatsapp import enqueue_order_notifications

logger = logging.getLogger(__name__)


class PaymobError(RuntimeError):
    def __init__(self, message: str, status_code: int = 503):
        super().__init__(message)
        self.status_code = status_code


HMAC_FIELDS = (
    "amount_cents",
    "created_at",
    "currency",
    "error_occured",
    "has_parent_transaction",
    "id",
    "integration_id",
    "is_3d_secure",
    "is_auth",
    "is_capture",
    "is_refunded",
    "is_standalone_payment",
    "is_voided",
    "order.id",
    "owner",
    "pending",
    "source_data.pan",
    "source_data.sub_type",
    "source_data.type",
    "success",
)


def _cents(amount: Decimal) -> int:
    return int(quantize_money(amount) * 100)


def _nested(data: dict, path: str):
    current = data
    for key in path.split("."):
        if not isinstance(current, dict):
            return None
        current = current.get(key)
    return current


def _hmac_value(value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    return "" if value is None else str(value)


def calculate_hmac(obj: dict) -> str:
    concatenated = "".join(_hmac_value(_nested(obj, field)) for field in HMAC_FIELDS)
    return hmac.new(
        settings.PAYMOB_HMAC_SECRET.encode("utf-8"),
        concatenated.encode("utf-8"),
        hashlib.sha512,
    ).hexdigest()


def verify_hmac(obj: dict, provided: str) -> bool:
    if not provided or not settings.PAYMOB_HMAC_SECRET:
        return False
    return hmac.compare_digest(calculate_hmac(obj), provided.strip().lower())


def _request_json(url: str, *, payload: dict | None = None, headers: dict | None = None, method: str = "GET") -> dict:
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    request = urllib.request.Request(url, data=data, headers=headers or {}, method=method)
    try:
        with urllib.request.urlopen(request, timeout=settings.PAYMOB_TIMEOUT_SECONDS) as response:
            parsed = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        logger.warning("Paymob HTTP %s for %s", exc.code, url.split("?")[0])
        raise PaymobError("بوابة الدفع رفضت الطلب مؤقتًا.", 502) from exc
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise PaymobError("بوابة الدفع غير متاحة مؤقتًا.", 503) from exc
    if not isinstance(parsed, dict):
        raise PaymobError("استجابة بوابة الدفع غير صالحة.", 502)
    return parsed


def _integration_ids() -> list[int]:
    raw = [settings.PAYMOB_CARD_INTEGRATION_ID]
    if settings.PAYMOB_WALLET_INTEGRATION_ID:
        raw.append(settings.PAYMOB_WALLET_INTEGRATION_ID)
    try:
        return [int(value) for value in raw if value]
    except ValueError as exc:
        raise PaymobError("إعدادات وسائل الدفع في Paymob غير صالحة.", 503) from exc


def _auth_token() -> str:
    data = _request_json(
        f"{settings.PAYMOB_BASE_URL}/api/auth/tokens",
        payload={"api_key": settings.PAYMOB_API_KEY},
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    token = str(data.get("token") or "")
    if not token:
        raise PaymobError("تعذر الحصول على رمز التحقق من Paymob.", 502)
    return token


def inquire_transaction(transaction_id: str) -> dict:
    token = _auth_token()
    url = (
        f"{settings.PAYMOB_BASE_URL}/api/acceptance/transactions/"
        f"{quote(transaction_id)}?{urlencode({'token': token})}"
    )
    return _request_json(url)


def create_checkout(order: Order) -> tuple[PaymentAttempt, str]:
    if not settings.PAYMOB_ENABLED:
        raise PaymobError("الدفع أونلاين غير مفعّل حاليًا.", 503)
    if order.payment_method != "paymob":
        raise PaymobError("هذا الطلب لا يستخدم الدفع أونلاين.", 400)
    if order.status == "cancelled":
        raise PaymobError("لا يمكن الدفع لطلب ملغي.", 400)
    if order.payment_status in {"paid", "refunded"}:
        raise PaymobError("تمت تسوية الدفع لهذا الطلب بالفعل.", 400)

    amount = quantize_money(order.total)
    currency = RestaurantSettings.get_solo().currency
    # One line for the whole order, so the items always add up to the charged amount
    # (which already includes delivery and any coupon discount).
    if not order.items.exists():
        raise PaymobError("لا توجد أصناف في هذا الطلب.", 400)
    items = [{"name": f"طلب الحاوي #{order.code}"[:120], "amount": _cents(amount), "quantity": 1}]

    name_parts = order.customer_name.split(maxsplit=1)
    first_name = name_parts[0]
    last_name = name_parts[1] if len(name_parts) > 1 else "NA"
    address = order.address.strip() or "NA"
    area = order.area.strip() or "Cairo"
    payload = {
        "amount": _cents(amount),
        "currency": currency,
        "payment_methods": _integration_ids(),
        "items": items,
        "billing_data": {
            "first_name": first_name,
            "last_name": last_name,
            "phone_number": order.phone,
            "email": order.email or "NA",
            "apartment": "NA",
            "floor": "NA",
            "street": address,
            "building": "NA",
            "shipping_method": "NA",
            "postal_code": "NA",
            "city": area,
            "country": "EG",
            "state": area,
        },
        "special_reference": str(order.order_number),
        "extras": {"order_number": str(order.order_number)},
        "notification_url": f"{settings.BACKEND_BASE_URL}/api/payments/paymob/webhook/",
        "redirection_url": (
            f"{settings.FRONTEND_BASE_URL}/order-success/"
            f"{quote(str(order.order_number))}"
        ),
    }
    data = _request_json(
        f"{settings.PAYMOB_BASE_URL}/v1/intention/",
        payload=payload,
        headers={
            "Authorization": f"Token {settings.PAYMOB_SECRET_KEY}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    intention_id = str(data.get("id") or "")
    client_secret = str(data.get("client_secret") or "")
    if not intention_id or not client_secret:
        raise PaymobError("استجابة بوابة الدفع غير مكتملة.", 502)

    attempt = PaymentAttempt.objects.create(
        order=order,
        intention_id=intention_id,
        amount=amount,
        currency=currency,
    )
    checkout_url = (
        f"{settings.PAYMOB_CHECKOUT_BASE_URL}?"
        f"{urlencode({'publicKey': settings.PAYMOB_PUBLIC_KEY, 'clientSecret': client_secret})}"
    )
    return attempt, checkout_url


def _event_type(obj: dict) -> str:
    if obj.get("is_refunded") is True:
        return "refunded"
    if obj.get("is_voided") is True:
        return "voided"
    if obj.get("success") is True and obj.get("pending") is not True:
        return "paid"
    if obj.get("pending") is True:
        return "pending"
    return "failed"


def process_webhook(payload: dict, provided_hmac: str) -> dict[str, bool]:
    if not settings.PAYMOB_ENABLED:
        raise PaymobError("الدفع أونلاين غير مفعّل حاليًا.", 503)
    if not isinstance(payload, dict) or payload.get("type") != "TRANSACTION":
        raise PaymobError("نوع حدث الدفع غير مدعوم.", 400)
    obj = payload.get("obj")
    if not isinstance(obj, dict):
        raise PaymobError("بيانات حدث الدفع غير صالحة.", 400)
    if not verify_hmac(obj, provided_hmac):
        raise PaymobError("توقيع حدث الدفع غير صحيح.", 401)

    transaction_id = str(obj.get("id") or "")
    if not transaction_id:
        raise PaymobError("معرّف عملية الدفع مطلوب.", 400)
    try:
        amount_cents = int(obj.get("amount_cents"))
    except (TypeError, ValueError) as exc:
        raise PaymobError("مبلغ عملية الدفع غير صالح.", 400) from exc
    currency = str(obj.get("currency") or "")
    event_type = _event_type(obj)
    intention_id = str(_nested(obj, "payment_key_claims.next_payment_intention") or "")
    merchant_order_id = str(_nested(obj, "order.merchant_order_id") or "")
    integration_id = str(obj.get("integration_id") or "")
    allowed_integrations = {str(value) for value in _integration_ids()}
    if integration_id and integration_id not in allowed_integrations:
        raise PaymobError("وسيلة الدفع لا تخص هذا المتجر.", 400)

    if event_type == "paid":
        verified = inquire_transaction(transaction_id)
        if verified.get("success") is not True or verified.get("pending") is True:
            raise PaymobError("تعذر التحقق من نجاح الدفع.", 502)
        if int(verified.get("amount_cents", -1)) != amount_cents or str(verified.get("currency") or "") != currency:
            raise PaymobError("بيانات عملية الدفع لا تطابق الطلب.", 400)

    dedupe_key = hashlib.sha256(
        f"paymob:{transaction_id}:{event_type}".encode("utf-8")
    ).hexdigest()

    with transaction.atomic():
        attempt = None
        if intention_id:
            attempt = (
                PaymentAttempt.objects.select_for_update()
                .filter(intention_id=intention_id)
                .first()
            )
        if attempt is None and merchant_order_id:
            try:
                order_number = uuid.UUID(merchant_order_id)
            except ValueError as exc:
                raise PaymobError("مرجع الطلب غير صالح.", 400) from exc
            attempt = (
                PaymentAttempt.objects.select_for_update()
                .filter(order__order_number=order_number)
                .order_by("-created_at")
                .first()
            )
        if attempt is None:
            raise PaymobError("محاولة الدفع غير موجودة.", 404)

        order = Order.objects.select_for_update().get(pk=attempt.order_id)
        if merchant_order_id and merchant_order_id != str(order.order_number):
            raise PaymobError("مرجع الطلب لا يطابق محاولة الدفع.", 400)
        if amount_cents != _cents(attempt.amount) or currency != attempt.currency:
            raise PaymobError("مبلغ عملية الدفع لا يطابق الطلب.", 400)

        _, created = PaymentEvent.objects.get_or_create(
            dedupe_key=dedupe_key,
            defaults={
                "attempt": attempt,
                "transaction_id": transaction_id,
                "event_type": event_type,
                "amount": attempt.amount,
                "currency": currency,
                "success": event_type == "paid",
                "details": obj,
            },
        )
        if not created:
            return {"duplicate": True}

        if event_type == "paid":
            attempt.status = "paid"
            attempt.transaction_id = transaction_id
            attempt.error_code = ""
            attempt.save(update_fields=["status", "transaction_id", "error_code", "updated_at"])
            if order.payment_status != "refunded":
                order.payment_status = "paid"
            if order.status == "pending":
                order.status = "confirmed"
                OrderStatusEvent.objects.create(order=order, status="confirmed")
            order.save(update_fields=["payment_status", "status", "updated_at"])
            enqueue_order_notifications(
                order, "payment_paid", status_label=order.get_status_display()
            )
        elif event_type == "refunded":
            attempt.status = "refunded"
            attempt.transaction_id = transaction_id
            attempt.save(update_fields=["status", "transaction_id", "updated_at"])
            if order.payment_status == "paid":
                order.payment_status = "refunded"
                order.save(update_fields=["payment_status", "updated_at"])
            enqueue_order_notifications(
                order, "payment_refunded", status_label=order.get_payment_status_display()
            )
        elif event_type in {"failed", "voided"}:
            if attempt.status not in {"paid", "refunded"} and order.payment_status not in {"paid", "refunded"}:
                attempt.status = "failed"
                attempt.transaction_id = transaction_id
                attempt.error_code = str(_nested(obj, "data.txn_response_code") or "")[:40]
                attempt.save(update_fields=["status", "transaction_id", "error_code", "updated_at"])
                order.payment_status = "failed"
                order.save(update_fields=["payment_status", "updated_at"])
                enqueue_order_notifications(
                    order, "payment_failed", status_label=order.get_payment_status_display()
                )
        elif not attempt.transaction_id:
            attempt.transaction_id = transaction_id
            attempt.save(update_fields=["transaction_id", "updated_at"])

    return {"duplicate": False}