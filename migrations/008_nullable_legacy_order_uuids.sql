BEGIN;

-- Migration 002 kept UUIDs for historical lookup; new rows use integer IDs.
DO $migration$
DECLARE
    v_table TEXT;
BEGIN
    FOREACH v_table IN ARRAY ARRAY[
        'orders', 'order_items', 'order_status_history', 'inventory_movements'
    ]
    LOOP
        IF EXISTS (
            SELECT 1 FROM information_schema.columns
            WHERE table_schema = 'public' AND table_name = v_table
              AND column_name = 'legacy_uuid' AND is_nullable = 'NO'
        ) THEN
            EXECUTE format('ALTER TABLE public.%I ALTER COLUMN legacy_uuid DROP NOT NULL', v_table);
        END IF;
    END LOOP;
END;
$migration$;

COMMIT;
