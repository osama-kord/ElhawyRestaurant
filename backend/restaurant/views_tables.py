"""Tables with QR codes: customers scan, see the menu and order to that table."""
from __future__ import annotations

from datetime import timedelta

from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .audit import AuditMixin
from .models import Branch, DiningTable, TableCall, new_table_token
from .services import table_calls
from .services.activity import actor_label, record
from .views import PublicReadThrottle
from .views_manage import ManageAuthMixin, ManagerAuthMixin
from .i18n import lt, t

MAX_BULK = 100

class TableLookupView(APIView):
    """What a scanned QR code points at. Unknown or switched-off tables are a 404."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [PublicReadThrottle]
    throttle_scope = "read"

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request, token: str):
        table = (
            DiningTable.objects.select_related("branch")
            .filter(token=token, is_active=True, branch__is_active=True).first()
        )
        if table is None:
            return Response(
                {"detail": t("الكود ده مش شغال. اسأل الجرسون عن كود الترابيزة.", "This code isn't working. Ask the waiter for your table code.")},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response({
            "token": table.token, "label": table.label,
            "branch": table.branch_id, "branch_name": table.branch.name,
            "branch_name_en": table.branch.name_en,
        })

class ManageTableSerializer(serializers.ModelSerializer):
    branch_name = serializers.CharField(source="branch.name", read_only=True)
    order_count = serializers.IntegerField(read_only=True, default=0)
    label = serializers.CharField(
        max_length=30, error_messages={"blank": "اكتب رقم أو اسم الترابيزة.", "required": "اكتب رقم أو اسم الترابيزة."},
    )

    class Meta:
        model = DiningTable
        fields = ["id", "branch", "branch_name", "label", "token", "is_active", "order_count", "created_at"]
        read_only_fields = ["token", "created_at"]
        validators = []  # the unique pair gets a friendlier message below

    def validate_label(self, value: str) -> str:
        return value.strip()

    def validate(self, attrs):
        branch = attrs.get("branch") or getattr(self.instance, "branch", None)
        label = attrs.get("label", getattr(self.instance, "label", ""))
        clash = DiningTable.objects.filter(branch=branch, label=label)
        if self.instance:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError({"label": f"فيه ترابيزة اسمها «{label}» في الفرع ده."})
        return attrs

def _tables():
    return DiningTable.objects.select_related("branch").annotate(order_count=Count("orders"))

class TableAudit(AuditMixin):
    audit_type = "table"
    audit_noun = "ترابيزة"

    def audit_label(self, obj) -> str:
        return f"{obj.label} — {obj.branch.name}"

class ManageTableListView(TableAudit, ManagerAuthMixin, generics.ListCreateAPIView):
    serializer_class = ManageTableSerializer
    pagination_class = None

    def get_queryset(self):
        tables = _tables()
        branch = self.request.query_params.get("branch")
        return tables.filter(branch_id=branch) if branch and branch.isdigit() else tables

class ManageTableDetailView(TableAudit, ManagerAuthMixin, generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ManageTableSerializer

    def get_queryset(self):
        return _tables()

class ManageTableBulkView(ManagerAuthMixin, APIView):
    """Add tables numbered from → to in one go (e.g. 1 to 20); existing numbers are skipped."""

    @extend_schema(request=OpenApiTypes.OBJECT, responses={201: OpenApiTypes.OBJECT})
    def post(self, request):
        branch = Branch.objects.filter(pk=request.data.get("branch")).first()
        if branch is None:
            return Response({"branch": ["اختار الفرع."]}, status=status.HTTP_400_BAD_REQUEST)
        try:
            first, last = int(request.data.get("start", 1)), int(request.data.get("end", 0))
        except (TypeError, ValueError):
            return Response({"end": ["اكتب أرقام صحيحة."]}, status=status.HTTP_400_BAD_REQUEST)
        prefix = str(request.data.get("prefix", "")).strip()[:20]
        if first < 1 or last < first:
            return Response({"end": ["آخر رقم لازم يكون أكبر من أول رقم."]}, status=status.HTTP_400_BAD_REQUEST)
        if last - first + 1 > MAX_BULK:
            return Response({"end": [f"أقصى عدد في المرة {MAX_BULK} ترابيزة."]}, status=status.HTTP_400_BAD_REQUEST)
        labels = [f"{prefix} {n}".strip() for n in range(first, last + 1)]
        existing = set(DiningTable.objects.filter(branch=branch, label__in=labels).values_list("label", flat=True))
        new = [DiningTable(branch=branch, label=label) for label in labels if label not in existing]
        DiningTable.objects.bulk_create(new)
        if new:
            record(request.user, "table.create", "table",
                   f"إضافة {len(new)} ترابيزة في «{branch.name}» ({new[0].label} لـ {new[-1].label})",
                   target_id=branch.pk, label=branch.name)
        return Response({"created": len(new), "skipped": len(existing)}, status=status.HTTP_201_CREATED)

class ManageTableRotateView(ManagerAuthMixin, APIView):
    """New secret for one table: its old printed QR code stops working."""

    @extend_schema(request=None, responses={200: ManageTableSerializer})
    def post(self, request, pk: int):
        table = generics.get_object_or_404(DiningTable.objects.select_related("branch"), pk=pk)
        table.token = new_table_token()
        table.save(update_fields=["token"])
        record(request.user, "table.rotate", "table",
               f"تغيير كود ترابيزة «{table.label} — {table.branch.name}» (الكود القديم بطّل يشتغل)",
               target=table, label=table.label)
        return Response(ManageTableSerializer(_tables().get(pk=pk)).data)


# --- Calling the waiter / asking for the bill ------------------------------------------

class TableCallThrottle(ScopedRateThrottle):
    scope = "table_call"


class TableCallSerializer(serializers.ModelSerializer):
    class Meta:
        model = TableCall
        fields = ["id", "kind", "payment", "status", "bill_total", "bill_orders", "created_at", "seen_at", "done_at"]


class StaffTableCallSerializer(TableCallSerializer):
    table_label = serializers.CharField(source="table.label", read_only=True)
    branch = serializers.IntegerField(source="table.branch_id", read_only=True)
    branch_name = serializers.CharField(source="table.branch.name", read_only=True)
    handled_by_name = serializers.SerializerMethodField()

    class Meta(TableCallSerializer.Meta):
        fields = TableCallSerializer.Meta.fields + ["table_label", "branch", "branch_name", "handled_by_name"]

    def get_handled_by_name(self, obj) -> str:
        return actor_label(obj.handled_by) if obj.handled_by else ""


def _active_table(token: str):
    return (
        DiningTable.objects.select_related("branch")
        .filter(token=token, is_active=True, branch__is_active=True).first()
    )


DEAD_CODE = {"detail": lt("الكود ده مش شغال. اسأل الجرسون عن كود الترابيزة.", "This code isn't working. Ask the waiter for your table code.")}
RECENT_DONE = timedelta(minutes=3)


class TableCallsView(APIView):
    """The customer's side: what is waiting at this table, and pressing the buttons."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [ScopedRateThrottle]

    @property
    def throttle_scope(self) -> str:  # pressing is rationed, looking is not
        return "table_call" if self.request.method == "POST" else "read"

    @extend_schema(responses={200: OpenApiTypes.OBJECT})
    def get(self, request, token: str):
        table = _active_table(token)
        if table is None:
            return Response(DEAD_CODE, status=status.HTTP_404_NOT_FOUND)
        return Response(self._state(table))

    @extend_schema(request=OpenApiTypes.OBJECT, responses={201: OpenApiTypes.OBJECT})
    def post(self, request, token: str):
        table = _active_table(token)
        if table is None:
            return Response(DEAD_CODE, status=status.HTTP_404_NOT_FOUND)
        kind = request.data.get("kind")
        if kind not in dict(TableCall.KIND_CHOICES):
            return Response({"kind": [t("اختار: الجرسون ولا الحساب.", "Choose: the waiter or the bill.")]}, status=status.HTTP_400_BAD_REQUEST)
        payment = request.data.get("payment") or ""
        if payment not in ("", "cash", "card"):
            return Response({"payment": [t("طريقة الدفع: كاش أو كارت.", "Payment: cash or card.")]}, status=status.HTTP_400_BAD_REQUEST)
        _, created = table_calls.create_call(table, kind, payment)
        return Response(self._state(table), status=status.HTTP_201_CREATED if created else status.HTTP_200_OK)

    def _state(self, table) -> dict:
        recent = timezone.now() - RECENT_DONE
        calls = table.calls.filter(
            Q(pk__in=table_calls.active_calls(table)) | Q(status="done", done_at__gte=recent)
        )
        total, count = table_calls.bill_for(table)
        return {
            "calls": TableCallSerializer(calls, many=True).data,
            "bill": {"total": total, "orders": count},
        }


class TableCallCancelView(APIView):
    """The customer changed their mind before anyone came."""

    permission_classes = [AllowAny]
    authentication_classes = []
    throttle_classes = [TableCallThrottle]
    throttle_scope = "table_call"

    @extend_schema(request=None, responses={204: None})
    def delete(self, request, token: str, pk: int):
        table = _active_table(token)
        if table is None:
            return Response(DEAD_CODE, status=status.HTTP_404_NOT_FOUND)
        table.calls.filter(pk=pk, status="open").update(status="cancelled", done_at=timezone.now())
        return Response(status=status.HTTP_204_NO_CONTENT)


class ManageTableCallListView(ManageAuthMixin, generics.ListAPIView):
    """Tables waiting for someone, oldest first. Cashiers and managers both answer them."""

    serializer_class = StaffTableCallSerializer
    pagination_class = None

    def get_queryset(self):
        return table_calls.active_calls().select_related("table__branch", "handled_by")


class ManageTableCallActionView(ManageAuthMixin, APIView):
    """"I'm coming" (seen) or "done". Settling a bill is written in the activity log."""

    @extend_schema(request=OpenApiTypes.OBJECT, responses={200: StaffTableCallSerializer})
    def post(self, request, pk: int):
        action = request.data.get("action")
        if action not in ("seen", "done"):
            return Response({"action": ["الإجراء: seen أو done."]}, status=status.HTTP_400_BAD_REQUEST)
        with transaction.atomic():
            call = generics.get_object_or_404(
                TableCall.objects.select_for_update().select_related("table__branch"), pk=pk,
            )
            if call.status not in TableCall.ACTIVE:
                return Response({"detail": "النداء ده اتقفل خلاص."}, status=status.HTTP_409_CONFLICT)
            now = timezone.now()
            call.handled_by = request.user
            if action == "seen":
                call.status, call.seen_at = "seen", call.seen_at or now
            else:
                call.status, call.done_at = "done", now
                call.seen_at = call.seen_at or now
            call.save()
        if action == "done" and call.kind == "bill":
            amount = f" ({table_calls.money(call.bill_total)})" if call.bill_orders else ""
            pay = f" · {call.get_payment_display()}" if call.payment else ""
            record(request.user, "table.bill", "table",
                   f"قفل حساب ترابيزة «{call.table.label} — {call.table.branch.name}»{amount}{pay}",
                   target=call.table, label=call.table.label)
        return Response(StaffTableCallSerializer(call).data)
