BEGIN;

CREATE TABLE IF NOT EXISTS public.inbound_webhook_tokens (
    endpoint TEXT PRIMARY KEY CHECK (endpoint IN ('orders', 'support')),
    token_sha256 TEXT NOT NULL CHECK (token_sha256 ~ '^[0-9a-f]{64}$'),
    active BOOLEAN NOT NULL DEFAULT TRUE
);

ALTER TABLE public.inbound_webhook_tokens ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.inbound_webhook_tokens FROM PUBLIC, anon, authenticated;

COMMIT;
