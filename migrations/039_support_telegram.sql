ALTER TABLE public.support_tickets ALTER COLUMN customer_id DROP NOT NULL;
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS guest_hash text;
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS telegram_ref uuid UNIQUE;
CREATE INDEX IF NOT EXISTS support_tickets_guest_idx ON public.support_tickets (guest_hash, id DESC) WHERE guest_hash IS NOT NULL;
