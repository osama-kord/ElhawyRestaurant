"""Managers add cashiers and other managers, reset passwords and switch accounts off."""
from __future__ import annotations

import re

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import generics, serializers

from .permissions import KITCHEN_GROUP, MANAGERS_GROUP, ROLES, role_of
from .services.activity import describe_changes, diff, display, record
from .views_manage import ManagerAuthMixin

User = get_user_model()
USERNAME_RE = re.compile(r"^[A-Za-z0-9._-]{3,30}$")


class StaffSerializer(serializers.ModelSerializer):
    name = serializers.CharField(source="first_name", max_length=60, required=False, allow_blank=True)
    role = serializers.ChoiceField(choices=ROLES, required=False)
    password = serializers.CharField(write_only=True, required=False, trim_whitespace=False)
    is_me = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "username", "name", "role", "password", "is_active", "is_superuser",
                  "last_login", "date_joined", "is_me"]
        read_only_fields = ["id", "is_superuser", "last_login", "date_joined"]

    def get_is_me(self, obj) -> bool:
        return obj.pk == self.context["request"].user.pk

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data["role"] = role_of(instance) or "cashier"
        return data

    def validate_username(self, value: str) -> str:
        value = value.strip()
        if not USERNAME_RE.match(value):
            raise serializers.ValidationError("اسم المستخدم من 3 لـ 30 حرف إنجليزي أو رقم (ومسموح . _ -) من غير مسافات.")
        clash = User.objects.filter(username__iexact=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError("اسم المستخدم ده موجود قبل كده.")
        return value

    def validate_password(self, value: str) -> str:
        try:
            validate_password(value, user=self.instance)
        except DjangoValidationError as error:
            raise serializers.ValidationError(list(error.messages))
        return value

    def validate(self, attrs):
        request = self.context["request"]
        if self.instance is None:
            if not attrs.get("password"):
                raise serializers.ValidationError({"password": "كلمة السر مطلوبة للحساب الجديد."})
            return attrs
        if self.instance.is_superuser:
            raise serializers.ValidationError({"detail": "الحساب الرئيسي بيتعدّل من سطر الأوامر بس."})
        if self.instance.pk == request.user.pk:
            if attrs.get("is_active") is False:
                raise serializers.ValidationError({"is_active": "مينفعش تقفل حسابك انت."})
            if attrs.get("role") and attrs["role"] != role_of(self.instance):
                raise serializers.ValidationError({"role": "مينفعش تغيّر صلاحية حسابك انت. خلّي مدير تاني يعملها."})
        if "username" in attrs and attrs["username"] != self.instance.username:
            raise serializers.ValidationError({"username": "اسم المستخدم مبيتغيرش. اعمل حساب جديد."})
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        role = validated_data.pop("role", "cashier")
        password = validated_data.pop("password")
        user = User(is_staff=True, is_superuser=False, **validated_data)
        user.set_password(password)
        user.save()
        _set_role(user, role)
        return user

    @transaction.atomic
    def update(self, instance, validated_data):
        role = validated_data.pop("role", None)
        password = validated_data.pop("password", None)
        for field, value in validated_data.items():
            setattr(instance, field, value)
        if password:
            instance.set_password(password)  # also signs that account out everywhere
        instance.is_staff = True
        instance.save()
        if role:
            _set_role(instance, role)
        return instance


def _set_role(user, role: str) -> None:
    managers, _ = Group.objects.get_or_create(name=MANAGERS_GROUP)
    kitchen, _ = Group.objects.get_or_create(name=KITCHEN_GROUP)
    user.groups.remove(managers, kitchen)
    if role == "manager":
        user.groups.add(managers)
    elif role == "kitchen":
        user.groups.add(kitchen)
    user.__dict__.pop("_elhawy_role", None)


def _staff_state(user) -> dict:
    return {"name": user.first_name or "—", "role": display("role", role_of(user) or "cashier"), "is_active": display("is_active", user.is_active)}


def _staff_label(user) -> str:
    return user.first_name or user.username


def _staff_queryset():
    return User.objects.filter(is_staff=True).prefetch_related("groups").order_by("-is_superuser", "-is_active", "username")


class ManageStaffListView(ManagerAuthMixin, generics.ListCreateAPIView):
    serializer_class = StaffSerializer
    pagination_class = None

    def perform_create(self, serializer):
        user = serializer.save()
        record(self.request.user, "staff.create", "staff",
               f"إضافة موظف «{_staff_label(user)}» باسم دخول {user.username} ({display('role', role_of(user))})",
               target=user, label=_staff_label(user))

    def get_queryset(self):
        return _staff_queryset()


class ManageStaffDetailView(ManagerAuthMixin, generics.RetrieveUpdateAPIView):
    """No delete: switching an account off keeps who-did-what history intact."""

    serializer_class = StaffSerializer
    http_method_names = ["get", "patch", "head", "options"]

    def perform_update(self, serializer):
        user = serializer.instance
        before = _staff_state(user)
        serializer.save()
        user.refresh_from_db()
        user.__dict__.pop("_elhawy_role", None)
        changes = diff(before, _staff_state(user))
        label = _staff_label(user)
        if serializer.validated_data.get("password"):
            changes["password"] = ["—", "اتغيرت"]
        if not changes:
            return
        if set(changes) == {"is_active"}:
            summary = f"{'تشغيل' if user.is_active else 'إيقاف'} حساب «{label}»"
        elif set(changes) == {"role"}:
            summary = f"تغيير صلاحية «{label}»: {changes['role'][0]} ← {changes['role'][1]}"
        elif set(changes) == {"password"}:
            summary = f"تغيير كلمة سر «{label}»"
        else:
            summary = f"تعديل حساب «{label}»: {describe_changes(changes)}"
        record(self.request.user, "staff.update", "staff", summary, target=user, label=label, changes=changes)

    def get_queryset(self):
        return _staff_queryset()
