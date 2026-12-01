from __future__ import annotations

import json
import os
import re
from typing import Annotated, Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from urllib.request import Request
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request as APIRequest
from fastapi.responses import RedirectResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from .customer_auth import auth_http, customer_connection, customer_token, fingerprint, private_headers


router = APIRouter()


class CheckoutLine(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    variantId: str = Field(min_length=1, max_length=100)
    quantity: int = Field(strict=True, gt=0, le=10000)


class CheckoutOrder(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    requestId: UUID
    customerName: str = Field(min_length=1, max_length=160)
    address: str = Field(min_length=1, max_length=1000)
    items: list[CheckoutLine] = Field(min_length=1, max_length=100)


def require_checkout_customer(
    request: APIRequest, token: Annotated[str, Depends(customer_token)]
) -> dict[str, Any]:
    if token.startswith("shop_a_"):
        session_hash = fingerprint(token)
        with customer_connection(request) as conn:
            customer = conn.execute(
                """
                SELECT c.id, c.mobile FROM public.customer_sessions s
                JOIN public.customers c ON c.id = s.customer_id
                WHERE s.access_hash = %s AND s.access_expires_at > now() AND s.refresh_expires_at > now()
                """,
                (session_hash,),
            ).fetchone()
        if customer:
            return customer | {"session_hash": session_hash}
    raise HTTPException(401, detail={"code": "CUSTOMER_LOGIN_REQUIRED"}, headers=private_headers)


CheckoutCustomer = Annotated[dict[str, Any], Depends(require_checkout_customer)]


@router.get("/shop", include_in_schema=False)
def shop_page(checkout: bool = False) -> RedirectResponse:
    return RedirectResponse("/store/checkout" if checkout else "/store/", headers=private_headers)


def submit_workflow_order(payload: dict[str, Any], session_hash: str) -> tuple[int, dict[str, Any]]:
    url = os.getenv("N8N_ORDERS_WEBHOOK_URL", "")
    token = os.getenv("N8N_ORDERS_WEBHOOK_TOKEN", "")
    parts = urlsplit(url)
    if (parts.scheme != "https" or not parts.hostname or parts.username or parts.query or parts.fragment
            or parts.path != "/webhook/shop/orders/submit" or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token)):
        raise HTTPException(503, detail={"code": "ORDER_WORKFLOW_NOT_CONFIGURED"})

    request = Request(url, method="POST", data=json.dumps(payload).encode("utf-8"), headers={
        "Content-Type": "application/json",
        "Accept": "application/json",
        "X-Shop-Token": token,
        "X-Customer-Session": session_hash,
    })
    try:
        try:
            response = auth_http.open(request, timeout=25)
        except HTTPError as exc:
            response = exc
        with response:
            result = json.loads(response.read(128 * 1024))
            status = response.status
        if isinstance(result, dict):
            return status, result
    except (URLError, OSError, ValueError):
        pass
    raise HTTPException(503, detail={"code": "ORDER_WORKFLOW_UNAVAILABLE"})


def checkout_result(code: str, status: str, total: int) -> dict[str, Any]:
    return {"orderCode": code, "status": status, "totalAmountToman": total,
            "paymentAvailable": False}


@router.post("/checkout/orders")
def submit_checkout_order(payload: CheckoutOrder, customer: CheckoutCustomer) -> JSONResponse:
    subject = f"checkout:{customer['id']}:{payload.requestId}"
    code = "ORD-" + fingerprint(subject)[:24].upper()
    status, result = submit_workflow_order({
        "orderCode": code, "customerName": payload.customerName, "address": payload.address,
        "items": [line.model_dump() for line in payload.items],
    }, customer["session_hash"])
    error = result.get("code")
    if status == 401 and error == "CUSTOMER_LOGIN_REQUIRED":
        raise HTTPException(401, detail={"code": error})
    if status == 409 and error in ("ORDER_CODE_CONFLICT", "INSUFFICIENT_STOCK"):
        raise HTTPException(409, detail={"code": error})
    if status in (400, 422) and result.get("ok") is False:
        raise HTTPException(422, detail={"code": "INVALID_ORDER"})
    if (status not in (200, 201) or result.get("ok") is not True or result.get("orderCode") != code
            or not isinstance(result.get("totalAmountToman"), int)
            or result.get("status") not in ("pending_confirmation", "approved", "rejected")):
        raise HTTPException(503, detail={"code": "ORDER_WORKFLOW_UNAVAILABLE"})
    return JSONResponse(checkout_result(code, result["status"], result["totalAmountToman"]),
                        status_code=status, headers=private_headers)


@router.get("/checkout/orders/latest")
def latest_checkout_order(request: APIRequest, customer: CheckoutCustomer) -> JSONResponse:
    with customer_connection(request) as conn:
        order = conn.execute(
            """SELECT order_code, status, total_amount_toman FROM public.orders
                WHERE customer_account_id = %s ORDER BY created_at DESC, id DESC LIMIT 1""",
            (customer["id"],),
        ).fetchone()
    result = checkout_result(order["order_code"], order["status"], order["total_amount_toman"]) if order else None
    return JSONResponse(result, headers=private_headers)


@router.get("/checkout/orders/{order_code}")
def get_checkout_order(order_code: str, request: APIRequest, customer: CheckoutCustomer) -> JSONResponse:
    with customer_connection(request) as conn:
        order = conn.execute(
            """
            SELECT order_code, status, total_amount_toman FROM public.orders
            WHERE order_code = %s AND customer_account_id = %s
            """,
            (order_code, customer["id"]),
        ).fetchone()
    if order is None:
        raise HTTPException(404, detail={"code": "ORDER_NOT_FOUND"}, headers=private_headers)
    return JSONResponse(checkout_result(order["order_code"], order["status"], order["total_amount_toman"]),
                        headers=private_headers)
