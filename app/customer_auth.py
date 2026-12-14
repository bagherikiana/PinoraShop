from __future__ import annotations

from contextlib import contextmanager
from hashlib import sha256
import hmac
import json
import logging
import os
from pathlib import Path
import re
from secrets import token_urlsafe
from typing import Annotated, Any
from urllib.error import HTTPError, URLError
from urllib.request import HTTPRedirectHandler, Request, build_opener

from fastapi import APIRouter, Depends, HTTPException, Request as APIRequest
from fastapi.responses import JSONResponse, RedirectResponse, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from psycopg import OperationalError
from psycopg.errors import UniqueViolation
from psycopg_pool import PoolTimeout
from pydantic import BaseModel, BeforeValidator, ConfigDict, EmailStr, Field, SecretStr, field_validator, model_validator

from .admin_passwords import hash_panel_password, verify_panel_password
from .customer_mail import enqueue_customer_email


router = APIRouter(prefix="/auth", tags=["Customer accounts"])
account_pages = APIRouter(include_in_schema=False)
bearer = HTTPBearer(auto_error=False)
private_headers = {"Cache-Control": "no-store"}
static_root = Path(__file__).with_name("static")
logger = logging.getLogger("uvicorn.error")
local_digits = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
mobile_access_pattern = r"shop_a_[A-Za-z0-9_-]{43}"
mobile_refresh_pattern = r"shop_r_[A-Za-z0-9_-]{43}"
dummy_password_hash = "scrypt-v1:" + "00" * 16 + ":" + "00" * 32


@account_pages.get("/account")
def account_page(next: str = "", mode: str = "") -> RedirectResponse:
    target = "/store/account"
    if next == "shop":
        target += "?next=checkout"
        if mode == "signup":
            target += "&mode=signup"
    return RedirectResponse(target, headers=private_headers)


class NoAuthRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


auth_http = build_opener(NoAuthRedirect)


def auth_failure(status: int, code: str) -> HTTPException:
    headers = private_headers | ({"WWW-Authenticate": "Bearer"} if status == 401 else {})
    return HTTPException(status_code=status, detail={"code": code}, headers=headers)


def rate_limit_failure(code: object, retry_after: str | None) -> HTTPException:
    label = "AUTH_EMAIL_RATE_LIMITED" if code == "over_email_send_rate_limit" else "AUTH_RATE_LIMITED"
    headers = private_headers.copy()
    if retry_after and re.fullmatch(r"[1-9][0-9]{0,6}", retry_after.strip()):
        headers["Retry-After"] = retry_after.strip()
    logger.info("Customer auth rate limited: %s", label)
    return HTTPException(status_code=429, detail={"code": label}, headers=headers)


def auth_request(
    path: str, *, data: dict[str, Any] | None = None, access_token: str | None = None
) -> dict[str, Any]:
    origin = os.getenv("SUPABASE_URL", "").rstrip("/")
    key = os.getenv("SUPABASE_PUBLISHABLE_KEY", "")
    if not re.fullmatch(r"https://[a-z0-9]+\.supabase\.co", origin) or not key.startswith("sb_publishable_"):
        raise auth_failure(503, "CUSTOMER_AUTH_NOT_CONFIGURED")
    headers = {"apikey": key, "Accept": "application/json"}
    if access_token:
        headers["Authorization"] = f"Bearer {access_token}"
    if data is not None:
        headers["Content-Type"] = "application/json"
    request = Request(
        origin + "/auth/v1/" + path,
        data=json.dumps(data).encode("utf-8") if data is not None else None,
        headers=headers,
    )
    try:
        with auth_http.open(request, timeout=8) as response:
            raw = response.read(128 * 1024)
        result = json.loads(raw) if raw else {}
        if not isinstance(result, dict):
            raise ValueError("Unexpected auth response")
        return result
    except HTTPError as exc:
        try:
            body = json.loads(exc.read(8192))
            code = body.get("error_code") or body.get("code") if isinstance(body, dict) else None
        except (ValueError, OSError):
            code = None
        finally:
            exc.close()
        if exc.code == 429:
            raise rate_limit_failure(code, exc.headers.get("Retry-After") if exc.headers else None) from None
        if code == "email_not_confirmed":
            raise auth_failure(403, "EMAIL_NOT_CONFIRMED") from None
        if exc.code in (400, 401, 403, 404, 422):
            error = "INVALID_LOGIN" if path == "token?grant_type=password" else "INVALID_AUTH_TOKEN"
            raise auth_failure(401, error) from None
        raise auth_failure(503, "CUSTOMER_AUTH_UNAVAILABLE") from None
    except (URLError, OSError, ValueError):
        raise auth_failure(503, "CUSTOMER_AUTH_UNAVAILABLE") from None


def normalize_mobile(value: Any) -> Any:
    return value.strip().translate(local_digits) if isinstance(value, str) else value


IranianMobile = Annotated[str, Field(pattern=r"^09[0-9]{9}$"), BeforeValidator(normalize_mobile)]


class CustomerSignup(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(min_length=1)
    mobile: IranianMobile
    email: EmailStr
    password: SecretStr = Field(min_length=4)

    @field_validator("username", mode="before")
    @classmethod
    def clean_username(cls, value: Any) -> Any:
        if isinstance(value, str):
            if "\x00" in value:
                raise ValueError("Invalid username")
            return value.strip()
        return value

class CustomerLogin(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr | None = None
    mobile: IranianMobile | None = None
    password: SecretStr = Field(min_length=1)

    @model_validator(mode="after")
    def one_identifier(self) -> CustomerLogin:
        if (self.email is None) == (self.mobile is None):
            raise ValueError("Enter a mobile number or an email")
        return self


class CustomerEmail(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: EmailStr


class CustomerEmailCode(CustomerEmail):
    code: str = Field(pattern=r"^[0-9]{6,10}$")


class RefreshInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    refreshToken: SecretStr = Field(min_length=1, max_length=4096)


class ConfirmInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    tokenHash: SecretStr = Field(min_length=1, max_length=4096)


def customer_view(user: Any) -> dict[str, Any]:
    if not isinstance(user, dict) or not isinstance(user.get("id"), str):
        raise auth_failure(503, "CUSTOMER_AUTH_UNAVAILABLE")
    metadata = user.get("user_metadata")
    metadata = metadata if isinstance(metadata, dict) else {}
    display_name = metadata.get("customer_username") or metadata.get("customer_name") or metadata.get("display_name")
    return {"id": user["id"], "email": user.get("email"), "displayName": display_name if isinstance(display_name, str) else None}


def session_view(result: dict[str, Any]) -> dict[str, Any]:
    access, refresh = result.get("access_token"), result.get("refresh_token")
    if not isinstance(access, str) or not access or not isinstance(refresh, str) or not refresh:
        raise auth_failure(503, "CUSTOMER_AUTH_UNAVAILABLE")
    return {
        "accessToken": access, "refreshToken": refresh, "expiresIn": result.get("expires_in"),
        "user": customer_view(result.get("user")),
    }


def customer_token(request: APIRequest, credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(bearer)]) -> str:
    token = credentials.credentials if credentials else request.cookies.get("pinora_access", "")
    if not credentials and request.method not in ("GET", "HEAD") and request.headers.get("X-Store-Action") != "customer":
        raise auth_failure(403, "INVALID_AUTH_REQUEST")
    if len(token) > 8192 or not re.fullmatch(
        mobile_access_pattern + r"|[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+", token
    ):
        raise auth_failure(401, "INVALID_AUTH_TOKEN")
    return token


@contextmanager
def customer_connection(request: APIRequest):
    pool = request.app.state.panel_pool
    if pool is None:
        raise auth_failure(503, "CUSTOMER_AUTH_NOT_CONFIGURED")
    try:
        with pool.connection() as conn:
            yield conn
    except UniqueViolation as exc:
        if exc.diag.constraint_name == "customers_email_unique":
            raise auth_failure(409, "CUSTOMER_EMAIL_ALREADY_REGISTERED") from None
        raise
    except (PoolTimeout, OperationalError):
        raise auth_failure(503, "CUSTOMER_AUTH_UNAVAILABLE") from None


def fingerprint(value: str) -> str:
    return sha256(value.encode("utf-8")).hexdigest()


def mobile_password_input(password: SecretStr) -> str:
    pepper = os.getenv("CUSTOMER_PASSWORD_PEPPER", "")
    if not re.fullmatch(r"[0-9a-f]{64}", pepper):
        raise auth_failure(503, "CUSTOMER_AUTH_NOT_CONFIGURED")
    try:
        return hmac.digest(bytes.fromhex(pepper), password.get_secret_value().encode("utf-8"), "sha256").hex()
    except UnicodeEncodeError:
        raise auth_failure(422, "INVALID_SIGNUP_PASSWORD") from None


def allow_mobile_attempt(request: APIRequest, action: str, mobile: str) -> None:
    host = request.client.host if request.client else "unknown"
    limits = [(action + ":ip:" + host, 12 if action == "signup" else 40)]
    if action == "login":
        limits.append(("login:mobile:" + mobile, 5))
    with customer_connection(request) as conn:
        conn.execute("DELETE FROM public.customer_auth_limits WHERE window_start < now() - interval '1 day'")
        for bucket, maximum in limits:
            row = conn.execute(
                """
                INSERT INTO public.customer_auth_limits (bucket, attempts) VALUES (%s, 1)
                ON CONFLICT (bucket) DO UPDATE
                SET attempts = CASE WHEN customer_auth_limits.window_start <= now() - interval '15 minutes'
                                    THEN 1 ELSE customer_auth_limits.attempts + 1 END,
                    window_start = CASE WHEN customer_auth_limits.window_start <= now() - interval '15 minutes'
                                        THEN now() ELSE customer_auth_limits.window_start END
                WHERE customer_auth_limits.attempts < %s
                   OR customer_auth_limits.window_start <= now() - interval '15 minutes'
                RETURNING attempts
                """,
                (fingerprint(bucket), maximum),
            ).fetchone()
            if row is None:
                break
    if row is None:
        raise rate_limit_failure("over_request_rate_limit", "900")


def mobile_customer_view(row: dict[str, Any]) -> dict[str, Any]:
    return {"id": str(row["id"]), "email": row["email"], "displayName": row["username"], "mobile": row["mobile"]}


def mobile_session_view(row: dict[str, Any], access: str, refresh: str) -> dict[str, Any]:
    return {"accessToken": access, "refreshToken": refresh, "expiresIn": row.get("expires_in", 3600),
            "user": mobile_customer_view(row)}


def start_mobile_session(conn, customer: dict[str, Any]) -> dict[str, Any]:
    access, refresh = "shop_a_" + token_urlsafe(32), "shop_r_" + token_urlsafe(32)
    conn.execute("DELETE FROM public.customer_sessions WHERE refresh_expires_at <= now()")
    conn.execute(
        """
        INSERT INTO public.customer_sessions (customer_id, access_hash, refresh_hash, access_expires_at, refresh_expires_at)
        VALUES (%s, %s, %s, now() + interval '1 hour', now() + interval '7 days')
        """,
        (customer["id"], fingerprint(access), fingerprint(refresh)),
    )
    conn.execute("UPDATE public.customers SET last_sign_in_at = now() WHERE id = %s", (customer["id"],))
    return mobile_session_view(customer, access, refresh)


def queue_email_request(request: APIRequest, email: str, purpose: str) -> JSONResponse:
    pool = request.app.state.panel_pool
    if pool is None:
        raise auth_failure(503, "CUSTOMER_AUTH_NOT_CONFIGURED")
    try:
        enqueue_customer_email(pool, email.lower(), purpose)
    except (PoolTimeout, OperationalError):
        raise auth_failure(503, "CUSTOMER_AUTH_UNAVAILABLE") from None
    return JSONResponse({"status": "pending_email_verification"}, status_code=202, headers=private_headers)


def customer_session_response(request: APIRequest, result: dict, status_code: int = 200) -> JSONResponse:
    if request.headers.get("X-Store-Action") != "customer":
        return JSONResponse(result, status_code=status_code, headers=private_headers)
    response = JSONResponse({"user": result.get("user")}, status_code=status_code, headers=private_headers)
    for key, name, age, path in (
        ("accessToken", "pinora_access", min(int(result.get("expiresIn") or 3600), 3600), "/"),
        ("refreshToken", "pinora_refresh", 7 * 86400, "/auth/refresh"),
    ):
        if result.get(key):
            response.set_cookie(name, result[key], max_age=age, path=path, secure=True, httponly=True, samesite="strict")
    return response


@router.post("/signup", status_code=201)
def signup(request: APIRequest, payload: CustomerSignup) -> JSONResponse:
    password = mobile_password_input(payload.password)
    allow_mobile_attempt(request, "signup", payload.mobile)
    hashed = hash_panel_password(password)
    with customer_connection(request) as conn:
        customer = conn.execute(
            """
            INSERT INTO public.customers (username, mobile, email, password_scrypt)
            VALUES (%s, %s, %s, %s)
            ON CONFLICT (mobile) DO NOTHING
            RETURNING id, username, mobile, email
            """,
            (payload.username, payload.mobile, payload.email, hashed),
        ).fetchone()
        if customer is None:
            raise auth_failure(409, "CUSTOMER_ALREADY_REGISTERED")
        result = start_mobile_session(conn, customer)
    return customer_session_response(request, result, 201)


@router.post("/email-login", status_code=202)
def email_login(request: APIRequest, payload: CustomerEmail) -> JSONResponse:
    return queue_email_request(request, payload.email, "login")


@router.post("/verify-code")
def verify_email_code(request: APIRequest, payload: CustomerEmailCode) -> JSONResponse:
    result = auth_request("verify", data={"email": payload.email, "token": payload.code, "type": "email"})
    return customer_session_response(request, session_view(result))


@router.post("/confirm")
def confirm_email(request: APIRequest, payload: ConfirmInput) -> JSONResponse:
    result = auth_request("verify", data={"token_hash": payload.tokenHash.get_secret_value(), "type": "email"})
    return customer_session_response(request, session_view(result))


@router.post("/login")
def login(request: APIRequest, payload: CustomerLogin) -> JSONResponse:
    if payload.mobile is not None:
        password = mobile_password_input(payload.password)
        allow_mobile_attempt(request, "login", payload.mobile)
        with customer_connection(request) as conn:
            customer = conn.execute(
                """
                SELECT id, username, mobile, email, password_scrypt
                FROM public.customers WHERE mobile = %s AND auth_user_id IS NULL
                """,
                (payload.mobile,),
            ).fetchone()
            if not verify_panel_password(password, customer["password_scrypt"] if customer else dummy_password_hash) or not customer:
                raise auth_failure(401, "INVALID_LOGIN")
            conn.execute("DELETE FROM public.customer_auth_limits WHERE bucket = %s",
                         (fingerprint("login:mobile:" + payload.mobile),))
            result = start_mobile_session(conn, customer)
        return customer_session_response(request, result)
    result = auth_request("token?grant_type=password", data={
        "email": payload.email, "password": payload.password.get_secret_value(),
    })
    return customer_session_response(request, session_view(result))


@router.post("/refresh")
def refresh(request: APIRequest, payload: RefreshInput | None = None) -> JSONResponse:
    token = payload.refreshToken.get_secret_value() if payload else (
        request.cookies.get("pinora_refresh", "") if request.headers.get("X-Store-Action") == "customer" else ""
    )
    if not token:
        raise auth_failure(401, "INVALID_AUTH_TOKEN")
    if token.startswith("shop_r_"):
        if not re.fullmatch(mobile_refresh_pattern, token):
            raise auth_failure(401, "INVALID_AUTH_TOKEN")
        access, refresh_token = "shop_a_" + token_urlsafe(32), "shop_r_" + token_urlsafe(32)
        with customer_connection(request) as conn:
            customer = conn.execute(
                """
                UPDATE public.customer_sessions s
                SET access_hash = %s, refresh_hash = %s,
                    access_expires_at = LEAST(now() + interval '1 hour', s.refresh_expires_at)
                FROM public.customers c
                WHERE s.customer_id = c.id AND s.refresh_hash = %s AND s.refresh_expires_at > now()
                RETURNING c.id, c.username, c.mobile, c.email,
                          floor(extract(epoch FROM s.access_expires_at - now()))::integer AS expires_in
                """,
                (fingerprint(access), fingerprint(refresh_token), fingerprint(token)),
            ).fetchone()
            if customer is None:
                raise auth_failure(401, "INVALID_AUTH_TOKEN")
        return customer_session_response(request, mobile_session_view(customer, access, refresh_token))
    result = auth_request("token?grant_type=refresh_token", data={"refresh_token": token})
    return customer_session_response(request, session_view(result))


@router.get("/me")
def current_user(request: APIRequest, token: Annotated[str, Depends(customer_token)]) -> JSONResponse:
    if token.startswith("shop_a_"):
        with customer_connection(request) as conn:
            customer = conn.execute(
                """
                SELECT c.id, c.username, c.mobile, c.email
                FROM public.customer_sessions s JOIN public.customers c ON c.id = s.customer_id
                WHERE s.access_hash = %s AND s.access_expires_at > now() AND s.refresh_expires_at > now()
                """,
                (fingerprint(token),),
            ).fetchone()
        if customer is None:
            raise auth_failure(401, "INVALID_AUTH_TOKEN")
        return JSONResponse(mobile_customer_view(customer), headers=private_headers)
    return JSONResponse(customer_view(auth_request("user", access_token=token)), headers=private_headers)


@router.post("/logout", status_code=204)
def logout(request: APIRequest, token: Annotated[str, Depends(customer_token)]) -> Response:
    if token.startswith("shop_a_"):
        with customer_connection(request) as conn:
            conn.execute("DELETE FROM public.customer_sessions WHERE access_hash = %s", (fingerprint(token),))
    else:
        auth_request("logout?scope=local", data={}, access_token=token)
    response = Response(status_code=204, headers=private_headers)
    response.delete_cookie("pinora_access", path="/", secure=True, httponly=True, samesite="strict")
    response.delete_cookie("pinora_refresh", path="/auth/refresh", secure=True, httponly=True, samesite="strict")
    return response
