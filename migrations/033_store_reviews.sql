CREATE TABLE IF NOT EXISTS public.store_reviews (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id bigint NOT NULL REFERENCES public.customers(id),
    name text NOT NULL,
    comment text NOT NULL,
    status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
    created_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (customer_id, comment)
);
ALTER TABLE public.store_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.store_reviews FROM anon, authenticated, PUBLIC;
