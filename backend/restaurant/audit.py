"""Writes dashboard changes to the activity log. Generic create/update/delete views get it
by mixing in ``AuditMixin`` and naming what they edit."""
from __future__ import annotations

from .services.activity import describe_changes, diff, record, snapshot


class AuditMixin:
    audit_type = ""        # ActivityLog.target_type, e.g. "product"
    audit_noun = ""        # Arabic noun for the log line, e.g. "صنف"

    def audit_label(self, obj) -> str:
        return getattr(obj, "name", None) or getattr(obj, "code", None) or str(obj)

    def audit_fields(self, serializer) -> list[str]:
        return [name for name, field in serializer.fields.items() if not field.read_only and name != "password"]

    def audit_extra(self, obj) -> dict:
        """Values that are not plain fields (e.g. a dish's choices), compared the same way."""
        return {}

    def created_summary(self, obj) -> str:
        return f"إضافة {self.audit_noun} «{self.audit_label(obj)}»"

    def updated_summary(self, obj, changes: dict) -> str:
        return f"تعديل {self.audit_noun} «{self.audit_label(obj)}»: {describe_changes(changes)}"

    def deleted_summary(self, label: str, outcome: str) -> str:
        if outcome == "hidden":
            return f"إيقاف {self.audit_noun} «{label}» (كان اتستخدم قبل كده، فاتقفل بدل ما يتمسح)"
        return f"مسح {self.audit_noun} «{label}»"

    # --- hooks -------------------------------------------------------------------------
    def perform_create(self, serializer):
        super().perform_create(serializer)
        obj = serializer.instance
        record(self.request.user, f"{self.audit_type}.create", self.audit_type, self.created_summary(obj),
               target=obj, label=self.audit_label(obj))

    def perform_update(self, serializer):
        obj = serializer.instance
        fields = [f for f in self.audit_fields(serializer) if f in serializer.validated_data or f in self.request.data]
        before = {**snapshot(obj, fields), **self.audit_extra(obj)}
        super().perform_update(serializer)
        obj = serializer.instance
        changes = diff(before, {**snapshot(obj, fields), **self.audit_extra(obj)})
        if changes:
            record(self.request.user, f"{self.audit_type}.update", self.audit_type,
                   self.updated_summary(obj, changes), target=obj, label=self.audit_label(obj), changes=changes)

    def perform_destroy(self, instance):
        label, pk = self.audit_label(instance), instance.pk
        outcome = self.audit_destroy(instance)
        record(self.request.user, f"{self.audit_type}.{'hide' if outcome == 'hidden' else 'delete'}",
               self.audit_type, self.deleted_summary(label, outcome), target_id=pk, label=label)

    def audit_destroy(self, instance) -> str:
        """Delete (or deactivate) the object; return "deleted" or "hidden"."""
        instance.delete()
        return "deleted"
