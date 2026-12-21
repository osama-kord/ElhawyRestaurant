"""Sample orders for showing the site to a client.

Demo orders are marked by their idempotency key, so they can be removed in one step
(``manage.py prepare_demo --clear``) and never trigger customer notifications.
"""
from __future__ import annotations

DEMO_KEY_PREFIX = "demo-"


def is_demo_order(order) -> bool:
    return (order.idempotency_key or "").startswith(DEMO_KEY_PREFIX)
