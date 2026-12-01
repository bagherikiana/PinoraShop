CREATE TABLE IF NOT EXISTS public.store_carts (
    cart_hash text PRIMARY KEY,
    items jsonb NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.store_carts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_carts FROM anon, authenticated, PUBLIC;

CREATE TABLE IF NOT EXISTS public.store_admin_sessions (
    token_hash text PRIMARY KEY,
    admin_external_id text NOT NULL,
    expires_at timestamptz NOT NULL
);
ALTER TABLE public.store_admin_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_admin_sessions FROM anon, authenticated, PUBLIC;
