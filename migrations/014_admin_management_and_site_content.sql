BEGIN;

ALTER TABLE public.admin_identities
    ADD COLUMN IF NOT EXISTS created_by_panel_admin TEXT;

CREATE TABLE IF NOT EXISTS public.site_content (
    id SMALLINT PRIMARY KEY CHECK (id = 1),
    title TEXT NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 100),
    subtitle TEXT NOT NULL DEFAULT '' CHECK (length(subtitle) <= 300),
    announcement TEXT NOT NULL DEFAULT '' CHECK (length(announcement) <= 600),
    version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_by_panel_admin TEXT
);

INSERT INTO public.site_content (id, title)
VALUES (1, 'AI Cartel')
ON CONFLICT (id) DO NOTHING;

ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.site_content FROM PUBLIC, anon, authenticated;

COMMIT;
