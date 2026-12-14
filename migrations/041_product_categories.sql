CREATE TABLE IF NOT EXISTS public.product_categories (
    id text PRIMARY KEY,
    label text NOT NULL CHECK (char_length(label) BETWEEN 1 AND 80),
    english text NOT NULL DEFAULT '',
    created_by text,
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS product_categories_label_key ON public.product_categories
    (lower(regexp_replace(translate(label, 'يك' || chr(8204), 'یک '), '[[:space:]]+', ' ', 'g')));
INSERT INTO public.product_categories (id, label, english)
VALUES ('mascara', 'ریمل', 'Mascara'), ('lipgloss', 'لیپ‌گلاس', 'Lipgloss'),
       ('sunscreen', 'ضدآفتاب', 'Sunscreen'), ('blush', 'رژگونه', 'Blush')
ON CONFLICT DO NOTHING;
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.product_categories FROM PUBLIC, anon, authenticated;
