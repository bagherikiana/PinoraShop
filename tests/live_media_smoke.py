import base64
import hashlib
import json
import os
import secrets
from http.cookiejar import CookieJar
from urllib.request import HTTPCookieProcessor, Request, build_opener

import psycopg

from app.customer_auth import auth_http
from app.product_media import storage_settings

origin = os.environ["SMOKE_STORE_ORIGIN"].rstrip("/")
admin = "media-smoke-" + secrets.token_hex(8)
token = secrets.token_urlsafe(32)
client = build_opener(HTTPCookieProcessor(CookieJar()))
png = base64.b64decode("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aLuoAAAAASUVORK5CYII=")
url = None

with psycopg.connect(os.environ["DATABASE_URL"], autocommit=True, connect_timeout=7) as conn:
    conn.execute(
        """INSERT INTO public.admin_identities (channel, external_id, display_name, panel_token_sha256)
           VALUES ('admin_panel', %s, 'Temporary media test', %s)""",
        (admin, hashlib.sha256(token.encode()).hexdigest()),
    )
    try:
        credential = base64.b64encode(f"{admin}:{token}".encode()).decode()
        with client.open(Request(origin + "/admin/api/session", method="POST", headers={
            "Authorization": "Basic " + credential, "X-Admin-Action": "session",
        }), timeout=20) as response:
            assert response.status == 200
        with client.open(Request(origin + "/admin/api/media", method="POST", data=png, headers={
            "X-Admin-Action": "media", "Content-Type": "image/png",
        }), timeout=60) as response:
            assert response.status == 201
            url = json.load(response)["url"]
        with auth_http.open(url, timeout=20) as response:
            assert response.status == 200 and response.read() == png
        print("PASS authenticated PNG upload and public Storage download")
    finally:
        try:
            if url:
                supabase, key = storage_settings()
                path = url.removeprefix(supabase + "/storage/v1/object/public/")
                with auth_http.open(Request(supabase + "/storage/v1/object/" + path,
                                            method="DELETE", headers={"apikey": key}), timeout=20):
                    print("Temporary Storage object removed")
        finally:
            conn.execute("DELETE FROM public.store_admin_sessions WHERE admin_external_id = %s", (admin,))
            conn.execute("DELETE FROM public.admin_identities WHERE channel = 'admin_panel' AND external_id = %s", (admin,))
