"""Who can do what in the dashboard.

Two roles:
- manager (صاحب المطعم / مدير): everything, including money, menu, settings and staff.
- cashier (كاشير): orders, marking a dish sold out, and pausing new orders. No sales figures.

Superusers are always managers. Other staff are managers when they are in the
"managers" group, otherwise cashiers.
"""
from __future__ import annotations

from rest_framework.permissions import BasePermission

MANAGERS_GROUP = "managers"
ROLES = ("manager", "cashier")


def role_of(user) -> str | None:
    if not user or not user.is_authenticated or not user.is_active or not user.is_staff:
        return None
    if user.is_superuser:
        return "manager"
    # Cached per request object: the dashboard checks this on every call.
    cached = getattr(user, "_elhawy_role", None)
    if cached is None:
        cached = "manager" if user.groups.filter(name=MANAGERS_GROUP).exists() else "cashier"
        user._elhawy_role = cached
    return cached


def is_manager(user) -> bool:
    return role_of(user) == "manager"


class IsStaffMember(BasePermission):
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
        if role is None:
            return False
        return request.method in ("GET", "HEAD", "OPTIONS") or role == "manager"
