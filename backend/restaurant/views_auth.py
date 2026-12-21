from __future__ import annotations

from django.contrib.auth import authenticate, login, logout
from django.utils.decorators import method_decorator
from django.views.decorators.csrf import ensure_csrf_cookie
from rest_framework import status
from rest_framework.authentication import SessionAuthentication
from rest_framework.permissions import AllowAny
from rest_framework.request import Request
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers

from .permissions import role_of
from .services.activity import record

UserSchema = inline_serializer("StaffUser", {
    "username": serializers.CharField(),
    "is_staff": serializers.BooleanField(),
    "is_superuser": serializers.BooleanField(),
    "name": serializers.CharField(),
    "role": serializers.ChoiceField(choices=["manager", "cashier"]),
})
LoginSchema = inline_serializer("LoginRequest", {
    "username": serializers.CharField(),
    "password": serializers.CharField(),
})
OkSchema = inline_serializer("Ok", {"ok": serializers.BooleanField()})


class AuthThrottle(ScopedRateThrottle):
    scope = "auth"


class SessionThrottle(ScopedRateThrottle):
    """Cheap session checks must not consume the login brute-force budget."""

    scope = "session"


def _log_failed_login(username: str) -> None:
    """Only for names that belong to a staff account, so random guesses don't flood the log."""
    from django.contrib.auth import get_user_model

    user = get_user_model().objects.filter(username__iexact=username, is_staff=True).first()
    if user is not None:
        record(None, "auth.failed", "auth", f"محاولة دخول بكلمة سر غلط على حساب «{user.username}»",
               target=user, label=user.username, actor_name="—")


def user_payload(user) -> dict:
    return {
        "username": user.username,
        "name": user.get_full_name() or user.username,
        "is_staff": user.is_staff,
        "is_superuser": user.is_superuser,
        "role": role_of(user),
    }


@method_decorator(ensure_csrf_cookie, name="dispatch")
class LoginView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [AllowAny]
    throttle_classes = [AuthThrottle]
    throttle_scope = "auth"

    @extend_schema(request=LoginSchema, responses={200: UserSchema})
    def post(self, request: Request) -> Response:
        username = str(request.data.get("username", "")).strip()
        password = str(request.data.get("password", ""))
        if not username or not password:
            return Response(
                {"detail": "اسم المستخدم وكلمة المرور مطلوبان."},
                status=status.HTTP_400_BAD_REQUEST,
            )
        user = authenticate(request, username=username, password=password)
        if user is None:
            _log_failed_login(username)
            return Response(
                {"detail": "اسم المستخدم أو كلمة المرور غير صحيحة."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        if not user.is_staff:
            return Response(
                {"detail": "هذا الحساب لا يملك صلاحية دخول لوحة التحكم."},
                status=status.HTTP_403_FORBIDDEN,
            )
        login(request, user)
        record(user, "auth.login", "auth", "تسجيل دخول للوحة التحكم", target=user, label=user.username)
        return Response(user_payload(user))


class LogoutView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [AllowAny]
    throttle_classes = [SessionThrottle]
    throttle_scope = "session"

    @extend_schema(request=None, responses={200: OkSchema})
    def post(self, request: Request) -> Response:
        logout(request)
        return Response({"ok": True})


@method_decorator(ensure_csrf_cookie, name="dispatch")
class MeView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [AllowAny]
    throttle_classes = [SessionThrottle]
    throttle_scope = "session"

    @extend_schema(responses={200: UserSchema})
    def get(self, request: Request) -> Response:
        user = request.user
        if not user.is_authenticated or not user.is_staff:
            return Response(
                {"detail": "يلزم تسجيل الدخول لتنفيذ هذا الإجراء."},
                status=status.HTTP_401_UNAUTHORIZED,
            )
        return Response(user_payload(user))


@method_decorator(ensure_csrf_cookie, name="dispatch")
class CsrfView(APIView):
    authentication_classes = [SessionAuthentication]
    permission_classes = [AllowAny]
    throttle_classes = [SessionThrottle]
    throttle_scope = "session"

    @extend_schema(responses={200: OkSchema})
    def get(self, request: Request) -> Response:
        return Response({"ok": True})