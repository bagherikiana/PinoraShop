CREATE TABLE IF NOT EXISTS public.support_tickets (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    customer_id bigint NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
    question text NOT NULL CHECK (char_length(question) BETWEEN 1 AND 1000),
    created_at timestamptz NOT NULL DEFAULT now(),
    reply text CHECK (char_length(reply) BETWEEN 1 AND 3000),
    answered_by text,
    answered_at timestamptz
);
CREATE INDEX IF NOT EXISTS support_tickets_customer_idx ON public.support_tickets (customer_id, id DESC);
CREATE INDEX IF NOT EXISTS support_tickets_open_idx ON public.support_tickets (id) WHERE answered_at IS NULL;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.support_tickets FROM PUBLIC, anon, authenticated;
