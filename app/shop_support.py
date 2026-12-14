import json
import os
import re
from hashlib import sha256
from secrets import token_urlsafe
from uuid import uuid4
from threading import Lock
from time import monotonic
from urllib.parse import quote, urlsplit
from urllib.request import Request as WebRequest

from fastapi import APIRouter, BackgroundTasks, Header, HTTPException, Request
from typing import Annotated, Callable, Literal
from fastapi.encoders import jsonable_encoder
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field

from .customer_auth import auth_http, customer_connection
from .shop_checkout import require_checkout_customer

router = APIRouter()
_lock = Lock()
_counts: dict[str, int] = {}
_window = 0


class SupportMessage(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    message: str = Field(min_length=1, max_length=1000)


catalog_aliases = {
    "mascara": ("ریمل", "mascara"),
    "blush": ("رژگونه", "رژ گونه", "blush"),
    "sunscreen": ("ضدآفتاب", "ضد آفتاب", "sunscreen"),
    "lipgloss": ("لیپ گلاس", "لیپ گلو", "lipgloss"),
}

persian_digits = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")
input_digits = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
order_labels = {
    "pending_confirmation": "در انتظار تأیید مدیر",
    "approved": "تأیید شده",
    "rejected": "رد شده",
}


def normalize_support_text(value: str) -> str:
    return value.lower().replace("‌", " ").replace("ي", "ی").replace("ك", "ک").translate(input_digits)


def order_support_answer(message: str, request: Request, talk: Callable[[dict], dict]) -> JSONResponse:
    code = re.search(r"(?<![\w-])ord[-\s]+([a-z0-9]{6,32})(?![\w-])", message)
    customer = support_customer(request)
    headers = {"Cache-Control": "no-store"}
    if customer is None:
        return JSONResponse({
            "answer": "برای دیدن وضعیت و اقلام سفارش، اول وارد حسابی شوید که سفارش را با آن ثبت کرده‌اید.",
            "needsAccount": True,
        }, headers=headers)

    order_code = "ORD-" + code[1].upper() if code else None
    with customer_connection(request) as conn:
        order = conn.execute(
            """SELECT id, order_code, status FROM public.orders
                WHERE customer_account_id = %s AND (%s::text IS NULL OR upper(order_code) = %s)
                ORDER BY created_at DESC, id DESC LIMIT 1""",
            (customer["id"], order_code, order_code),
        ).fetchone()
        if order is None:
            answer = "سفارشی با این کد در حساب شما پیدا نشد." if code else "هنوز سفارشی در حساب شما ثبت نشده است."
            return JSONResponse({"answer": answer}, headers=headers)
        items = conn.execute(
            """SELECT product_name_snapshot, color_snapshot, quantity FROM public.order_items
                WHERE order_id = %s ORDER BY id""", (order["id"],),
        ).fetchall()
    status = order_labels.get(order["status"], "در حال بررسی")
    intro = generated_reply(talk({
        "orderGuide": {"summaryOnly": True, "status": status, "itemCount": len(items)},
    }), "order_guide")
    lines = [f"سفارش {order['order_code']} در وضعیت «{status}» است."]
    if intro:
        lines.insert(0, intro)
    if items:
        lines.append("اقلام سفارش")
        for item in items:
            color = f" ({item['color_snapshot']})" if item["color_snapshot"] else ""
            quantity = str(item["quantity"]).translate(persian_digits)
            lines.append(f"• {item['product_name_snapshot']}{color}، {quantity} عدد")
    return JSONResponse({"answer": "\n".join(lines)}, headers=headers)


def product_support_context(query: str, request: Request) -> tuple[list[dict], list[dict]]:
    message = normalize_support_text(query)
    words = set(re.findall(r"[^\W_]+", message))
    categories = {
        key: names for key, names in catalog_aliases.items()
        if any(name in message for name in (key, *names))
    }
    with customer_connection(request) as conn:
        rows = conn.execute(
            """SELECT p.product_id, p.name, p.brand, p.category, left(p.description, 400) AS description,
                      v.variant_id, v.color, v.unit_price_toman, v.available_stock > 0 AS available
                 FROM public.products p
                 JOIN public.product_variants v ON p.product_id = v.product_id
                WHERE p.active AND v.active
                ORDER BY p.name, p.product_id, (v.available_stock > 0) DESC, v.id""",
        ).fetchall()
    ranked = {}
    variants = {}
    for row in rows:
        name = normalize_support_text(row["name"])
        brand = normalize_support_text(row["brand"] or "")
        category = normalize_support_text(row["category"] or "")
        color = normalize_support_text(row["color"] or "")
        variants.setdefault(row["product_id"], []).append({
            "color": row["color"], "priceToman": row["unit_price_toman"], "available": row["available"],
        })
        terms = set(re.findall(r"[^\W_]+", " ".join((name, brand, category, color))))
        category_match = category in categories or any(
            alias in name or alias == category for group in categories.values() for alias in group
        )
        matches = words & terms
        if words and not matches and not category_match:
            continue
        score = len(matches) + 2 * bool(category_match) + 3 * bool(color and color in message)
        if name in message:
            score += 5
        if row["product_id"] not in ranked or score > ranked[row["product_id"]][0]:
            ranked[row["product_id"]] = (score, row)
    ranked_rows = sorted(ranked.values(), key=lambda entry: entry[0], reverse=True)
    best = ranked_rows[0][0] if ranked_rows else 0
    matches = [row for score, row in ranked_rows if score == best][:4]
    facts = [{
        "name": row["name"], "description": row["description"],
        "variants": variants[row["product_id"]][:12],
    } for row in matches]
    links = [{"label": row["name"], "path": "/products/" + quote(row["variant_id"], safe="")} for row in matches]
    links.append({"label": "مشاهدهٔ همهٔ محصولات", "path": "/products"})
    return facts, links


def support_webhook(url: str, token: str, payload: dict) -> dict:
    call = WebRequest(url, method="POST", data=json.dumps(payload).encode(), headers={
        "Content-Type": "application/json", "Accept": "application/json", "X-Shop-Token": token,
    })
    try:
        with auth_http.open(call, timeout=16) as reply:
            result = json.loads(reply.read(64 * 1024))
            return result if isinstance(result, dict) else {}
    except (OSError, ValueError):
        return {}


def generated_reply(result: dict, category: str) -> str:
    reply = result.get("reply")
    if result.get("category") != category or not isinstance(reply, str):
        return ""
    reply = reply.strip()[:1000]
    if category != "intent" and reply.startswith(("{", "[", "\x60\x60\x60")):
        return ""
    return reply


def support_customer(request: Request) -> dict | None:
    access = request.cookies.get("pinora_access", "")
    if not re.fullmatch(r"shop_a_[A-Za-z0-9_-]{43}", access):
        return None
    try:
        return require_checkout_customer(request, access)
    except HTTPException as error:
        if error.status_code != 401:
            raise
        return None


@router.post("/shop/support")
def ask_support(payload: SupportMessage, request: Request):
    global _window
    upstream = urlsplit(os.getenv("N8N_ORDERS_WEBHOOK_URL", ""))
    token = os.getenv("N8N_SUPPORT_WEBHOOK_TOKEN", "")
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
    if (upstream.scheme != "https" or not upstream.hostname or upstream.username or upstream.password
            or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token)):
        raise HTTPException(503, detail="SUPPORT_UNAVAILABLE")
    url = f"https://{upstream.netloc}/webhook/shop/support"

    def talk(body: dict) -> dict:
        return support_webhook(url, token, body)

    classification = generated_reply(talk({"intentQuery": payload.message}), "intent")
    try:
        route = json.loads(re.sub(r"^\x60{3}(?:json)?\s*|\s*\x60{3}$", "", classification))
    except ValueError:
        route = {}
    if not isinstance(route, dict):
        route = {}
    intent = route.get("intent")

    if intent == "product":
        query = route.get("query")
        facts, links = product_support_context(query[:200] if isinstance(query, str) else "", request)
        answer = generated_reply(talk({"productGuide": facts, "productQuestion": payload.message}), "product_guide")
        if not answer:
            if facts:
                lines = ["این گزینه‌ها را در فروشگاه پیدا کردم."]
                for product in facts:
                    lines.append(product["name"])
                    for variant in product["variants"]:
                        color = f"{variant['color']}، " if variant["color"] else ""
                        price = f"{variant['priceToman']:,}".translate(persian_digits)
                        status = "موجود" if variant["available"] else "ناموجود"
                        lines.append(f"• {color}{price} تومان، {status}")
                answer = "\n".join(lines)
            else:
                answer = "محصولی مطابق سؤال پیدا نشد. می‌توانید کاتالوگ را ببینید یا نام دقیق‌تری بفرستید."
        return {"answer": answer, "links": links}

    if intent == "order_lookup":
        return order_support_answer(normalize_support_text(payload.message), request, talk)

    if intent == "order_help":
        help_text = ("محصول را به سبد اضافه کنید و بعد وارد حساب شوید تا سفارش را ثبت کنید. "
                     "برای پیگیری، کد سفارش را همین‌جا بفرستید.")
        answer = generated_reply(talk({
            "orderGuide": {"facts": help_text, "question": payload.message},
        }), "order_guide")
        return {"answer": answer or help_text}

    if intent == "clarify":
        return {"answer": "سلام! دربارهٔ کدام محصول یا سفارش می‌خواهید بپرسید؟"}

    if intent != "manager":
        raise HTTPException(503, detail="SUPPORT_UNAVAILABLE")

    ref = uuid4()
    result = talk({"message": payload.message, "ticketRef": str(ref), "followUp": True})
    if not generated_reply(result, "manager"):
        raise HTTPException(503, detail="SUPPORT_UNAVAILABLE")
    customer = support_customer(request) if request.headers.get("X-Store-Action") == "customer" else None
    guest = request.cookies.get("pinora_support", "")
    if not re.fullmatch(r"[A-Za-z0-9_-]{43}", guest):
        guest = token_urlsafe(32)
    with customer_connection(request) as conn:
        row = conn.execute(
            """INSERT INTO public.support_tickets (customer_id, guest_hash, question, telegram_ref)
               VALUES (%s, %s, %s, %s) RETURNING id""",
            (customer["id"] if customer else None, None if customer else sha256(guest.encode()).hexdigest(),
             payload.message, ref),
        ).fetchone()
    response = JSONResponse({
        "answer": "درخواستت ثبت شد. پاسخ مدیر در بخش پشتیبانی نمایش داده می‌شود.",
        "ticketId": row["id"],
    }, headers={"Cache-Control": "no-store"})
    if not customer:
        response.set_cookie("pinora_support", guest, max_age=30 * 86400, secure=True,
                            httponly=True, samesite="strict", path="/shop/support")
    return response


@router.get("/shop/support/tickets")
def customer_tickets(request: Request) -> JSONResponse:
    customer = support_customer(request)
    guest = request.cookies.get("pinora_support", "")
    guest_hash = sha256(guest.encode()).hexdigest() if re.fullmatch(r"[A-Za-z0-9_-]{43}", guest) else None
    if not customer and not guest_hash:
        raise HTTPException(401, detail={"code": "CUSTOMER_LOGIN_REQUIRED"})
    with customer_connection(request) as conn:
        rows = conn.execute(
            """SELECT t.id, t.parent_id, root.closed_at, t.question, t.created_at, t.reply, t.answered_by, t.answered_at
               FROM public.support_tickets t JOIN public.support_tickets root ON root.id = COALESCE(t.parent_id, t.id)
               WHERE t.customer_id = %s OR t.guest_hash = %s ORDER BY t.id DESC LIMIT 100""",
            (customer["id"] if customer else None, guest_hash),
        ).fetchall()
    return JSONResponse(jsonable_encoder(rows), headers={"Cache-Control": "no-store"})


def notify_support_followup(message: str, ref: str) -> None:
    origin = urlsplit(os.getenv("N8N_ORDERS_WEBHOOK_URL", ""))
    token = os.getenv("N8N_SUPPORT_WEBHOOK_TOKEN", "")
    if origin.scheme != "https" or not origin.hostname or origin.username or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        return
    call = WebRequest(f"https://{origin.netloc}/webhook/shop/support", method="POST",
                      data=json.dumps({"message": message, "ticketRef": ref, "followUp": True}).encode(),
                      headers={"Content-Type": "application/json", "X-Shop-Token": token})
    try:
        with auth_http.open(call, timeout=30):
            pass
    except OSError:
        pass


def support_owner(request: Request) -> tuple[int | None, str | None]:
    customer = support_customer(request)
    guest = request.cookies.get("pinora_support", "")
    digest = sha256(guest.encode()).hexdigest() if re.fullmatch(r"[A-Za-z0-9_-]{43}", guest) else None
    if not customer and not digest:
        raise HTTPException(401, detail={"code": "CUSTOMER_LOGIN_REQUIRED"})
    return customer["id"] if customer else None, digest


@router.post("/shop/support/tickets/{ticket_id}/messages", status_code=201)
def add_support_followup(ticket_id: int, payload: SupportMessage, request: Request,
                         background: BackgroundTasks, _: Annotated[Literal["customer"], Header(alias="X-Store-Action")]) -> dict:
    owner = support_owner(request)
    ref = uuid4()
    with customer_connection(request) as conn:
        root = conn.execute(
            """SELECT id, closed_at, customer_id, guest_hash FROM public.support_tickets
               WHERE id = %s AND parent_id IS NULL AND (customer_id = %s OR guest_hash = %s) FOR UPDATE""",
            (ticket_id, *owner),
        ).fetchone()
        if not root:
            raise HTTPException(404, detail={"code": "TICKET_NOT_FOUND"})
        last = conn.execute(
            "SELECT answered_at FROM public.support_tickets WHERE id = %s OR parent_id = %s ORDER BY id DESC LIMIT 1",
            (ticket_id, ticket_id),
        ).fetchone()
        if root["closed_at"] or not last["answered_at"]:
            raise HTTPException(409, detail={"code": "TICKET_CLOSED_OR_WAITING"})
        row = conn.execute(
            """INSERT INTO public.support_tickets (customer_id, guest_hash, question, telegram_ref, parent_id)
               VALUES (%s, %s, %s, %s, %s) RETURNING id""",
            (root["customer_id"], root["guest_hash"], payload.message, ref, ticket_id),
        ).fetchone()
    background.add_task(notify_support_followup, payload.message, str(ref))
    return {"id": row["id"]}


@router.post("/shop/support/tickets/{ticket_id}/close")
def close_customer_ticket(ticket_id: int, request: Request,
                          _: Annotated[Literal["customer"], Header(alias="X-Store-Action")]) -> dict:
    owner = support_owner(request)
    with customer_connection(request) as conn:
        row = conn.execute(
            """UPDATE public.support_tickets SET closed_at = COALESCE(closed_at, now())
               WHERE id = %s AND parent_id IS NULL AND (customer_id = %s OR guest_hash = %s) RETURNING id""",
            (ticket_id, *owner),
        ).fetchone()
        if not row:
            raise HTTPException(404, detail={"code": "TICKET_NOT_FOUND"})
    return {"ok": True}
