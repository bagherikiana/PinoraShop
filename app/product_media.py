import os
from secrets import token_hex
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request

from fastapi import HTTPException

from .customer_auth import auth_http

BUCKET = "pinora-product-media"
FILE_TYPES = {
    "image/webp": ("webp", 8_000_000),
    "image/jpeg": ("jpg", 8_000_000),
    "image/png": ("png", 8_000_000),
    "video/mp4": ("mp4", 48_000_000),
}


def has_media_signature(kind: str, data: bytes) -> bool:
    if kind == "image/webp":
        return data.startswith(b"RIFF") and data[8:12] == b"WEBP"
    if kind == "image/jpeg":
        return data.startswith(b"\xff\xd8\xff")
    if kind == "image/png":
        return data.startswith(b"\x89PNG\r\n\x1a\n")
    return len(data) >= 16 and data[4:8] == b"ftyp"


def storage_settings() -> tuple[str, str]:
    url = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_MEDIA_SECRET_KEY", "")
    parts = urlsplit(url)
    if (parts.scheme != "https" or not parts.hostname or parts.path or parts.username
            or parts.query or parts.fragment or not key.startswith("sb_secret_")):
        raise HTTPException(503, detail={"code": "MEDIA_STORAGE_NOT_CONFIGURED"})
    return url, key


def upload_media(kind: str, data: bytes, settings: tuple[str, str]) -> str:
    if not has_media_signature(kind, data):
        raise HTTPException(415, detail={"code": "INVALID_MEDIA"})
    url, key = settings
    suffix, _ = FILE_TYPES[kind]
    path = f"{BUCKET}/{token_hex(20)}.{suffix}"
    request = Request(f"{url}/storage/v1/object/{path}", data=data, method="POST", headers={
        "apikey": key, "Content-Type": kind, "Cache-Control": "public, max-age=31536000",
    })
    try:
        with auth_http.open(request, timeout=45):
            pass
    except (URLError, OSError):
        raise HTTPException(502, detail={"code": "MEDIA_STORAGE_UNAVAILABLE"}) from None
    return f"{url}/storage/v1/object/public/{path}"
