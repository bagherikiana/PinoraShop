from __future__ import annotations

import re
import secrets
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Header, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, ConfigDict, Field, SecretStr, StringConstraints, field_validator
from psycopg.errors import UniqueViolation

from .admin_passwords import hash_panel_password
from .admin_workflows import start_admin_workflow
from .customer_auth import IranianMobile, customer_connection, fingerprint, private_headers, static_root


router = APIRouter()
cookie_name = "ai_cartel_admin_application"
ApplyAction = Annotated[Literal["admin-application"], Header(alias="X-Admin-Action")]


class AdminApplication(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120, pattern=r"^[^\x00-\x1f\x7f]+$")]
    mobile: IranianMobile


class AdminEnrollment(BaseModel):
    model_config = ConfigDict(extra="forbid")

    username: str = Field(pattern=r"^[a-z][a-z0-9_-]{2,31}$")
    password: SecretStr

    @field_validator("password")
    @classmethod
    def validate_password(cls, value: SecretStr) -> SecretStr:
        password = value.get_secret_value()
        if not 12 <= len(password) <= 128 or any(not 32 <= ord(char) <= 126 for char in password):
            raise ValueError("Use 12 to 128 printable ASCII characters for the password.")
        return value


def application_error(status: int, code: str) -> HTTPException:
    return HTTPException(status, detail={"code": code}, headers=private_headers)


def browser_token(request: Request) -> str:
    token = request.cookies.get(cookie_name, "")
    return token if re.fullmatch(r"[A-Za-z0-9_-]{43}", token) else ""


def telegram_token(token: str) -> str:
    return fingerprint("admin-telegram:" + token)[:48]


def get_application(conn, token: str, *, lock: bool = False):
    if not token:
        return None
    statement = """
        SELECT id, applicant_name, state, telegram_chat_id, expires_at <= now() AS expired
        FROM public.admin_applications WHERE browser_token_hash = %s
    """
    if lock:
        statement += " FOR UPDATE"
    return conn.execute(statement, (fingerprint(token),)).fetchone()


def notify_approvers(application_id) -> None:
    try:
        start_admin_workflow("admin-applications", {"id": str(application_id)})
    except HTTPException:
        # The application stays pending. The status page allows an explicit retry.
        return


@router.get("/admin/apply", include_in_schema=False)
def application_page() -> FileResponse:
    return FileResponse(static_root / "admin_application.html", headers=private_headers)


@router.get("/admin/apply/client.js", include_in_schema=False)
def application_script() -> FileResponse:
    return FileResponse(static_root / "admin_application.js", media_type="text/javascript")


@router.post("/admin/apply", status_code=202)
def submit_application(
    request: Request, application: AdminApplication, background: BackgroundTasks, _: ApplyAction
) -> JSONResponse:
    token = secrets.token_urlsafe(32)
    ip_hash = fingerprint("admin-apply:" + (request.client.host if request.client else "unknown"))
    with customer_connection(request) as conn:
        conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s, 0))", (ip_hash,))
        if conn.execute(
            "SELECT count(*) AS attempts FROM public.admin_applications WHERE ip_hash = %s AND created_at > now() - interval '1 day'",
            (ip_hash,),
        ).fetchone()["attempts"] >= 5:
            raise application_error(429, "ADMIN_APPLICATION_RATE_LIMIT")
        previous = get_application(conn, browser_token(request))
        if previous and previous["state"] in ("pending", "approved") and not previous["expired"]:
            raise application_error(409, "ADMIN_APPLICATION_ALREADY_OPEN")
        conn.execute(
            "UPDATE public.admin_applications SET state = 'expired' WHERE state IN ('pending', 'approved') AND expires_at <= now()"
        )
        row = conn.execute(
            """
            INSERT INTO public.admin_applications (applicant_name, mobile, browser_token_hash, telegram_token_hash, ip_hash)
            VALUES (%s, %s, %s, %s, %s)
            ON CONFLICT (mobile) WHERE state IN ('pending', 'approved', 'active') DO NOTHING
            RETURNING id
            """,
            (application.name, application.mobile, fingerprint(token), fingerprint(telegram_token(token)), ip_hash),
        ).fetchone()
        if row is None:
            raise application_error(409, "ADMIN_APPLICATION_CANNOT_START")
    background.add_task(notify_approvers, row["id"])
    response = JSONResponse({"state": "pending"}, status_code=202, headers=private_headers)
    response.set_cookie(cookie_name, token, max_age=7 * 24 * 3600, path="/admin/apply", httponly=True,
                        samesite="strict", secure=request.url.scheme == "https")
    return response


@router.get("/admin/apply/status")
def application_status(request: Request) -> JSONResponse:
    token = browser_token(request)
    if not token:
        return JSONResponse({"state": "new"}, headers=private_headers)
    with customer_connection(request) as conn:
        row = get_application(conn, token)
        if row is None or (row["expired"] and row["state"] != "active"):
            return JSONResponse({"state": "new"}, headers=private_headers)
        info = {"state": row["state"]}
        if row["state"] == "pending":
            info["notified"] = conn.execute(
                """SELECT count(*) AS sent FROM public.admin_application_notifications
                   WHERE application_id = %s AND telegram_message_id IS NOT NULL""",
                (row["id"],),
            ).fetchone()["sent"]
        if row["state"] == "approved":
            info["telegramLinked"] = bool(row["telegram_chat_id"])
            if not row["telegram_chat_id"]:
                info["telegramUrl"] = "https://t.me/TheAICartel_bot?start=adm_" + telegram_token(token)
    return JSONResponse(info, headers=private_headers)


@router.post("/admin/apply/retry", status_code=202)
def retry_application_notice(request: Request, background: BackgroundTasks, _: ApplyAction) -> JSONResponse:
    with customer_connection(request) as conn:
        row = get_application(conn, browser_token(request))
        if not row or row["state"] != "pending" or row["expired"]:
            raise application_error(409, "ADMIN_APPLICATION_NOT_PENDING")
        waiting = conn.execute(
            """SELECT count(*) FILTER (WHERE telegram_message_id IS NOT NULL) AS sent,
                      COALESCE(bool_or(telegram_message_id IS NULL AND lease_until > now()), false) AS in_progress
               FROM public.admin_application_notifications WHERE application_id = %s""", (row["id"],)
        ).fetchone()
        if waiting["in_progress"] or waiting["sent"] >= 3:
            return JSONResponse({"state": "pending"}, status_code=202, headers=private_headers)
        scheduled = conn.execute(
            """UPDATE public.admin_applications
               SET next_notification_at = now() + INTERVAL '1 minute'
               WHERE id = %s AND state = 'pending' AND next_notification_at <= now()
               RETURNING id""", (row["id"],)
        ).fetchone()
        if scheduled is None:
            raise application_error(429, "ADMIN_APPLICATION_RETRY_LATER")
    background.add_task(notify_approvers, row["id"])
    return JSONResponse({"state": "pending"}, status_code=202, headers=private_headers)


@router.post("/admin/apply/finish", status_code=201)
def finish_admin_enrollment(request: Request, enrollment: AdminEnrollment, _: ApplyAction) -> JSONResponse:
    with customer_connection(request) as conn:
        row = get_application(conn, browser_token(request), lock=True)
        if not row or row["state"] != "approved" or row["expired"] or not row["telegram_chat_id"]:
            raise application_error(403, "ADMIN_APPLICATION_NOT_READY")
        panel = conn.execute(
            """
            INSERT INTO public.admin_identities
                (channel, external_id, display_name, panel_password_scrypt, created_by_panel_admin)
            SELECT 'admin_panel', %s, %s, %s, approver.external_id
            FROM public.admin_applications application
            JOIN public.admin_identities approver ON approver.id = application.approved_by
            WHERE application.id = %s
            ON CONFLICT (channel, external_id) DO NOTHING RETURNING id
            """,
            (enrollment.username, row["applicant_name"], hash_panel_password(enrollment.password.get_secret_value()), row["id"]),
        ).fetchone()
        if panel is None:
            raise application_error(409, "ADMIN_USERNAME_EXISTS")
        try:
            conn.execute(
                """INSERT INTO public.admin_identities (channel, external_id, display_name, linked_panel_id)
                   VALUES ('telegram', %s, %s, %s)""",
                (row["telegram_chat_id"], row["applicant_name"], panel["id"]),
            )
        except UniqueViolation:
            raise application_error(409, "ADMIN_TELEGRAM_CHAT_EXISTS") from None
        conn.execute("UPDATE public.admin_applications SET state = 'active', panel_admin_id = %s WHERE id = %s",
                     (panel["id"], row["id"]))
    return JSONResponse({"state": "active"}, status_code=201, headers=private_headers)
