BEGIN;

CREATE OR REPLACE FUNCTION public.claim_customer_email()
RETURNS TABLE (email TEXT, purpose TEXT, lease_id UUID)
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    scheduled_at TIMESTAMPTZ;
BEGIN
    SELECT d.next_send_at INTO scheduled_at
    FROM public.customer_email_dispatch d
    WHERE d.id = 1
    FOR UPDATE;

    IF NOT FOUND OR scheduled_at > now() THEN
        RETURN;
    END IF;

    RETURN QUERY
    WITH due AS (
        SELECT q.email, q.purpose
        FROM public.customer_email_queue q
        WHERE q.state IN ('pending', 'sending') AND q.next_attempt_at <= now()
          AND (q.purpose = 'login') = EXISTS (
              SELECT 1 FROM auth.users u
              WHERE lower(u.email) = q.email AND u.email_confirmed_at IS NOT NULL
                AND NOT u.is_anonymous AND u.deleted_at IS NULL
          )
        ORDER BY q.requested_at, q.email, q.purpose
        LIMIT 1 FOR UPDATE OF q SKIP LOCKED
    )
    UPDATE public.customer_email_queue q
    SET state = 'sending', lease_id = gen_random_uuid(),
        next_attempt_at = now() + interval '10 minutes'
    FROM due
    WHERE (q.email, q.purpose) = (due.email, due.purpose)
    RETURNING q.email, q.purpose, q.lease_id;

    IF FOUND THEN
        UPDATE public.customer_email_dispatch d
        SET next_send_at = now() + interval '5 minutes'
        WHERE d.id = 1;
    END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.finish_customer_email(p_lease UUID, p_result TEXT)
RETURNS TABLE (state TEXT)
LANGUAGE sql
SET search_path = pg_catalog, public, pg_temp
AS $$
    UPDATE public.customer_email_queue q
    SET state = CASE WHEN p_result = 'SENT' THEN 'sent'
                     WHEN q.attempts + 1 >= 6 THEN 'failed' ELSE 'pending' END,
        attempts = q.attempts + (p_result <> 'SENT')::INTEGER,
        last_error = CASE WHEN p_result <> 'SENT' THEN p_result END,
        sent_at = CASE WHEN p_result = 'SENT' THEN now() ELSE q.sent_at END,
        lease_id = NULL,
        next_attempt_at = now() + CASE
            WHEN p_result = 'SENT' OR q.attempts + 1 >= 6 THEN interval '30 minutes'
            ELSE make_interval(secs => 120 * (1 << (q.attempts + 1)))
        END
    WHERE q.state = 'sending' AND q.lease_id = p_lease
      AND p_result IN ('SENT', 'GENERATE_FAILED', 'DELIVERY_FAILED')
    RETURNING q.state;
$$;

REVOKE ALL ON FUNCTION public.claim_customer_email(), public.finish_customer_email(UUID, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_customer_email(), public.finish_customer_email(UUID, TEXT)
    TO postgres;

COMMIT;
