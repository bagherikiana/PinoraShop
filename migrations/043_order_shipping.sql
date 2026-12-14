ALTER TABLE public.orders
    ADD COLUMN IF NOT EXISTS shipped_at timestamptz,
    ADD COLUMN IF NOT EXISTS shipped_by_admin_name text;

CREATE INDEX IF NOT EXISTS orders_shipped_list_idx
    ON public.orders (created_at DESC, id DESC) WHERE shipped_at IS NOT NULL;
