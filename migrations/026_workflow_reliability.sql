BEGIN;

CREATE TABLE public.order_telegram_claims (
    order_id BIGINT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    chat_id BIGINT NOT NULL,
    lease_until TIMESTAMPTZ NOT NULL,
    PRIMARY KEY (order_id, chat_id)
);

ALTER TABLE public.order_telegram_claims ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_telegram_claims FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.claim_order_telegram_recipients(p_order_id BIGINT)
RETURNS TABLE (chat_id TEXT)
LANGUAGE sql
SET search_path = pg_catalog, public, pg_temp
AS $$
    INSERT INTO public.order_telegram_claims AS claim (order_id, chat_id, lease_until)
    SELECT p_order_id, admin.external_id::BIGINT, now() + interval '10 minutes'
    FROM public.admin_identities admin
    WHERE admin.channel = 'telegram' AND admin.active AND admin.external_id ~ '^[1-9][0-9]{0,15}$'
      AND EXISTS (SELECT FROM public.orders o WHERE o.id = p_order_id AND o.status = 'pending_confirmation')
      AND NOT EXISTS (
          SELECT FROM public.order_telegram_messages m
          WHERE m.order_id = p_order_id AND m.chat_id::TEXT = admin.external_id
      )
    ORDER BY admin.external_id::BIGINT
    ON CONFLICT (order_id, chat_id) DO UPDATE SET lease_until = EXCLUDED.lease_until
    WHERE claim.lease_until <= now()
    RETURNING claim.chat_id::TEXT;
$$;

CREATE FUNCTION public.canonical_order_phone(p_phone TEXT)
RETURNS TEXT
LANGUAGE sql IMMUTABLE STRICT
SET search_path = pg_catalog
AS $$
    SELECT regexp_replace(
        regexp_replace(translate(p_phone, '۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789'), '[^0-9]', '', 'g'),
        '^(0098|98)(9[0-9]{9})$', '0\2'
    );
$$;

CREATE OR REPLACE FUNCTION public.claim_customer_email()
RETURNS TABLE (email TEXT, purpose TEXT, lease_id UUID)
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    scheduled_at TIMESTAMPTZ;
BEGIN
    SELECT d.next_send_at INTO scheduled_at
    FROM public.customer_email_dispatch d WHERE d.id = 1 FOR UPDATE;

    IF NOT FOUND OR scheduled_at > now() THEN
        RETURN;
    END IF;

    RETURN QUERY
    WITH due AS (
        SELECT q.email, q.purpose
        FROM public.customer_email_queue q
        WHERE q.purpose = 'login'
          AND q.state IN ('pending', 'sending') AND q.next_attempt_at <= now()
          AND EXISTS (
              SELECT FROM auth.users u
              WHERE lower(u.email) = q.email AND u.email_confirmed_at IS NOT NULL
                AND NOT u.is_anonymous AND u.deleted_at IS NULL
          )
        ORDER BY q.requested_at, q.email
        LIMIT 1 FOR UPDATE OF q SKIP LOCKED
    )
    UPDATE public.customer_email_queue q
    SET state = 'sending', lease_id = gen_random_uuid(), next_attempt_at = now() + interval '10 minutes'
    FROM due
    WHERE (q.email, q.purpose) = (due.email, due.purpose)
    RETURNING q.email, q.purpose, q.lease_id;

    IF FOUND THEN
        UPDATE public.customer_email_dispatch d SET next_send_at = now() + interval '5 minutes' WHERE d.id = 1;
    END IF;
END;
$$;

REVOKE ALL ON FUNCTION public.claim_order_telegram_recipients(BIGINT), public.canonical_order_phone(TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_order_telegram_recipients(BIGINT), public.canonical_order_phone(TEXT)
    TO postgres;

COMMIT;
