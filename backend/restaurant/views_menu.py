"""Dashboard menu endpoints. Cashiers can read the menu and mark dishes sold out; managers edit it."""
from __future__ import annotations

from django.db.models import Count, Prefetch
from rest_framework import generics, status
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView
from drf_spectacular.utils import extend_schema

from .models import Category, Product, ProductOption, ProductOptionGroup
from .permissions import IsManager, ManagerOrReadOnlyForStaff, is_manager
from .serializers_menu import ManageCategorySerializer, ManageMenuProductSerializer
from .services.images import ImageError, delete_if_unused, process_upload
from .views_manage import CASHIER_PRODUCT_FIELDS, ManageAuthMixin, ManagerAuthMixin
from .audit import AuditMixin
from .services.activity import display, option_summary, record


class ProductAudit(AuditMixin):
    audit_type = "product"
    audit_noun = "صنف"

    def audit_extra(self, obj) -> dict:
        if "option_groups" not in self.request.data:
            return {}
        return {"option_groups": option_summary(obj)}

    def created_summary(self, obj) -> str:
        return f"إضافة صنف «{obj.name}» بسعر {display('price', obj.price)} ج.م في قسم «{obj.category}»"

    def updated_summary(self, obj, changes: dict) -> str:
        if set(changes) == {"is_available"}:
            return f"«{obj.name}» خلص" if not obj.is_available else f"«{obj.name}» رجع متاح"
        return super().updated_summary(obj, changes)

    def deleted_summary(self, label: str, outcome: str) -> str:
        if outcome == "hidden":
            return f"إخفاء صنف «{label}» من المنيو (كان اتطلب قبل كده، فاتخفى بدل ما يتمسح)"
        return f"مسح صنف «{label}» من المنيو"


def _products():
    return Product.objects.select_related("category").prefetch_related(
        Prefetch("option_groups", queryset=ProductOptionGroup.objects.order_by("order", "id").prefetch_related(
            Prefetch("options", queryset=ProductOption.objects.order_by("order", "id"))
        ))
    ).order_by("category__order", "order", "name")


class ManageProductListView(ProductAudit, ManageAuthMixin, generics.ListCreateAPIView):
    permission_classes = [ManagerOrReadOnlyForStaff]
    serializer_class = ManageMenuProductSerializer
    pagination_class = None

    def get_queryset(self):
        return _products()


class ManageProductDetailView(ProductAudit, ManageAuthMixin, generics.RetrieveUpdateDestroyAPIView):
    """Cashiers may only switch a dish to sold out and back. Deleting a dish that was
    ordered before just hides it, so old orders and reports stay complete."""

    serializer_class = ManageMenuProductSerializer

    def get_queryset(self):
        return _products()

    def update(self, request, *args, **kwargs):
        if not is_manager(request.user) and (set(request.data.keys()) - CASHIER_PRODUCT_FIELDS or not kwargs.get("partial")):
            return Response({"detail": IsManager.message}, status=status.HTTP_403_FORBIDDEN)
        return super().update(request, *args, **kwargs)

    def destroy(self, request, *args, **kwargs):
        if not is_manager(request.user):
            return Response({"detail": IsManager.message}, status=status.HTTP_403_FORBIDDEN)
        return super().destroy(request, *args, **kwargs)

    def audit_destroy(self, instance) -> str:
        if instance.order_items.exists():
            instance.is_active = False
            instance.save(update_fields=["is_active"])
            return "hidden"
        old = instance.image.name if instance.image else ""
        instance.delete()
        delete_if_unused(old, Product.objects.all(), Category.objects.all())
        return "deleted"


class _ImageView(ManagerAuthMixin, APIView):
    parser_classes = [MultiPartParser, FormParser]
    model = None
    serializer_class = None
    prefix = ""
    audit_type = ""
    audit_noun = ""

    def _object(self, pk):
        return generics.get_object_or_404(self.model, pk=pk)

    def _respond(self, obj):
        data = self.serializer_class(obj, context={"request": self.request}).data
        return Response(data)

    @extend_schema(request={"multipart/form-data": {"type": "object", "properties": {"image": {"type": "string", "format": "binary"}}}})
    def post(self, request, pk):
        obj = self._object(pk)
        try:
            content = process_upload(request.FILES.get("image"), f"{obj.slug}")
        except ImageError as error:
            return Response({"image": [str(error)]}, status=status.HTTP_400_BAD_REQUEST)
        old = obj.image.name if obj.image else ""
        obj.image.save(content.name, content, save=True)
        delete_if_unused(old, Product.objects.all(), Category.objects.all())
        verb = "تغيير" if old else "إضافة"
        record(request.user, f"{self.audit_type}.image", self.audit_type, f"{verb} صورة {self.audit_noun} «{obj.name}»", target=obj, label=obj.name)
        return self._respond(obj)

    def delete(self, request, pk):
        obj = self._object(pk)
        old = obj.image.name if obj.image else ""
        obj.image = None
        obj.save(update_fields=["image"])
        delete_if_unused(old, Product.objects.all(), Category.objects.all())
        if old:
            record(request.user, f"{self.audit_type}.image", self.audit_type, f"شيل صورة {self.audit_noun} «{obj.name}»", target=obj, label=obj.name)
        return self._respond(obj)


class ManageProductImageView(_ImageView):
    model = Product
    audit_type = "product"
    audit_noun = "صنف"
    serializer_class = ManageMenuProductSerializer

    def _object(self, pk):
        return generics.get_object_or_404(_products(), pk=pk)


class ManageCategoryImageView(_ImageView):
    model = Category
    audit_type = "category"
    audit_noun = "قسم"
    serializer_class = ManageCategorySerializer


def _categories():
    return Category.objects.annotate(product_count=Count("products")).order_by("order", "name")


class CategoryAudit(AuditMixin):
    audit_type = "category"
    audit_noun = "قسم"


class ManageCategoryListView(CategoryAudit, ManageAuthMixin, generics.ListCreateAPIView):
    permission_classes = [ManagerOrReadOnlyForStaff]
    serializer_class = ManageCategorySerializer
    pagination_class = None

    def get_queryset(self):
        return _categories()


class ManageCategoryDetailView(CategoryAudit, ManagerAuthMixin, generics.RetrieveUpdateDestroyAPIView):
    serializer_class = ManageCategorySerializer

    def get_queryset(self):
        return _categories()

    def destroy(self, request, *args, **kwargs):
        category = self.get_object()
        if category.products.exists():
            return Response(
                {"detail": "القسم ده فيه أصناف. انقلها لقسم تاني أو اقفل القسم بدل ما تمسحه."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        self.perform_destroy(category)
        return Response(status=status.HTTP_204_NO_CONTENT)

    def audit_destroy(self, instance) -> str:
        old = instance.image.name if instance.image else ""
        instance.delete()
        delete_if_unused(old, Product.objects.all(), Category.objects.all())
        return "deleted"
