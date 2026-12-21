"""Serve the built React single-page app from Django (used on PythonAnywhere)."""
from __future__ import annotations

import mimetypes
from pathlib import Path

from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse
from django.views.decorators.http import require_safe

SPA_ROOT: Path = Path(getattr(settings, "SPA_ROOT", settings.BASE_DIR / "spa")).resolve()


@require_safe
def spa_view(request, path: str = ""):
    """Return a built file if it exists, otherwise index.html for client routes."""
    if path:
        candidate = (SPA_ROOT / path).resolve()
        if candidate.is_relative_to(SPA_ROOT) and candidate.is_file():
            content_type, _ = mimetypes.guess_type(candidate.name)
            return FileResponse(candidate.open("rb"), content_type=content_type)
        # Missing asset files should 404 instead of returning HTML.
        if "." in Path(path).name:
            raise Http404("File not found")

    index = SPA_ROOT / "index.html"
    if not index.is_file():
        return HttpResponse(
            "Frontend build not found. Run deploy/build_frontend.sh.",
            status=503,
            content_type="text/plain; charset=utf-8",
        )
    response = HttpResponse(index.read_bytes(), content_type="text/html; charset=utf-8")
    response["Cache-Control"] = "no-cache"
    return response
