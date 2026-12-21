from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path, re_path

from .spa import spa_view

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include("restaurant.urls")),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
    urlpatterns += static(settings.STATIC_URL, document_root=settings.STATIC_ROOT)

# React app: everything that is not API, admin, static or media.
urlpatterns += [
    re_path(r"^(?!api/|admin/|static/|media/)(?P<path>.*)$", spa_view),
]
