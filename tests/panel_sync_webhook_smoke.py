import json
import os
from urllib.parse import urlsplit
from urllib.request import Request

from app.customer_auth import auth_http

origin = urlsplit(os.environ["N8N_ORDERS_WEBHOOK_URL"])
call = Request(
    f"https://{origin.netloc}/webhook/admin/panel-telegram-sync",
    data=json.dumps({"orderCode": "ORD-PINORA-SYNC-SMOKE-NO-ORDER"}).encode(),
    headers={"X-Shop-Token": os.environ["N8N_ORDERS_WEBHOOK_TOKEN"], "Content-Type": "application/json"},
    method="POST",
)
with auth_http.open(call, timeout=10) as response:
    if response.status != 202:
        raise RuntimeError(f"Unexpected webhook response {response.status}")
    print("Panel sync webhook accepted")
