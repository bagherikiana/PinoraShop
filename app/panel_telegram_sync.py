import json
import logging
import os
import re
from urllib.error import URLError
from urllib.parse import urlsplit
from urllib.request import Request

from .customer_auth import auth_http

logger = logging.getLogger("uvicorn.error")


def trigger_panel_sync(order_code: str) -> None:
    origin = urlsplit(os.getenv("N8N_ORDERS_WEBHOOK_URL", ""))
    token = os.getenv("N8N_ORDERS_WEBHOOK_TOKEN", "")
    if (origin.scheme != "https" or not origin.hostname or origin.username or origin.password
            or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token)):
        logger.warning("Immediate panel Telegram sync is not configured")
        return
    call = Request(
        f"https://{origin.netloc}/webhook/admin/panel-telegram-sync",
        data=json.dumps({"orderCode": order_code}).encode(),
        headers={"X-Shop-Token": token, "Content-Type": "application/json"},
        method="POST",
    )
    try:
        with auth_http.open(call, timeout=8) as response:
            if response.status != 202:
                logger.warning("Immediate panel Telegram sync was not accepted")
    except (OSError, URLError):
        logger.warning("Immediate panel Telegram sync failed; scheduled retry remains active")
