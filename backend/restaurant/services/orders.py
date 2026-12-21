from __future__ import annotations

from django.db import transaction

from ..models import Order, OrderStatusEvent
from .whatsapp import enqueue_order_notifications

ALLOWED_TRANSITIONS = {
    "pending": {"confirmed", "completed", "cancelled"},
    "confirmed": {"preparing", "completed", "cancelled"},
    "preparing": {"on_the_way", "completed", "cancelled"},
    "on_the_way": {"completed", "cancelled"},
    "completed": set(),
    "cancelled": set(),
}


@transaction.atomic
def transition_order_status(order: Order, new_status: str) -> bool:
    locked = Order.objects.select_for_update().get(pk=order.pk)
    if new_status not in dict(Order.STATUS_CHOICES):
        raise ValueError("Invalid order status.")
    if locked.status == new_status:
        return False
    if new_status not in ALLOWED_TRANSITIONS[locked.status]:
        raise ValueError("This order status transition is not allowed.")
    if (
        locked.payment_method == "paymob"
        and locked.payment_status != "paid"
        and new_status != "cancelled"
    ):
        raise ValueError("Online orders must be paid before preparation.")

    locked.status = new_status
    locked.save(update_fields=["status", "updated_at"])
    OrderStatusEvent.objects.create(order=locked, status=new_status)
    enqueue_order_notifications(
        locked,
        f"status_{new_status}",
        status_label=locked.get_status_display(),
    )
    return True
