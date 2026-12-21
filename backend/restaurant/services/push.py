"""Web Push notifications (free, no phone number needed).

Customers who allow notifications on the order page hear about each status change;
staff devices hear about every new order. Sending happens after the database commit
and never breaks the request that triggered it.
"""
from __future__ import annotations

import base64
import json
import logging
from urllib.parse import urlparse

from django.conf import settings
from django.db import transaction
from django.utils import timezone

from ..models import Order, PushSubscription, RestaurantSettings
from .demo import is_demo_order

logger = logging.getLogger(__name__)

# The browsers' push services. Any other endpoint is refused, so the server can never be
# pointed at an arbitrary URL.
PUSH_HOSTS = (
    "fcm.googleapis.com",          # Chrome, Edge, Samsung, most Android browsers
    "push.services.mozilla.com",   # Firefox
    "push.apple.com",              # Safari / iPhone (installed app)
    "notify.windows.com",          # legacy Edge
)

CUSTOMER_MESSAGES = {
    "status_confirmed": ("طلبك اتأكد ✅", "المطبخ استلم طلبك #{code} وهيبدأ فيه حالًا."),
    "status_preparing": ("طلبك على النار 🔥", "بنجهّز طلبك #{code} دلوقتي."),
    "status_on_the_way": ("طلبك في الطريق 🛵", "الطيار خرج بطلبك #{code}، جهّز نفسك!"),
    "status_completed": ("بالهنا والشفا 😋", "طلبك #{code} اتسلّم. نستناك تاني!"),
    "status_cancelled": ("طلبك اتلغى", "طلبك #{code} اتلغى. لو محتاج مساعدة كلّمنا."),
    "kitchen_ready": ("طلبك جاهز للاستلام 🎉", "طلبك #{code} جاهز، تقدر تستلمه من الفرع دلوقتي."),
    "payment_paid": ("الدفع تم ✅", "استلمنا الدفع وطلبك #{code} اتأكد."),
    "payment_failed": ("الدفع ما تمّش", "الدفع لطلبك #{code} ما تمّش. تقدر تحاول تاني من صفحة الطلب."),
}
STAFF_EVENTS = {"created", "payment_paid"}
FINAL_EVENTS = {"status_completed", "status_cancelled"}


class PushError(Exception):
    pass


def is_configured() -> bool:
    return bool(settings.VAPID_PUBLIC_KEY and settings.VAPID_PRIVATE_KEY)


def endpoint_allowed(endpoint: str) -> bool:
    parsed = urlparse(endpoint or "")
    host = (parsed.hostname or "").lower()
    return parsed.scheme == "https" and any(host == h or host.endswith("." + h) for h in PUSH_HOSTS)


def generate_vapid_keys() -> tuple[str, str]:
    """(public, private) as base64url: the formats browsers and pywebpush expect."""
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec

    key = ec.generate_private_key(ec.SECP256R1())
    raw_private = key.private_numbers().private_value.to_bytes(32, "big")
    raw_public = key.public_key().public_bytes(
        serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint
    )
    encode = lambda data: base64.urlsafe_b64encode(data).rstrip(b"=").decode()  # noqa: E731
    return encode(raw_public), encode(raw_private)


def _subject() -> str:
    if settings.VAPID_SUBJECT:
        return settings.VAPID_SUBJECT
    return settings.PUBLIC_SITE_URL or "mailto:noreply@example.com"


def send(subscription: PushSubscription, payload: dict) -> bool:
    """Send one notification. Returns False (and forgets the device) when it is gone."""
    from py_vapid import Vapid02
    from pywebpush import WebPushException, webpush

    try:
        webpush(
            subscription_info={
                "endpoint": subscription.endpoint,
                "keys": {"p256dh": subscription.p256dh, "auth": subscription.auth},
            },
            data=json.dumps(payload, ensure_ascii=False),
            vapid_private_key=Vapid02.from_string(settings.VAPID_PRIVATE_KEY),
            vapid_claims={"sub": _subject()},
            ttl=60 * 60,
            headers={"Urgency": "high"},
            timeout=settings.PUSH_TIMEOUT_SECONDS,
        )
    except WebPushException as error:
        status = getattr(error.response, "status_code", None)
        if status in (404, 410):  # unsubscribed or expired: stop trying
            subscription.delete()
            return False
        _failed(subscription, error)
        return False
    except Exception as error:  # network trouble must never break ordering
        _failed(subscription, error)
        return False
    PushSubscription.objects.filter(pk=subscription.pk).update(last_sent_at=timezone.now(), failures=0)
    return True


def _failed(subscription: PushSubscription, error: Exception) -> None:
    logger.warning("Web push failed for subscription %s: %s", subscription.pk, error)
    failures = subscription.failures + 1
    if failures >= 5:
        subscription.delete()
    else:
        PushSubscription.objects.filter(pk=subscription.pk).update(failures=failures)


def _money(order: Order) -> str:
    currency = RestaurantSettings.get_solo().currency
    return f"{order.total:.0f} {'ج.م' if currency in ('EGP', 'ج.م') else currency}"


def messages_for(order: Order, event: str) -> list[tuple[PushSubscription, dict]]:
    out = []
    if event in CUSTOMER_MESSAGES:
        title, body = CUSTOMER_MESSAGES[event]
        payload = {
            "title": title,
            "body": body.format(code=order.code),
            "url": f"/order-success/{order.order_number}",
            "tag": f"order-{order.order_number}",
        }
        out += [(sub, payload) for sub in order.push_subscriptions.filter(audience="customer")]
    if event in STAFF_EVENTS and not (event == "created" and order.payment_method == "paymob"):
        kind = {"delivery": "توصيل", "dine_in": f"ترابيزة {order.table_label}"}.get(order.fulfillment_type, "استلام من الفرع")
        payload = {
            "title": f"طلب جديد #{order.code} 🔔",
            "body": f"{order.customer_name} · {_money(order)} · {kind}",
            "url": "/dashboard",
            "tag": f"new-order-{order.order_number}",
            "renotify": True,
        }
        out += [(sub, payload) for sub in staff_subscriptions()]
    return out


def staff_subscriptions(managers_only: bool = False):
    """Devices of staff accounts that are still active (a switched-off account hears nothing)."""
    from ..permissions import is_manager

    subs = PushSubscription.objects.filter(audience="staff", user__is_active=True, user__is_staff=True).select_related("user")
    return [sub for sub in subs if is_manager(sub.user)] if managers_only else list(subs)


def deliver(order_id: int, event: str) -> int:
    order = Order.objects.filter(pk=order_id).first()
    if order is None:
        return 0
    sent = sum(send(sub, payload) for sub, payload in messages_for(order, event))
    if event in FINAL_EVENTS:  # nothing more to say about this order
        order.push_subscriptions.filter(audience="customer").delete()
    return sent


def notify_order(order: Order, event: str) -> None:
    """Queue notifications for an order event; they go out once the transaction commits."""
    if not is_configured() or is_demo_order(order):
        return
    order_id = order.pk
    transaction.on_commit(lambda: _safe_deliver(order_id, event))


def _safe_deliver(order_id: int, event: str) -> None:
    try:
        deliver(order_id, event)
    except Exception:  # pragma: no cover - last line of defence
        logger.exception("Web push delivery crashed for order %s", order_id)
