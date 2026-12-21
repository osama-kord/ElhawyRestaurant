"""Serve the built React single-page app from Django (used on PythonAnywhere)."""
from __future__ import annotations

import mimetypes
from pathlib import Path

from django.conf import settings
from django.http import FileResponse, Http404, HttpResponse
from django.views.decorators.http import require_safe

from restaurant.seo import inject_head, page_meta, render_head

SPA_ROOT: Path = Path(getattr(settings, "SPA_ROOT", settings.BASE_DIR / "spa")).resolve()

mimetypes.add_type("application/manifest+json", ".webmanifest")
mimetypes.add_type("image/webp", ".webp")
mimetypes.add_type("font/woff2", ".woff2")

# Files that must always be revalidated so app updates reach phones quickly.
NO_CACHE_FILES = {"sw.js", "push-sw.js", "registerSW.js", "manifest.webmanifest", "index.html"}


def _file_response(candidate: Path, path: str) -> FileResponse:
    content_type, _ = mimetypes.guess_type(candidate.name)
    response = FileResponse(candidate.open("rb"), content_type=content_type)
    if path.startswith("assets/"):
        # Vite puts a content hash in these names: safe to cache "forever".
        response["Cache-Control"] = "public, max-age=31536000, immutable"
    elif candidate.name in NO_CACHE_FILES or candidate.name.startswith("workbox-"):
        response["Cache-Control"] = "no-cache"
        if candidate.name == "sw.js":
            response["Service-Worker-Allowed"] = "/"
    else:
        response["Cache-Control"] = "public, max-age=86400"
    return response


@require_safe
def spa_view(request, path: str = ""):
    """Return a built file if it exists, otherwise index.html with this page's SEO tags."""
    if path:
        candidate = (SPA_ROOT / path).resolve()
        if candidate.is_relative_to(SPA_ROOT) and candidate.is_file():
            return _file_response(candidate, path)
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
    meta = page_meta(path, request)
    html = inject_head(index.read_text(encoding="utf-8"), render_head(meta, request))
    response = HttpResponse(html, content_type="text/html; charset=utf-8", status=meta.status)
    response["Cache-Control"] = "no-cache"
    if meta.noindex:
        response["X-Robots-Tag"] = "noindex, nofollow"
    return response
