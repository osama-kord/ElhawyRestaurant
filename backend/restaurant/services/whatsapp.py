from __future__ import annotations

import hashlib
import json
import logging
import urllib.error
import urllib.request
from datetime import timedelta

from django.conf import settings
from django.db.models import F
from django.utils import timezone

from ..models import Order, RestaurantSettings, WhatsAppNotification
from ..validators import normalize_phone
from .demo import is_demo_order
from .push import notify_order

logger = logging.getLogger(__name__)


class WhatsAppError(RuntimeError):
    def __init__(self, message: str, code: int | None = None):
        super().__init__(message)
        self.code = code


TERMINAL_ERROR_CODES = {131026, 131050, 132000, 132001, 132015}


def is_configured() -> bool:
    return bool(
        settings.WHATSAPP_ENABLED
        and settings.WHATSAPP_ACCESS_TOKEN
        and settings.WHATSAPP_PHONE_NUMBER_ID
        and settings.WHATSAPP_CUSTOMER_TEMPLATE
    )


def to_e164(value: str) -> str:
    number = normalize_phone(value).lstrip("+")
    if number.startswith("00"):
        number = number[2:]
    if number.startswith("0"):
        number = f"20{number[1:]}"
    if not 8 <= len(number) <= 15 or not number.isdigit():
        return ""
    return f"+{number}"


def _dedupe_key(order_id: int, event: str, audience: str, recipient: str = "") -> str:
    source = f"{order_id}:{event}:{audience}:{recipient}".encode()
    return hashlib.sha256(source).hexdigest()


def _queue(
    order: Order,
    event: str,
    audience: str,
    recipient: str,
    template_name: str,
    parameters: list[str],
) -> WhatsAppNotification | None:
    if not recipient or not template_name:
        return None
    notification, _ = WhatsAppNotification.objects.get_or_create(
        dedupe_key=_dedupe_key(order.pk, event, audience, recipient),
        defaults={
            "order": order,
            "audience": audience,
            "recipient": recipient,
            "template_name": template_name,
            "language_code": settings.WHATSAPP_TEMPLATE_LANGUAGE,
            "parameters": parameters,
        },
    )
    return notification


def enqueue_order_notifications(
    order: Order, event: str, status_label: str | None = None
) -> list[WhatsAppNotification]:
    # Free browser notifications ride on the same events (see services/push.py).
    notify_order(order, event)
    if not is_configured() or is_demo_order(order):
        return []

    currency = RestaurantSettings.get_solo().currency
    total = f"{order.total:.2f} {currency}"
    label = status_label or order.get_status_display()
    queued: list[WhatsAppNotification] = []

    customer = _queue(
        order,
        event,
        "customer",
        to_e164(order.phone),
        settings.WHATSAPP_CUSTOMER_TEMPLATE,
        [str(order.order_number), label, total],
    )
    if customer:
        queued.append(customer)

    if event not in {"payment_failed"} and settings.WHATSAPP_ADMIN_RECIPIENTS:
        for raw_recipient in settings.WHATSAPP_ADMIN_RECIPIENTS:
            admin = _queue(
                order,
                event,
                "admin",
                to_e164(raw_recipient),
                settings.WHATSAPP_ADMIN_TEMPLATE,
                [
                    str(order.order_number),
                    order.customer_name,
                    order.phone,
                    total,
                    order.get_fulfillment_type_display(),
                ],
            )
            if admin:
                queued.append(admin)
    return queued


def send_template(notification: WhatsAppNotification) -> str:
    if not is_configured():
        raise WhatsAppError("WhatsApp Cloud API is not configured.")

    url = (
        f"{settings.WHATSAPP_BASE_URL}/{settings.WHATSAPP_API_VERSION}/"
        f"{settings.WHATSAPP_PHONE_NUMBER_ID}/messages"
    )
    payload = {
        "messaging_product": "whatsapp",
        "recipient_type": "individual",
        "to": notification.recipient,
        "type": "template",
        "template": {
            "name": notification.template_name,
            "language": {"code": notification.language_code},
            "components": [
                {
                    "type": "body",
                    "parameters": [
                        {"type": "text", "text": str(value)}
                        for value in notification.parameters
                    ],
                }
            ],
        },
    }
    request = urllib.request.Request(
        url,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {settings.WHATSAPP_ACCESS_TOKEN}",
            "Content-Type": "application/json",
        },
        method="POST",
    )
    try:
        with urllib.request.urlopen(request, timeout=settings.WHATSAPP_TIMEOUT_SECONDS) as response:
            data = json.loads(response.read().decode("utf-8"))
    except urllib.error.HTTPError as exc:
        code = None
        try:
            error = json.loads(exc.read().decode("utf-8"))
            details = error.get("error", {})
            message = details.get("message", "WhatsApp API rejected the message.")
            code = details.get("code")
        except Exception:
            message = "WhatsApp API rejected the message."
        raise WhatsAppError(str(message)[:300], code=code) from exc
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
        raise WhatsAppError("WhatsApp API is temporarily unavailable.") from exc

    message_id = str(data.get("messages", [{}])[0].get("id", ""))
    if not message_id:
        raise WhatsAppError("WhatsApp API did not return a message ID.")
    return message_id


def send_pending_notifications(limit: int = 25) -> dict[str, int]:
    if not is_configured():
        return {"sent": 0, "failed": 0, "pending": 0}

    now = timezone.now()
    stale_before = now - timedelta(seconds=settings.WHATSAPP_TIMEOUT_SECONDS * 3)
    WhatsAppNotification.objects.filter(
        status="sending", updated_at__lt=stale_before
    ).update(status="pending", updated_at=now)

    due = list(
        WhatsAppNotification.objects.filter(
            status="pending", next_attempt_at__lte=now
        ).order_by("next_attempt_at")[:limit]
    )
    result = {"sent": 0, "failed": 0, "pending": 0}
    for notification in due:
        claimed = WhatsAppNotification.objects.filter(
            pk=notification.pk, status="pending"
        ).update(
            status="sending",
            attempts=F("attempts") + 1,
            updated_at=now,
        )
        if not claimed:
            continue
        notification.refresh_from_db()
        try:
            message_id = send_template(notification)
        except WhatsAppError as exc:
            logger.warning("WhatsApp notification %s failed: %s", notification.pk, exc)
            if exc.code in TERMINAL_ERROR_CODES or notification.attempts >= settings.WHATSAPP_MAX_ATTEMPTS:
                WhatsAppNotification.objects.filter(pk=notification.pk).update(
                    status="failed",
                    last_error=str(exc)[:300],
                    updated_at=timezone.now(),
                )
                result["failed"] += 1
            else:
                delay = min(30 * (2 ** (notification.attempts - 1)), 3600)
                WhatsAppNotification.objects.filter(pk=notification.pk).update(
                    status="pending",
                    last_error=str(exc)[:300],
                    next_attempt_at=timezone.now() + timedelta(seconds=delay),
                    updated_at=timezone.now(),
                )
                result["pending"] += 1
        else:
            sent_at = timezone.now()
            WhatsAppNotification.objects.filter(pk=notification.pk).update(
                status="sent",
                provider_message_id=message_id[:120],
                last_error="",
                sent_at=sent_at,
                updated_at=sent_at,
            )
            result["sent"] += 1
    return result
