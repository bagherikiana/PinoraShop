ALTER TABLE public.support_tickets
    ADD COLUMN IF NOT EXISTS answered_channel text
    CHECK (answered_channel IN ('telegram', 'admin_panel'));
