BEGIN;

ALTER TABLE public.admin_application_notifications
    ADD COLUMN IF NOT EXISTS approval_button_removed_at TIMESTAMPTZ;

COMMIT;
