BEGIN;

SET LOCAL lock_timeout = '5s';

DROP TRIGGER create_customer_profile_on_signup ON auth.users;
DROP FUNCTION public.create_customer_profile();

ALTER TABLE public.customers
    ALTER COLUMN auth_user_id DROP NOT NULL,
    ADD COLUMN password_scrypt TEXT,
    ADD COLUMN last_sign_in_at TIMESTAMPTZ,
    ADD CONSTRAINT customers_identity_check CHECK ((auth_user_id IS NULL) = (password_scrypt IS NOT NULL)),
    ADD CONSTRAINT customers_password_format_check CHECK (
        password_scrypt IS NULL OR password_scrypt ~ '^scrypt-v1:[0-9a-f]{32}:[0-9a-f]{64}$'
    );

CREATE TABLE public.customer_sessions (
    customer_id BIGINT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
    access_hash TEXT PRIMARY KEY,
    refresh_hash TEXT NOT NULL UNIQUE,
    access_expires_at TIMESTAMPTZ NOT NULL,
    refresh_expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX customer_sessions_customer_idx ON public.customer_sessions (customer_id);
CREATE INDEX customer_sessions_expiry_idx ON public.customer_sessions (refresh_expires_at);

CREATE TABLE public.customer_auth_limits (
    bucket TEXT PRIMARY KEY,
    window_start TIMESTAMPTZ NOT NULL DEFAULT now(),
    attempts INTEGER NOT NULL CHECK (attempts > 0)
);

CREATE INDEX customer_auth_limits_window_idx ON public.customer_auth_limits (window_start);

ALTER TABLE public.customer_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_auth_limits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_sessions, public.customer_auth_limits FROM PUBLIC, anon, authenticated;

COMMIT;
