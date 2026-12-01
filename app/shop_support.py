import json
import os
import re
from threading import Lock
from time import monotonic
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request as WebRequest

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, ConfigDict, Field

from .customer_auth import auth_http

router = APIRouter()
_lock = Lock()
_counts: dict[str, int] = {}
_window = 0


class SupportMessage(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    message: str = Field(min_length=1, max_length=1000)


@router.post("/shop/support")
def ask_support(payload: SupportMessage, request: Request) -> dict[str, str]:
    global _window
    upstream = urlsplit(os.getenv("N8N_ORDERS_WEBHOOK_URL", ""))
    token = os.getenv("N8N_SUPPORT_WEBHOOK_TOKEN", "")
    if (upstream.scheme != "https" or not upstream.hostname or upstream.username or upstream.password
            or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token)):
        raise HTTPException(503, detail="SUPPORT_UNAVAILABLE")
    client = "ip:" + (request.client.host if request.client else "unknown")
    with _lock:
        window = int(monotonic() // 60)
        if window != _window:
            _counts.clear()
            _window = window
        if _counts.get(client, 0) >= 6 or _counts.get("total", 0) >= 60:
            raise HTTPException(429, detail="SUPPORT_RATE_LIMITED", headers={"Retry-After": "60"})
        for key in (client, "total"):
            _counts[key] = _counts.get(key, 0) + 1
    url = f"https://{upstream.netloc}/webhook/shop/support"
    call = WebRequest(url, method="POST", data=json.dumps(payload.model_dump()).encode(), headers={
        "Content-Type": "application/json", "Accept": "application/json", "X-Shop-Token": token,
    })
    try:
        with auth_http.open(call, timeout=30) as reply:
            result = json.loads(reply.read(64 * 1024))
        answer = result.get("reply") or result.get("answer") or result.get("message") if isinstance(result, dict) else None
        if isinstance(answer, str) and answer.strip():
            return {"answer": answer.strip()[:6000]}
    except (OSError, URLError, ValueError):
        pass
    raise HTTPException(503, detail="SUPPORT_UNAVAILABLE")
