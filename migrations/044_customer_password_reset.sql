BEGIN;
ALTER TABLE public.customer_email_verifications
    ADD COLUMN IF NOT EXISTS purpose text NOT NULL DEFAULT 'verify'
    CHECK (purpose IN ('verify', 'reset'));
CREATE UNIQUE INDEX IF NOT EXISTS email_verification_one_open_per_purpose
    ON public.customer_email_verifications(customer_id, purpose)
    WHERE state IN ('pending','sending','sent');
DROP INDEX IF EXISTS public.email_verification_one_open;
COMMIT;
