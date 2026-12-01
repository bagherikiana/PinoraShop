BEGIN;

CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

ALTER TABLE public.customers ADD COLUMN email_verified_at TIMESTAMPTZ;
ALTER TABLE public.inbound_webhook_tokens
    DROP CONSTRAINT inbound_webhook_tokens_endpoint_check,
    ADD CONSTRAINT inbound_webhook_tokens_endpoint_check CHECK (
        endpoint IN ('orders', 'support', 'faq-index', 'product-copy', 'admin-applications', 'customer-email-verification')
    );

CREATE TABLE public.customer_email_verifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    customer_id BIGINT NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
    email TEXT NOT NULL CHECK (length(email) BETWEEN 3 AND 254 AND email = lower(email)),
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','sending','sent','verified','closed','failed')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    next_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ,
    otp_hash TEXT,
    lease UUID,
    send_attempts SMALLINT NOT NULL DEFAULT 0,
    verify_attempts SMALLINT NOT NULL DEFAULT 0
);
CREATE INDEX email_verification_due ON public.customer_email_verifications(next_at)
    WHERE state IN ('pending','sending');
CREATE INDEX email_verification_by_customer ON public.customer_email_verifications(customer_id, requested_at DESC);
CREATE INDEX email_verification_by_address ON public.customer_email_verifications(email, requested_at DESC);
CREATE UNIQUE INDEX email_verification_one_open ON public.customer_email_verifications(customer_id)
    WHERE state IN ('pending','sending','sent');

ALTER TABLE public.customer_email_verifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.customer_email_verifications FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.claim_customer_email_verification(p_id UUID DEFAULT NULL)
RETURNS TABLE (email TEXT, lease UUID, code TEXT)
LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $function$
DECLARE
    candidate UUID;
    sample BIGINT;
    otp TEXT;
BEGIN
    FOR candidate IN
        SELECT v.id FROM public.customer_email_verifications v
        WHERE (p_id IS NULL OR v.id = p_id)
          AND v.state IN ('pending','sending') AND v.next_at <= now()
          AND v.send_attempts < 4 AND v.requested_at > now() - interval '24 hours'
        ORDER BY v.next_at, v.id
        LIMIT 10 FOR UPDATE SKIP LOCKED
    LOOP
        LOOP
            sample := ('x' || left(replace(gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint;
            EXIT WHEN sample < 4294000000;
        END LOOP;
        otp := lpad((sample % 1000000)::text, 6, '0');
        RETURN QUERY
        UPDATE public.customer_email_verifications v SET state = 'sending', lease = gen_random_uuid(),
            otp_hash = extensions.crypt(otp, extensions.gen_salt('bf', 10)),
            expires_at = NULL, verify_attempts = 0, send_attempts = v.send_attempts + 1,
            next_at = now() + interval '15 minutes'
        WHERE v.id = candidate
        RETURNING v.email, v.lease, otp;
    END LOOP;
END;
$function$;

CREATE FUNCTION public.finish_customer_email_verification(p_lease UUID, p_delivered BOOLEAN)
RETURNS BOOLEAN LANGUAGE sql SET search_path = pg_catalog, public
AS $function$
    WITH finished AS (
        UPDATE public.customer_email_verifications v
        SET state = CASE WHEN p_delivered THEN 'sent' WHEN send_attempts >= 4 THEN 'failed' ELSE 'pending' END,
            expires_at = CASE WHEN p_delivered THEN now() + interval '10 minutes' ELSE NULL END,
            next_at = CASE WHEN p_delivered THEN now() + interval '1 minute'
                           ELSE now() + interval '1 hour' * send_attempts END,
            otp_hash = CASE WHEN p_delivered THEN otp_hash ELSE NULL END,
            lease = NULL
        WHERE v.lease = p_lease AND v.state = 'sending'
        RETURNING 1
    )
    SELECT EXISTS (SELECT FROM finished);
$function$;

REVOKE ALL ON FUNCTION public.claim_customer_email_verification(UUID),
    public.finish_customer_email_verification(UUID,BOOLEAN) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_customer_email_verification(UUID),
    public.finish_customer_email_verification(UUID,BOOLEAN) TO postgres;

COMMIT;
