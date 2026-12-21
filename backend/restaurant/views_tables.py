"""Tables with QR codes: customers scan, see the menu and order to that table."""
from __future__ import annotations

from django.db.models import Count
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import extend_schema
from rest_framework import generics, serializers, status
from rest_framework.permissions import AllowAny
from rest_framework.response import Response
from rest_framework.views import APIView

from .audit import AuditMixin
from .models import Branch, DiningTable, new_table_token
from .services.activity import record
from .views import PublicReadThrottle
from .views_manage import ManagerAuthMixin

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
                {"detail": "الكود ده مش شغال. اسأل الجرسون عن كود الترابيزة."},
                status=status.HTTP_404_NOT_FOUND,
            )
        return Response({
            "token": table.token, "label": table.label,
            "branch": table.branch_id, "branch_name": table.branch.name,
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
