ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS parent_id bigint REFERENCES public.support_tickets(id) ON DELETE CASCADE;
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS closed_at timestamptz;
CREATE INDEX IF NOT EXISTS support_tickets_parent_idx ON public.support_tickets (parent_id, id);
