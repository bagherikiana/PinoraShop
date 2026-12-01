BEGIN;

ALTER TABLE public.admin_identities
    ADD COLUMN IF NOT EXISTS panel_password_scrypt TEXT
    CHECK (
        panel_password_scrypt IS NULL OR (
            channel = 'admin_panel'
            AND panel_token_sha256 IS NULL
            AND panel_password_scrypt ~ '^scrypt-v1:[0-9a-f]{32}:[0-9a-f]{64}$'
        )
    );

ALTER TABLE public.admin_identities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_identities FROM PUBLIC, anon, authenticated;

COMMIT;
