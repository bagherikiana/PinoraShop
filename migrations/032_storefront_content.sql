ALTER TABLE public.site_content
    ADD COLUMN IF NOT EXISTS contact jsonb NOT NULL DEFAULT '{}'::jsonb,
    ADD COLUMN IF NOT EXISTS about_paragraphs jsonb;
