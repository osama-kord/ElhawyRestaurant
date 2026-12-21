"""Turn an uploaded photo (often a big phone picture) into a light WebP for the menu."""
from __future__ import annotations

import io
import secrets

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_SIDE = 1600


class ImageError(ValueError):
    pass


def process_upload(upload, prefix: str) -> ContentFile:
    from PIL import Image, ImageOps, UnidentifiedImageError

    if upload is None:
        raise ImageError("اختار صورة.")
    if upload.size > MAX_UPLOAD_BYTES:
        raise ImageError("الصورة كبيرة أوي (أقصى حاجة 10 ميجا).")
    try:
        with Image.open(upload) as probe:
            probe.verify()
        upload.seek(0)
        with Image.open(upload) as image:
            if image.format not in {"JPEG", "PNG", "WEBP", "MPO"}:
                raise ImageError("ارفع صورة JPG أو PNG أو WEBP.")
            image = ImageOps.exif_transpose(image)  # phone photos arrive rotated
            image = image.convert("RGBA" if image.mode in ("RGBA", "LA", "P") else "RGB")
            image.thumbnail((MAX_SIDE, MAX_SIDE), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            image.save(buffer, "WEBP", quality=82, method=5)
    except ImageError:
        raise
    except (UnidentifiedImageError, OSError, SyntaxError, ValueError, Image.DecompressionBombError):
        raise ImageError("الملف ده مش صورة سليمة.")
    return ContentFile(buffer.getvalue(), name=f"{prefix}-{secrets.token_hex(4)}.webp")


def delete_if_unused(name: str, *querysets) -> None:
    """Remove an old photo file once nothing points at it anymore."""
    if not name or name.startswith(("http://", "https://", "/")):
        return
    if any(qs.filter(image=name).exists() for qs in querysets):
        return
    try:
        default_storage.delete(name)
    except Exception:  # a missing file is fine
        pass
