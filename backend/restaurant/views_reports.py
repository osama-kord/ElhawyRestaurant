"""Owner-only views: the activity log, the end-of-day summary and the Excel export."""
from __future__ import annotations

from datetime import date, datetime, timedelta

from django.db.models import Q
from django.http import HttpResponse
from django.utils import timezone
from drf_spectacular.types import OpenApiTypes
from drf_spectacular.utils import OpenApiParameter, extend_schema
from rest_framework import generics, serializers, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import ActivityLog, PushSubscription
from .services import push, reports
from .services.activity import FIELD_LABELS, record
from .views_manage import ManagePagination, ManagerAuthMixin


class ActivityPagination(ManagePagination):
    page_size = 40


class ActivitySerializer(serializers.ModelSerializer):
    changes = serializers.SerializerMethodField()
    target_type_label = serializers.CharField(source="get_target_type_display", read_only=True)

    class Meta:
        model = ActivityLog
        fields = ["id", "created_at", "actor", "actor_name", "action", "target_type", "target_type_label",
                  "target_id", "target_label", "summary", "changes"]

    def get_changes(self, obj) -> list[dict]:
        return [
            {"field": field, "label": FIELD_LABELS.get(field, "الحالة" if field == "status" else field), "old": pair[0], "new": pair[1]}
            for field, pair in (obj.changes or {}).items()
            if isinstance(pair, (list, tuple)) and len(pair) == 2
        ]


def _parse_day(value: str | None) -> date | None:
    try:
        return date.fromisoformat(value) if value else None
    except ValueError:
        return None


@extend_schema(parameters=[
    OpenApiParameter("actor", int), OpenApiParameter("type", str, description="order,product,…"),
    OpenApiParameter("date", str, description="YYYY-MM-DD (calendar day)"), OpenApiParameter("q", str),
    OpenApiParameter("target_id", str),
])
class ManageActivityListView(ManagerAuthMixin, generics.ListAPIView):
    serializer_class = ActivitySerializer
    pagination_class = ActivityPagination

    def get_queryset(self):
        queryset = ActivityLog.objects.all()
        params = self.request.query_params
        if params.get("actor", "").isdigit():
            queryset = queryset.filter(actor_id=int(params["actor"]))
        types = [value for value in params.get("type", "").split(",") if value]
        if types:
            queryset = queryset.filter(target_type__in=types)
        if params.get("target_id"):
            queryset = queryset.filter(target_id=params["target_id"])
        day = _parse_day(params.get("date"))
        if day:
            start = timezone.make_aware(datetime.combine(day, datetime.min.time()))
            queryset = queryset.filter(created_at__gte=start, created_at__lt=start + timedelta(days=1))
        search = params.get("q", "").strip()
        if search:
            queryset = queryset.filter(Q(summary__icontains=search) | Q(target_label__icontains=search) | Q(actor_name__icontains=search))
        return queryset


class ManageDailySummaryView(ManagerAuthMixin, APIView):
    """GET: the summary of a restaurant day (default: the last finished one).
    POST: send that summary now to the caller's own phones, to try it out."""

    def _day(self, request) -> date | None:
        value = request.query_params.get("date")
        if not value and request.method == "POST":
            value = str(request.data.get("date") or "")
        if value:
            return _parse_day(value)
        return reports.last_finished_day()

    @extend_schema(parameters=[OpenApiParameter("date", str)], responses={200: OpenApiTypes.OBJECT})
    def get(self, request):
        day = self._day(request)
        if day is None:
            return Response({"date": ["التاريخ مش مظبوط."]}, status=status.HTTP_400_BAD_REQUEST)
        data = reports.summarize(day).as_dict()
        data["current_day"] = reports.business_day().isoformat()
        return Response(data)

    @extend_schema(request=None, responses={200: OpenApiTypes.OBJECT})
    def post(self, request):
        day = self._day(request)
        if day is None:
            return Response({"date": ["التاريخ مش مظبوط."]}, status=status.HTTP_400_BAD_REQUEST)
        if not push.is_configured():
            return Response({"detail": "الإشعارات مش متفعّلة على السيرفر."}, status=status.HTTP_503_SERVICE_UNAVAILABLE)
        mine = list(PushSubscription.objects.filter(audience="staff", user=request.user))
        if not mine:
            return Response(
                {"detail": "فعّل «إشعارات الطلبات» على موبايلك الأول (من صفحة الطلبات)، وبعدين جرّب تاني."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        sent = reports.send_summary(reports.summarize(day), mine)
        return Response({"sent": sent, "devices": len(mine)})


@extend_schema(parameters=[OpenApiParameter("from", str), OpenApiParameter("to", str)], responses={(200, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"): OpenApiTypes.BINARY})
class ManageOrdersExportView(ManagerAuthMixin, APIView):
    def get(self, request):
        today = reports.business_day()
        first = _parse_day(request.query_params.get("from")) or today
        last = _parse_day(request.query_params.get("to")) or first
        if last < first:
            return Response({"detail": "تاريخ النهاية قبل البداية."}, status=status.HTTP_400_BAD_REQUEST)
        if (last - first).days >= reports.MAX_EXPORT_DAYS:
            return Response({"detail": "أقصى مدة للتقرير سنة واحدة."}, status=status.HTTP_400_BAD_REQUEST)
        content = reports.build_orders_workbook(first, last)
        period = first.isoformat() if first == last else f"{first.isoformat()}_{last.isoformat()}"
        record(request.user, "report.excel", "report",
               f"تنزيل تقرير Excel للطلبات ({reports.day_label(first)}" + ("" if first == last else f" ← {reports.day_label(last)}") + ")",
               label=period)
        response = HttpResponse(content, content_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
        response["Content-Disposition"] = f'attachment; filename="elhawy-orders-{period}.xlsx"'
        response["Cache-Control"] = "no-store"
        return response
