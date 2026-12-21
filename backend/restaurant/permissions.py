"""Who can do what in the dashboard.

Three roles:
- manager (صاحب المطعم / مدير): everything, including money, menu, settings and staff.
- cashier (كاشير): orders, marking a dish sold out, and pausing new orders. No sales figures.
- kitchen (مطبخ): the kitchen screen only: what to cook, no prices or customer contacts.

Superusers are always managers. Other staff are managers in the "managers" group,
kitchen accounts in the "kitchen" group, otherwise cashiers.
"""
from __future__ import annotations

from rest_framework.permissions import BasePermission

MANAGERS_GROUP = "managers"
KITCHEN_GROUP = "kitchen"
ROLES = ("manager", "cashier", "kitchen")
DASHBOARD_ROLES = ("manager", "cashier")


def role_of(user) -> str | None:
    if not user or not user.is_authenticated or not user.is_active or not user.is_staff:
        return None
    if user.is_superuser:
        return "manager"
    # Cached per request object: the dashboard checks this on every call.
    cached = getattr(user, "_elhawy_role", None)
    if cached is None:
        groups = set(user.groups.filter(name__in=[MANAGERS_GROUP, KITCHEN_GROUP]).values_list("name", flat=True))
        cached = "manager" if MANAGERS_GROUP in groups else "kitchen" if KITCHEN_GROUP in groups else "cashier"
        user._elhawy_role = cached
    return cached


def is_manager(user) -> bool:
    return role_of(user) == "manager"


class IsStaffMember(BasePermission):
    message = "يلزم تسجيل الدخول بحساب موظف."

    def has_permission(self, request, view) -> bool:
        return role_of(request.user) in DASHBOARD_ROLES


class IsKitchenScreen(BasePermission):
    """The kitchen screen: kitchen accounts, cashiers and managers."""

    message = "يلزم تسجيل الدخول بحساب موظف."

    def has_permission(self, request, view) -> bool:
        return role_of(request.user) is not None


class IsManager(BasePermission):
    message = "الصفحة دي لصاحب المطعم أو المدير بس."

    def has_permission(self, request, view) -> bool:
        return is_manager(request.user)


class ManagerOrReadOnlyForStaff(BasePermission):
    """Any staff member may read; only managers may change."""

    message = IsManager.message

    def has_permission(self, request, view) -> bool:
        role = role_of(request.user)
        if role not in DASHBOARD_ROLES:
            return False
        return request.method in ("GET", "HEAD", "OPTIONS") or role == "manager"
