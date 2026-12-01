BEGIN;

CREATE TABLE IF NOT EXISTS public.customer_email_queue (
    email TEXT NOT NULL,
    purpose TEXT NOT NULL CHECK (purpose IN ('signup', 'login')),
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'sending', 'sent', 'failed')),
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    lease_id UUID,
    sent_at TIMESTAMPTZ,
    last_error TEXT,
    PRIMARY KEY (email, purpose)
);

CREATE INDEX IF NOT EXISTS customer_email_queue_due_idx
    ON public.customer_email_queue (next_attempt_at, requested_at)
    WHERE state IN ('pending', 'sending');

CREATE TABLE IF NOT EXISTS public.customer_email_dispatch (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    next_send_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

INSERT INTO public.customer_email_dispatch (id) VALUES (1)
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.customer_email_queue ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customer_email_dispatch ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_email_queue, public.customer_email_dispatch FROM PUBLIC, anon, authenticated;

COMMIT;
