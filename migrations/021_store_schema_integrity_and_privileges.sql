BEGIN;

SET LOCAL lock_timeout = '5s';

-- The storefront reads the catalog through FastAPI. The two order decision
-- functions are called by trusted database clients after authenticating the admin.
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.products, public.product_variants
    FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.decide_order(BIGINT, TEXT, TEXT, TEXT, TEXT),
    public.decide_order_from_telegram(JSONB), public.set_support_faq_updated_at()
    FROM PUBLIC, anon, authenticated;

-- Restrict project-owned identity sequences without touching Supabase schemas.
DO $migration$
DECLARE
    table_name TEXT;
    identity_sequence TEXT;
BEGIN
    FOREACH table_name IN ARRAY ARRAY[
        'admin_identities', 'inventory_movements', 'order_items',
        'order_status_history', 'orders', 'product_copy_drafts', 'product_variants',
        'products', 'support_faqs', 'support_knowledge_staging',
        'support_knowledge_vectors', 'workflow_incidents'
    ]
    LOOP
        identity_sequence := pg_get_serial_sequence(format('public.%I', table_name), 'id');
        IF identity_sequence IS NOT NULL THEN
            EXECUTE format('REVOKE ALL ON SEQUENCE %s FROM PUBLIC, anon, authenticated', identity_sequence);
        END IF;
    END LOOP;
END;
$migration$;

-- Both order writers consolidate quantities for each variant. Enforce that
-- contract and keep catalog pairing and historical line prices consistent.
ALTER TABLE public.product_variants
    ADD CONSTRAINT product_variants_variant_product_key UNIQUE (variant_id, product_id);

ALTER TABLE public.order_items
    ADD CONSTRAINT order_items_order_variant_key UNIQUE (order_id, variant_id),
    ADD CONSTRAINT order_items_variant_product_fkey FOREIGN KEY (variant_id, product_id)
        REFERENCES public.product_variants (variant_id, product_id) ON DELETE RESTRICT,
    ADD CONSTRAINT order_items_line_total_matches_quantity
        CHECK (line_total_toman::NUMERIC = unit_price_toman::NUMERIC * quantity);

COMMIT;
