"""Settings for the Elhawy Restaurant API."""
from __future__ import annotations

import os
import sys
from pathlib import Path

import dj_database_url
from corsheaders.defaults import default_headers
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None:
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


def env_list(name: str, default: str = "") -> list[str]:
    return [
        item.strip()
        for item in os.getenv(name, default).split(",")
        if item.strip()
    ]


DEBUG = env_bool("DEBUG", False)
IS_TESTING = "test" in sys.argv

if not DEBUG and not IS_TESTING:
    SECRET_KEY = os.getenv("SECRET_KEY", "").strip()
    if not SECRET_KEY:
        raise RuntimeError(
            "SECRET_KEY is required when DEBUG is disabled. See backend/.env.example."
        )
else:
    SECRET_KEY = os.getenv(
        "SECRET_KEY", "django-insecure-elhawy-local-development-key-only"
    )

ALLOWED_HOSTS = env_list(
    "ALLOWED_HOSTS", "localhost,127.0.0.1,[::1]"
)
if not ALLOWED_HOSTS or "*" in ALLOWED_HOSTS:
    raise RuntimeError("ALLOWED_HOSTS must contain explicit hosts, not '*'.")

DEFAULT_FRONTEND_ORIGINS = (
    "http://localhost:5173,http://127.0.0.1:5173"
)
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", DEFAULT_FRONTEND_ORIGINS)
CORS_ALLOW_ALL_ORIGINS = env_bool("CORS_ALLOW_ALL_ORIGINS", False)
if CORS_ALLOW_ALL_ORIGINS and not DEBUG:
    raise RuntimeError("CORS_ALLOW_ALL_ORIGINS is not allowed in production.")
CORS_ALLOW_CREDENTIALS = True
CORS_ALLOW_HEADERS = (*default_headers, "idempotency-key", "x-site-language")
CORS_URLS_REGEX = r"^/api/.*$"
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS", DEFAULT_FRONTEND_ORIGINS)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "drf_spectacular",
    "drf_spectacular_sidecar",
    "corsheaders",
    "restaurant.apps.RestaurantConfig",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "corsheaders.middleware.CorsMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "restaurant.i18n.SiteLanguageMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"
ASGI_APPLICATION = "config.asgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ]
        },
    }
]

DATABASE_URL = os.getenv("DATABASE_URL", "").strip()
if DATABASE_URL:
    if not DATABASE_URL.lower().startswith(("postgres://", "postgresql://")):
        raise RuntimeError("DATABASE_URL must be a PostgreSQL URL.")
    DATABASES = {
        "default": dj_database_url.parse(
            DATABASE_URL, conn_max_age=600, conn_health_checks=True
        )
    }
elif env_bool("USE_SQLITE", False):
    DATABASES = {
        "default": {
            "ENGINE": "django.db.backends.sqlite3",
            "NAME": BASE_DIR / "db.sqlite3",
        }
    }
else:
    raise RuntimeError(
        "Set DATABASE_URL for PostgreSQL, or explicitly set USE_SQLITE=1 for local SQLite."
    )

DATABASES["default"]["ATOMIC_REQUESTS"] = True

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "ar"
TIME_ZONE = "Africa/Cairo"
USE_I18N = True
USE_TZ = True

STATIC_URL = "/static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"
# Built React app served by Django in production (see deploy/).
SPA_ROOT = BASE_DIR / "spa"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

REST_FRAMEWORK = {
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.AllowAny"],
    # Public reads are generous: many Egyptian mobile users share one carrier IP (CGNAT).
    "DEFAULT_THROTTLE_RATES": {
        "read": os.getenv("THROTTLE_READ", "1200/minute"),
        "order_create": os.getenv("THROTTLE_ORDER_CREATE", "20/hour"),
        "payment_create": os.getenv("THROTTLE_PAYMENT_CREATE", "30/hour"),
        "payment_webhook": "600/minute",
        "coupon_check": os.getenv("THROTTLE_COUPON_CHECK", "30/hour"),
        "push_subscribe": os.getenv("THROTTLE_PUSH_SUBSCRIBE", "30/hour"),
        "auth": os.getenv("THROTTLE_AUTH", "30/minute"),
        "table_call": os.getenv("THROTTLE_TABLE_CALL", "300/hour"),
        "session": "300/minute",
        "manage": "600/minute",
    },
    "DEFAULT_PAGINATION_CLASS": None,
    "EXCEPTION_HANDLER": "restaurant.exceptions.api_exception_handler",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_RENDERER_CLASSES": [
        "rest_framework.renderers.JSONRenderer",
        "rest_framework.renderers.BrowsableAPIRenderer",
    ],
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Elhawy Restaurant API",
    "DESCRIPTION": (
        "Public ordering API and staff management API for Elhawy Restaurant. "
        "Errors always use {\"detail\": ...} or {field: [messages]} with Arabic text."
    ),
    "VERSION": "1.1.0",
    "SERVE_INCLUDE_SCHEMA": False,
    "SWAGGER_UI_DIST": "SIDECAR",
    "SWAGGER_UI_FAVICON_HREF": "SIDECAR",
    "REDOC_DIST": "SIDECAR",
    "COMPONENT_SPLIT_REQUEST": True,
}

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"
X_FRAME_OPTIONS = "DENY"
SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SECURE = env_bool("SESSION_COOKIE_SECURE", not DEBUG)
CSRF_COOKIE_SECURE = env_bool("CSRF_COOKIE_SECURE", not DEBUG)
SESSION_COOKIE_SAMESITE = "Lax"
CSRF_COOKIE_SAMESITE = "Lax"
SECURE_SSL_REDIRECT = env_bool("SECURE_SSL_REDIRECT", not DEBUG)
SECURE_HSTS_SECONDS = int(
    os.getenv("SECURE_HSTS_SECONDS", "0" if DEBUG else "31536000")
)
SECURE_HSTS_INCLUDE_SUBDOMAINS = not DEBUG
SECURE_HSTS_PRELOAD = not DEBUG
if env_bool("USE_X_FORWARDED_PROTO", not DEBUG):
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")

DATA_UPLOAD_MAX_MEMORY_SIZE = 2 * 1024 * 1024

FRONTEND_BASE_URL = os.getenv("FRONTEND_BASE_URL", "http://localhost:5173").rstrip("/")
# Public origin used in share links, canonical URLs and the sitemap. Empty = the request's host.
PUBLIC_SITE_URL = os.getenv("PUBLIC_SITE_URL", "").rstrip("/")

# Web Push (free browser notifications). Generate keys with: manage.py generate_vapid_keys
VAPID_PUBLIC_KEY = os.getenv("VAPID_PUBLIC_KEY", "").strip()
VAPID_PRIVATE_KEY = os.getenv("VAPID_PRIVATE_KEY", "").strip()
VAPID_SUBJECT = os.getenv("VAPID_SUBJECT", "").strip()
PUSH_TIMEOUT_SECONDS = int(os.getenv("PUSH_TIMEOUT_SECONDS", "6"))
BACKEND_BASE_URL = os.getenv("BACKEND_BASE_URL", "http://localhost:8000").rstrip("/")
PAYMOB_BASE_URL = os.getenv("PAYMOB_BASE_URL", "https://accept.paymob.com").rstrip("/")
PAYMOB_CHECKOUT_BASE_URL = os.getenv(
    "PAYMOB_CHECKOUT_BASE_URL", "https://eg.checkout.paymob.com"
).rstrip("/")
PAYMOB_API_KEY = os.getenv("PAYMOB_API_KEY", "").strip()
PAYMOB_SECRET_KEY = os.getenv("PAYMOB_SECRET_KEY", "").strip()
PAYMOB_HMAC_SECRET = os.getenv("PAYMOB_HMAC_SECRET", "").strip()
PAYMOB_PUBLIC_KEY = os.getenv("PAYMOB_PUBLIC_KEY", "").strip()
PAYMOB_CARD_INTEGRATION_ID = os.getenv("PAYMOB_CARD_INTEGRATION_ID", "").strip()
PAYMOB_WALLET_INTEGRATION_ID = os.getenv("PAYMOB_WALLET_INTEGRATION_ID", "").strip()
PAYMOB_IFRAME_ID = os.getenv("PAYMOB_IFRAME_ID", "").strip()
PAYMOB_TIMEOUT_SECONDS = int(os.getenv("PAYMOB_TIMEOUT_SECONDS", "15"))
PAYMOB_ENABLED = all([
    PAYMOB_API_KEY,
    PAYMOB_SECRET_KEY,
    PAYMOB_HMAC_SECRET,
    PAYMOB_PUBLIC_KEY,
    PAYMOB_CARD_INTEGRATION_ID,
])

# Minutes added to the kitchen estimate for delivery orders.
ORDER_DELIVERY_MINUTES = int(os.getenv("ORDER_DELIVERY_MINUTES", "30"))

WHATSAPP_ENABLED = env_bool("WHATSAPP_ENABLED", False)
WHATSAPP_BASE_URL = os.getenv(
    "WHATSAPP_BASE_URL", "https://graph.facebook.com"
).rstrip("/")
WHATSAPP_API_VERSION = os.getenv("WHATSAPP_API_VERSION", "v27.0").strip()
WHATSAPP_ACCESS_TOKEN = os.getenv("WHATSAPP_ACCESS_TOKEN", "").strip()
WHATSAPP_PHONE_NUMBER_ID = os.getenv("WHATSAPP_PHONE_NUMBER_ID", "").strip()
WHATSAPP_CUSTOMER_TEMPLATE = os.getenv(
    "WHATSAPP_CUSTOMER_TEMPLATE", "elhawy_order_status"
).strip()
WHATSAPP_ADMIN_TEMPLATE = os.getenv(
    "WHATSAPP_ADMIN_TEMPLATE", "elhawy_new_order"
).strip()
WHATSAPP_TEMPLATE_LANGUAGE = os.getenv("WHATSAPP_TEMPLATE_LANGUAGE", "ar").strip()
WHATSAPP_ADMIN_RECIPIENTS = env_list("WHATSAPP_ADMIN_RECIPIENTS")
WHATSAPP_TIMEOUT_SECONDS = int(os.getenv("WHATSAPP_TIMEOUT_SECONDS", "10"))
WHATSAPP_MAX_ATTEMPTS = int(os.getenv("WHATSAPP_MAX_ATTEMPTS", "5"))
