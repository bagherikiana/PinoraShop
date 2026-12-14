from __future__ import annotations

import json
import os
import re
from typing import Literal
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request

from fastapi import HTTPException

from .customer_auth import auth_http, private_headers


PanelWorkflow = Literal["faq-index", "product-copy"]
AdminWorkflow = Literal["faq-index", "product-copy", "admin-applications"]
workflow_tokens = {
    "faq-index": "N8N_FAQ_INDEX_WEBHOOK_TOKEN",
    "product-copy": "N8N_PRODUCT_COPY_WEBHOOK_TOKEN",
    "admin-applications": "N8N_ADMIN_APPLICATION_WEBHOOK_TOKEN",
}


def request_admin_workflow(workflow: AdminWorkflow, payload: dict, timeout: int) -> tuple[int, dict]:
    origin = urlsplit(os.getenv("N8N_ORDERS_WEBHOOK_URL", ""))
    token = os.getenv(workflow_tokens[workflow], "")
    if (
        origin.scheme != "https" or not origin.hostname or origin.username or origin.password
        or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token)
    ):
        raise HTTPException(503, detail={"code": "ADMIN_WORKFLOW_NOT_CONFIGURED"}, headers=private_headers)

    url = urlunsplit((origin.scheme, origin.netloc, f"/webhook/admin/{workflow}/start", "", ""))
    request = Request(url, method="POST", data=json.dumps(payload or {}).encode(), headers={
        "Content-Type": "application/json",
        "Accept": "application/json",
        "X-Shop-Token": token,
    })
    try:
        with auth_http.open(request, timeout=timeout) as response:
            data = json.loads(response.read(4096))
            if isinstance(data, dict):
                return response.status, data
    except HTTPError as exc:
        exc.close()
    except (URLError, OSError, ValueError):
        pass
    raise HTTPException(503, detail={"code": "ADMIN_WORKFLOW_UNAVAILABLE"}, headers=private_headers)


def start_admin_workflow(workflow: AdminWorkflow, payload: dict[str, str] | None = None) -> None:
    status, data = request_admin_workflow(workflow, payload or {}, timeout=10)
    if status != 202 or data.get("accepted") is not True:
        raise HTTPException(503, detail={"code": "ADMIN_WORKFLOW_UNAVAILABLE"}, headers=private_headers)
