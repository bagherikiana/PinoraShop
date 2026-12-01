BEGIN;

ALTER TABLE public.admin_identities
    ADD COLUMN IF NOT EXISTS panel_token_sha256 TEXT
    CHECK (
        panel_token_sha256 IS NULL OR
        (channel = 'admin_panel' AND panel_token_sha256 ~ '^[0-9a-f]{64}$')
    );

ALTER TABLE public.admin_identities ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_identities FROM PUBLIC, anon, authenticated;

COMMIT;
