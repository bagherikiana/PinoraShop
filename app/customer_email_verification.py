from __future__ import annotations

import json
import os
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit, urlunsplit
from urllib.request import Request

from fastapi import APIRouter, BackgroundTasks, Request as APIRequest
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, EmailStr, Field, SecretStr

from .customer_auth import auth_failure, auth_http, customer_connection, private_headers, rate_limit_failure
from .shop_checkout import CheckoutCustomer
from .admin_passwords import hash_panel_password
from .customer_auth import allow_mobile_attempt, mobile_password_input


router = APIRouter(prefix="/auth/email-verification", tags=["Customer accounts"])


class EmailAddress(BaseModel):
    model_config = ConfigDict(extra="forbid")
    email: EmailStr


class VerificationCode(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str = Field(pattern=r"^[0-9]{6}$")


def kick_delivery(application_id) -> None:
    origin = urlsplit(os.getenv("N8N_ORDERS_WEBHOOK_URL", ""))
    token = os.getenv("N8N_CUSTOMER_EMAIL_VERIFICATION_TOKEN", "")
    if origin.scheme != "https" or not origin.hostname or origin.username or origin.password or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
        return
    url = urlunsplit((origin.scheme, origin.netloc, "/webhook/customer/email-verification", "", ""))
    outbound = Request(url, method="POST", data=json.dumps({"id": str(application_id)}).encode(),
                       headers={"Content-Type": "application/json", "X-Shop-Token": token})
    try:
        with auth_http.open(outbound, timeout=8):
            pass
    except HTTPError as exc:
        exc.close()
    except (URLError, OSError, ValueError):
        pass


def active_challenge(conn, customer_id, *, lock=False, purpose="verify"):
    query = """
        SELECT id, email, state, otp_hash, verify_attempts, expires_at > now() AS valid,
               requested_at > now() - interval '24 hours'
               AND (send_attempts < 4 OR (state = 'sending' AND next_at > now())) AS retryable,
               next_at > now() AS cooling_down
        FROM public.customer_email_verifications
        WHERE customer_id = %s AND purpose = %s AND state IN ('pending','sending','sent')
    """
    if lock:
        query += " FOR UPDATE"
    return conn.execute(query, (customer_id, purpose)).fetchone()


class ResetIdentity(EmailAddress):
    mobile: str = Field(pattern=r"^09[0-9]{9}$")


class ResetPassword(ResetIdentity, VerificationCode):
    password: SecretStr = Field(min_length=4, max_length=256)


def recovery_account(conn, payload):
    return conn.execute(
        """SELECT id FROM public.customers
           WHERE mobile = %s AND lower(email) = %s AND email_verified_at IS NOT NULL
             AND password_scrypt IS NOT NULL FOR UPDATE""",
        (payload.mobile, str(payload.email).lower()),
    ).fetchone()


@router.post("/reset/request", status_code=202)
def request_password_reset(request: APIRequest, payload: ResetIdentity, background: BackgroundTasks):
    allow_mobile_attempt(request, "password-reset-request", payload.mobile)
    challenge_id = None
    with customer_connection(request) as conn:
        account = recovery_account(conn, payload)
        if account:
            current = active_challenge(conn, account["id"], lock=True, purpose="reset")
            count = conn.execute(
                """SELECT count(*) AS total FROM public.customer_email_verifications
                   WHERE customer_id = %s AND purpose = 'reset' AND requested_at > now() - interval '24 hours'""",
                (account["id"],),
            ).fetchone()["total"]
            if count < 5 and not (current and (current["cooling_down"] or current["valid"])):
                if current:
                    conn.execute(
                        "UPDATE public.customer_email_verifications SET state = 'closed', otp_hash = NULL, lease = NULL WHERE id = %s",
                        (current["id"],),
                    )
                challenge_id = conn.execute(
                    """INSERT INTO public.customer_email_verifications (customer_id, email, purpose)
                       VALUES (%s, %s, 'reset') RETURNING id""",
                    (account["id"], str(payload.email).lower()),
                ).fetchone()["id"]
    if challenge_id:
        background.add_task(kick_delivery, challenge_id)
    return JSONResponse({"state": "pending"}, status_code=202, headers=private_headers)


@router.post("/reset/confirm")
def confirm_password_reset(request: APIRequest, payload: ResetPassword):
    allow_mobile_attempt(request, "password-reset-confirm", payload.mobile)
    matches = False
    with customer_connection(request) as conn:
        account = recovery_account(conn, payload)
        challenge = active_challenge(conn, account["id"], lock=True, purpose="reset") if account else None
        if challenge and challenge["state"] == "sent" and challenge["valid"] and challenge["otp_hash"] and challenge["email"] == str(payload.email).lower():
            matches = conn.execute(
                "SELECT extensions.crypt(%s,%s) = %s AS matches",
                (payload.code, challenge["otp_hash"], challenge["otp_hash"]),
            ).fetchone()["matches"]
            if matches:
                conn.execute("UPDATE public.customers SET password_scrypt = %s WHERE id = %s",
                             (hash_panel_password(mobile_password_input(payload.password)), account["id"]))
                conn.execute("DELETE FROM public.customer_sessions WHERE customer_id = %s", (account["id"],))
            conn.execute(
                """UPDATE public.customer_email_verifications
                   SET verify_attempts = verify_attempts + 1,
                       state = CASE WHEN %s OR verify_attempts >= 4 THEN 'closed' ELSE state END,
                       otp_hash = CASE WHEN %s OR verify_attempts >= 4 THEN NULL ELSE otp_hash END
                   WHERE id = %s""",
                (matches, matches, challenge["id"]),
            )
    if not matches:
        raise auth_failure(400, "PASSWORD_RESET_INVALID_CODE")
    return JSONResponse({"state": "reset"}, headers=private_headers)


@router.get("")
def verification_status(request: APIRequest, customer: CheckoutCustomer) -> JSONResponse:
    with customer_connection(request) as conn:
        account = conn.execute("SELECT email, email_verified_at FROM public.customers WHERE id = %s",
                               (customer["id"],)).fetchone()
        challenge = active_challenge(conn, customer["id"])
    pending = None
    if challenge and (challenge["valid"] or (challenge["state"] != "sent" and challenge["retryable"])):
        pending = challenge["email"]
    return JSONResponse({"email": account["email"], "verified": bool(account["email_verified_at"]),
                         "pendingEmail": pending}, headers=private_headers)


@router.post("/request", status_code=202)
def request_verification(
    request: APIRequest, customer: CheckoutCustomer, payload: EmailAddress, background: BackgroundTasks
) -> JSONResponse:
    address = str(payload.email).lower()
    with customer_connection(request) as conn:
        account = conn.execute("SELECT email, email_verified_at FROM public.customers WHERE id = %s FOR UPDATE",
                               (customer["id"],)).fetchone()
        if account["email_verified_at"] and account["email"] == address:
            return JSONResponse({"state": "verified"}, headers=private_headers)
        current = active_challenge(conn, customer["id"], lock=True)
        if current and current["email"] == address and current["state"] in ("pending", "sending") and current["retryable"]:
            return JSONResponse({"state": "pending"}, status_code=202, headers=private_headers)
        if current and current["state"] == "sent" and current["cooling_down"]:
            raise rate_limit_failure("AUTH_RATE_LIMITED", "60")
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", ("verify-email:" + address,))
        counts = conn.execute(
            """SELECT count(*) FILTER (WHERE customer_id = %s) AS account_count,
                      count(*) FILTER (WHERE email = %s) AS address_count
               FROM public.customer_email_verifications
               WHERE requested_at > now() - interval '24 hours' AND (customer_id = %s OR email = %s)""",
            (customer["id"], address, customer["id"], address),
        ).fetchone()
        if max(counts.values()) >= 5:
            raise rate_limit_failure("AUTH_RATE_LIMITED", None)
        if current:
            conn.execute("UPDATE public.customer_email_verifications SET state = 'closed', otp_hash = NULL, lease = NULL WHERE id = %s",
                         (current["id"],))
        challenge_id = conn.execute(
            "INSERT INTO public.customer_email_verifications (customer_id, email) VALUES (%s,%s) RETURNING id",
            (customer["id"], address),
        ).fetchone()["id"]
    background.add_task(kick_delivery, challenge_id)
    return JSONResponse({"state": "pending"}, status_code=202, headers=private_headers)


@router.post("/confirm")
def confirm_verification(request: APIRequest, customer: CheckoutCustomer, payload: VerificationCode) -> JSONResponse:
    with customer_connection(request) as conn:
        conn.execute("SELECT id FROM public.customers WHERE id = %s FOR UPDATE", (customer["id"],))
        challenge = active_challenge(conn, customer["id"], lock=True)
        if not challenge or challenge["state"] != "sent" or not challenge["valid"] or not challenge["otp_hash"]:
            raise auth_failure(400, "EMAIL_VERIFICATION_NOT_READY")
        matches = conn.execute("SELECT extensions.crypt(%s,%s) = %s AS matches",
                               (payload.code, challenge["otp_hash"], challenge["otp_hash"])).fetchone()["matches"]
        if matches:
            conn.execute("UPDATE public.customers SET email = %s, email_verified_at = now() WHERE id = %s",
                         (challenge["email"], customer["id"]))
            conn.execute(
                "UPDATE public.customer_email_verifications SET state = 'verified', otp_hash = NULL WHERE id = %s",
                (challenge["id"],),
            )
        else:
            conn.execute(
                """UPDATE public.customer_email_verifications
                   SET verify_attempts = verify_attempts + 1,
                       state = CASE WHEN verify_attempts >= 4 THEN 'closed' ELSE state END,
                       otp_hash = CASE WHEN verify_attempts >= 4 THEN NULL ELSE otp_hash END
                   WHERE id = %s""",
                (challenge["id"],),
            )
    if not matches:
        raise auth_failure(400, "EMAIL_VERIFICATION_WRONG_CODE")
    return JSONResponse({"email": challenge["email"], "verified": True}, headers=private_headers)
