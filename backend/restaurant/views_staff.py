"""Managers add cashiers and other managers, reset passwords and switch accounts off."""
from __future__ import annotations

import re

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.contrib.auth.password_validation import validate_password
from django.core.exceptions import ValidationError as DjangoValidationError
from django.db import transaction
from rest_framework import generics, serializers

from .permissions import MANAGERS_GROUP, ROLES, role_of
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
    group, _ = Group.objects.get_or_create(name=MANAGERS_GROUP)
    if role == "manager":
        user.groups.add(group)
    else:
        user.groups.remove(group)
    user.__dict__.pop("_elhawy_role", None)


def _staff_queryset():
    return User.objects.filter(is_staff=True).prefetch_related("groups").order_by("-is_superuser", "-is_active", "username")


class ManageStaffListView(ManagerAuthMixin, generics.ListCreateAPIView):
    serializer_class = StaffSerializer
    pagination_class = None

    def get_queryset(self):
        return _staff_queryset()


class ManageStaffDetailView(ManagerAuthMixin, generics.RetrieveUpdateAPIView):
    """No delete: switching an account off keeps who-did-what history intact."""

    serializer_class = StaffSerializer
    http_method_names = ["get", "patch", "head", "options"]

    def get_queryset(self):
        return _staff_queryset()
