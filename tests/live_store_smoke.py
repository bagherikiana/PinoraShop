import base64
import hashlib
import json
import os
import secrets
from http.cookiejar import CookieJar
from urllib.error import HTTPError
from urllib.request import HTTPCookieProcessor, Request, build_opener

import psycopg


ORIGIN = os.environ["SMOKE_STORE_ORIGIN"].rstrip("/")
customer_cookies, admin_cookies = CookieJar(), CookieJar()
customer = build_opener(HTTPCookieProcessor(customer_cookies))
admin = build_opener(HTTPCookieProcessor(admin_cookies))
guest = build_opener()


def call(client, path, status=200, *, method="GET", body=None, headers=None):
    headers = {"Accept": "application/json", **(headers or {})}
    if body is not None:
        headers["Content-Type"] = "application/json"
    req = Request(ORIGIN + path, method=method, headers=headers,
                  data=None if body is None else json.dumps(body).encode())
    try:
        response = client.open(req, timeout=30)
    except HTTPError as error:
        response = error
    with response:
        assert response.code == status, (path, response.code, status)
        raw = response.read()
        return json.loads(raw) if raw else None


tag = secrets.token_hex(8)
username = "smoke-" + tag
mobile = "0998" + str(secrets.randbelow(10**7)).zfill(7)
password = secrets.token_urlsafe(24)
admin_token = secrets.token_urlsafe(32)
customer_headers = {"X-Store-Action": "customer"}

with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True, connect_timeout=7) as conn:
    conn.execute(
        """INSERT INTO public.admin_identities (channel, external_id, display_name, panel_token_sha256)
           VALUES ('admin_panel', %s, 'Temporary smoke test', %s)""",
        (username, hashlib.sha256(admin_token.encode()).hexdigest()),
    )
    try:
        session = call(customer, "/auth/signup", 201, method="POST", headers=customer_headers,
                       body={"username": username, "mobile": mobile, "password": password})
        assert session["user"]["displayName"] == username and "accessToken" not in session
        assert call(customer, "/auth/me")["mobile"] == mobile
        call(customer, "/auth/logout", 204, method="POST", headers=customer_headers)
        call(customer, "/auth/me", 401)
        call(customer, "/auth/login", method="POST", headers=customer_headers,
             body={"mobile": mobile, "password": password})
        call(customer, "/auth/refresh", method="POST", headers=customer_headers)
        assert call(customer, "/checkout/orders/latest") is None
        call(customer, "/checkout/orders", 422, method="POST", headers=customer_headers, body={})
        print("PASS customer signup, login, refresh, checkout validation and authenticated tracking")

        review = "Temporary smoke review " + tag
        call(customer, "/site/reviews", 201, method="POST", headers=customer_headers,
             body={"name": username, "comment": review})
        assert not any(row["comment"] == review for row in call(guest, "/site/reviews"))

        authorization = base64.b64encode(f"{username}:{admin_token}".encode()).decode()
        call(admin, "/admin/api/session", method="POST",
             headers={"Authorization": "Basic " + authorization, "X-Admin-Action": "session"})
        for path in ("/admin/api/orders", "/admin/accounts", "/admin/members", "/admin/site",
                     "/admin/faqs", "/admin/reports/orders", "/admin/product-copy", "/admin/incidents"):
            assert isinstance(call(admin, path), dict)
            call(guest, path, 401)
        row = next(item for item in call(admin, "/admin/api/reviews") if item["comment"] == review)
        call(admin, "/admin/api/reviews/" + str(row["id"]), method="PUT",
             headers={"X-Admin-Action": "review"}, body={"status": "rejected"})
        assert not any(item["comment"] == review for item in call(admin, "/admin/api/reviews"))
        call(admin, "/admin/api/session", method="DELETE", headers={"X-Admin-Action": "session"})
        call(admin, "/admin/api/orders", 401)
        print("PASS shared admin session, all management JSON tabs, guest protection and review moderation")
    finally:
        conn.execute("DELETE FROM public.store_admin_sessions WHERE admin_external_id = %s", (username,))
        conn.execute("""DELETE FROM public.store_reviews WHERE customer_id IN
                     (SELECT id FROM public.customers WHERE mobile = %s AND username = %s)""", (mobile, username))
        conn.execute("DELETE FROM public.customers WHERE mobile = %s AND username = %s", (mobile, username))
        conn.execute("DELETE FROM public.admin_identities WHERE channel = 'admin_panel' AND external_id = %s", (username,))
