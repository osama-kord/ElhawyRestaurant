"""Customer-facing language for API messages.

The public site sends ``X-Site-Language: en`` when the customer switched it to English.
Nothing else (dashboard, kitchen screen, admin) sends it, so they stay Arabic even when
the browser itself prefers English. Content such as dish names is not translated here:
the API returns both copies (``name`` and ``name_en``) and the site picks one.
"""
from __future__ import annotations

from django.utils import translation
from django.utils.functional import lazy

HEADER = "HTTP_X_SITE_LANGUAGE"


def is_english() -> bool:
    return (translation.get_language() or "").startswith("en")


def t(ar: str, en: str) -> str:
    """Pick the message for the language of the current request."""
    return en if is_english() else ar


# For messages defined at import time (serializer error_messages, validators): resolved
# when the message is raised, under the request's language.
lt = lazy(t, str)


def localized(obj, field: str) -> str:
    """The English copy of ``obj.field`` for English requests, falling back to Arabic."""
    value = getattr(obj, field, "") or ""
    if is_english():
        return getattr(obj, f"{field}_en", "") or value
    return value


class SiteLanguageMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        language = (request.META.get(HEADER) or "").strip().lower()[:5]
        if language.startswith("en"):
            with translation.override("en"):
                return self.get_response(request)
        return self.get_response(request)
