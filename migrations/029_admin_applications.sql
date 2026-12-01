BEGIN;

ALTER TABLE public.admin_identities
    ADD COLUMN may_approve_admins BOOLEAN NOT NULL DEFAULT FALSE,
    ADD CONSTRAINT admin_approval_panel_only CHECK (NOT may_approve_admins OR channel = 'admin_panel');

UPDATE public.admin_identities AS panel
SET may_approve_admins = TRUE
WHERE panel.channel = 'admin_panel' AND panel.external_id IN ('kiana', 'parmida', 'parimah')
  AND panel.panel_password_scrypt IS NOT NULL
  AND EXISTS (SELECT 1 FROM public.admin_identities telegram
              WHERE telegram.linked_panel_id = panel.id AND telegram.channel = 'telegram');

ALTER TABLE public.inbound_webhook_tokens
    DROP CONSTRAINT inbound_webhook_tokens_endpoint_check,
    ADD CONSTRAINT inbound_webhook_tokens_endpoint_check CHECK (
        endpoint IN ('orders', 'support', 'faq-index', 'product-copy', 'admin-applications')
    );

CREATE TABLE public.admin_applications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    applicant_name TEXT NOT NULL CHECK (length(btrim(applicant_name)) BETWEEN 1 AND 120),
    mobile TEXT NOT NULL CHECK (mobile ~ '^09[0-9]{9}$'),
    browser_token_hash TEXT NOT NULL UNIQUE,
    telegram_token_hash TEXT NOT NULL UNIQUE,
    ip_hash TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT 'pending' CHECK (state IN ('pending', 'approved', 'active', 'expired')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    expires_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '7 days',
    next_notification_at TIMESTAMPTZ NOT NULL DEFAULT now() + INTERVAL '1 minute',
    approved_by BIGINT REFERENCES public.admin_identities (id),
    approved_at TIMESTAMPTZ,
    telegram_chat_id TEXT CHECK (telegram_chat_id ~ '^[1-9][0-9]{0,15}$'),
    panel_admin_id BIGINT UNIQUE REFERENCES public.admin_identities (id)
);
CREATE UNIQUE INDEX admin_applications_current_mobile ON public.admin_applications (mobile)
    WHERE state IN ('pending', 'approved', 'active');
CREATE UNIQUE INDEX admin_applications_current_chat ON public.admin_applications (telegram_chat_id)
    WHERE state IN ('approved', 'active') AND telegram_chat_id IS NOT NULL;
CREATE INDEX admin_applications_recent_ip ON public.admin_applications (ip_hash, created_at);

CREATE TABLE public.admin_application_notifications (
    application_id UUID NOT NULL REFERENCES public.admin_applications (id) ON DELETE CASCADE,
    telegram_admin_id BIGINT NOT NULL REFERENCES public.admin_identities (id),
    lease_until TIMESTAMPTZ NOT NULL DEFAULT now(),
    telegram_message_id BIGINT,
    PRIMARY KEY (application_id, telegram_admin_id)
);
ALTER TABLE public.admin_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_application_notifications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_applications, public.admin_application_notifications FROM PUBLIC, anon, authenticated;

CREATE FUNCTION public.claim_admin_application_notifications(p_id UUID, p_token TEXT)
RETURNS TABLE (chat_id TEXT, application_id UUID, applicant_name TEXT, mobile TEXT)
LANGUAGE sql SET search_path = pg_catalog, public
AS $function$
    WITH app AS (
        SELECT a.* FROM public.admin_applications a
        WHERE a.id = p_id AND a.state = 'pending' AND a.expires_at > now()
          AND EXISTS (
            SELECT 1 FROM public.inbound_webhook_tokens t WHERE t.endpoint = 'admin-applications' AND t.active
              AND t.token_sha256 = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
          )
    ), claimed AS (
        INSERT INTO public.admin_application_notifications AS n (application_id, telegram_admin_id, lease_until)
        SELECT a.id, telegram.id, now() + INTERVAL '1 minute'
        FROM app a
        CROSS JOIN public.admin_identities telegram
        JOIN public.admin_identities panel ON panel.id = telegram.linked_panel_id
        WHERE telegram.channel = 'telegram' AND telegram.active AND panel.active AND panel.may_approve_admins
        ON CONFLICT ON CONSTRAINT admin_application_notifications_pkey DO UPDATE SET lease_until = EXCLUDED.lease_until
        WHERE n.telegram_message_id IS NULL AND n.lease_until <= now()
        RETURNING n.application_id, n.telegram_admin_id
    )
    SELECT t.external_id, a.id, a.applicant_name, a.mobile
    FROM claimed c JOIN app a ON a.id = c.application_id
    JOIN public.admin_identities t ON t.id = c.telegram_admin_id;
$function$;

CREATE FUNCTION public.approve_admin_application(p_id UUID, p_chat_id TEXT)
RETURNS TEXT LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $function$
DECLARE
    actor_id BIGINT;
BEGIN
    SELECT panel.id INTO actor_id FROM public.admin_identities telegram
    JOIN public.admin_identities panel ON panel.id = telegram.linked_panel_id
    WHERE telegram.channel = 'telegram' AND telegram.external_id = p_chat_id
      AND telegram.active AND panel.active AND panel.may_approve_admins;
    IF actor_id IS NULL THEN
        RETURN 'unauthorized';
    END IF;

    UPDATE public.admin_applications SET state = 'approved', approved_by = actor_id, approved_at = now()
    WHERE id = p_id AND state = 'pending' AND expires_at > now();
    IF FOUND THEN
        RETURN 'approved';
    END IF;
    RETURN 'closed';
END;
$function$;

CREATE FUNCTION public.link_admin_application_chat(p_token TEXT, p_chat_id TEXT)
RETURNS BOOLEAN LANGUAGE plpgsql SET search_path = pg_catalog, public
AS $function$
BEGIN
    IF p_token !~ '^[0-9a-f]{48}$' OR p_chat_id !~ '^[1-9][0-9]{0,15}$' THEN
        RETURN FALSE;
    END IF;

    UPDATE public.admin_applications a SET telegram_chat_id = p_chat_id
    WHERE a.telegram_token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
      AND a.state = 'approved' AND a.expires_at > now()
      AND (a.telegram_chat_id IS NULL OR a.telegram_chat_id = p_chat_id)
      AND NOT EXISTS (SELECT 1 FROM public.admin_identities WHERE channel = 'telegram' AND external_id = p_chat_id);
    RETURN FOUND;
EXCEPTION WHEN unique_violation THEN
    RETURN FALSE;
END;
$function$;

REVOKE ALL ON FUNCTION public.claim_admin_application_notifications(UUID,TEXT),
    public.approve_admin_application(UUID,TEXT), public.link_admin_application_chat(TEXT,TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_admin_application_notifications(UUID,TEXT),
    public.approve_admin_application(UUID,TEXT), public.link_admin_application_chat(TEXT,TEXT) TO postgres;

COMMIT;
