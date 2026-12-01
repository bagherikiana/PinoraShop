BEGIN;

CREATE OR REPLACE FUNCTION public.create_order_from_n8n(p_payload JSONB)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
    v_order_code TEXT := NULLIF(BTRIM(p_payload->>'orderCode'), '');
    v_customer JSONB := p_payload->'customer';
    v_submitted_amount BIGINT;
    v_fingerprint TEXT := MD5(p_payload::TEXT);
    v_order orders%ROWTYPE;
    v_created BOOLEAN := FALSE;
    v_input JSONB;
    v_variant_id TEXT;
    v_product_id TEXT;
    v_quantity INTEGER;
    v_quantity_check INTEGER;
    v_variant RECORD;
    v_quantities JSONB := '{}'::JSONB;
    v_request RECORD;
    v_snapshot JSONB;
    v_snapshots JSONB := '[]'::JSONB;
    v_item JSONB;
    v_total BIGINT := 0;
    v_order_id BIGINT;
    v_now TIMESTAMPTZ := NOW();
    v_response_items JSONB;
BEGIN
    IF v_order_code IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'ORDER_CODE_REQUIRED';
    END IF;
    IF jsonb_typeof(v_customer) IS DISTINCT FROM 'object'
       OR NULLIF(BTRIM(v_customer->>'name'), '') IS NULL
       OR NULLIF(BTRIM(v_customer->>'phone'), '') IS NULL
       OR NULLIF(BTRIM(v_customer->>'address'), '') IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'CUSTOMER_FIELDS_REQUIRED';
    END IF;
    IF jsonb_typeof(p_payload->'items') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'ORDER_ITEMS_REQUIRED';
    END IF;
    IF jsonb_array_length(p_payload->'items') = 0 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'ORDER_ITEMS_REQUIRED';
    END IF;
    IF jsonb_array_length(p_payload->'items') > 100 THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'TOO_MANY_ORDER_ITEMS';
    END IF;
    IF p_payload ? 'submittedAmount' AND p_payload->'submittedAmount' <> 'null'::JSONB THEN
        v_submitted_amount := (p_payload->>'submittedAmount')::BIGINT;
        IF v_submitted_amount < 0 THEN
            RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_SUBMITTED_AMOUNT';
        END IF;
    END IF;

    PERFORM pg_advisory_xact_lock(hashtextextended(v_order_code, 0));

    SELECT * INTO v_order
    FROM orders
    WHERE order_code = v_order_code
    FOR UPDATE;

    IF FOUND THEN
        IF v_order.request_fingerprint <> v_fingerprint THEN
            RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'ORDER_CODE_CONFLICT';
        END IF;
    ELSE
        FOR v_input IN SELECT value FROM jsonb_array_elements(p_payload->'items') AS items(value)
        LOOP
            IF v_input ? 'quantity' THEN
                v_quantity := (v_input->>'quantity')::INTEGER;
            ELSE
                v_quantity := 0;
            END IF;
            IF v_quantity IS NULL OR v_quantity <= 0 OR v_quantity > 10000 THEN
                RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_ITEM_QUANTITY';
            END IF;

            v_variant_id := NULLIF(BTRIM(v_input->>'variantId'), '');
            v_product_id := NULLIF(BTRIM(v_input->>'productId'), '');
            IF v_variant_id IS NULL AND v_product_id IS NULL THEN
                RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'PRODUCT_REFERENCE_REQUIRED';
            END IF;

            IF v_variant_id IS NOT NULL THEN
                SELECT v.*, p.name AS product_name, p.active AS product_active
                INTO v_variant
                FROM product_variants v
                JOIN products p ON p.product_id = v.product_id
                WHERE v.variant_id = v_variant_id;
                IF NOT FOUND OR NOT v_variant.active OR NOT v_variant.product_active THEN
                    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'VARIANT_UNAVAILABLE';
                END IF;
                IF v_product_id IS NOT NULL AND v_product_id <> v_variant.product_id THEN
                    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'VARIANT_PRODUCT_MISMATCH';
                END IF;
            ELSE
                SELECT min(candidate.variant_id), count(*)
                INTO v_variant_id, v_quantity_check
                FROM (
                    SELECT v.variant_id
                    FROM product_variants v
                    JOIN products p ON p.product_id = v.product_id
                    WHERE v.product_id = v_product_id AND v.active AND p.active
                    LIMIT 2
                ) AS candidate;
                IF v_quantity_check = 0 THEN
                    RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'PRODUCT_UNAVAILABLE';
                ELSIF v_quantity_check > 1 THEN
                    RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'VARIANT_REQUIRED';
                END IF;
            END IF;

            v_quantity := v_quantity + COALESCE((v_quantities->>v_variant_id)::INTEGER, 0);
            v_quantities := jsonb_set(v_quantities, ARRAY[v_variant_id], to_jsonb(v_quantity), TRUE);
        END LOOP;

        FOR v_request IN
            SELECT key AS variant_id, value::INTEGER AS quantity
            FROM jsonb_each_text(v_quantities)
            ORDER BY key COLLATE "C"
        LOOP
            SELECT v.*, p.name AS product_name, p.active AS product_active
            INTO v_variant
            FROM product_variants v
            JOIN products p ON p.product_id = v.product_id
            WHERE v.variant_id = v_request.variant_id
            FOR UPDATE OF v;
            IF NOT FOUND OR NOT v_variant.active OR NOT v_variant.product_active THEN
                RAISE EXCEPTION USING ERRCODE = 'P0002', MESSAGE = 'VARIANT_UNAVAILABLE';
            END IF;
            IF v_variant.available_stock < v_request.quantity THEN
                RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'INSUFFICIENT_STOCK';
            END IF;

            v_total := v_total + (v_variant.unit_price_toman * v_request.quantity);
            v_snapshot := jsonb_build_object(
                'productId', v_variant.product_id,
                'variantId', v_variant.variant_id,
                'sku', v_variant.sku,
                'productName', v_variant.product_name,
                'color', v_variant.color,
                'attributes', v_variant.attributes,
                'unitPriceToman', v_variant.unit_price_toman,
                'quantity', v_request.quantity,
                'lineTotalToman', v_variant.unit_price_toman * v_request.quantity
            );
            v_snapshots := v_snapshots || jsonb_build_array(v_snapshot);
        END LOOP;

        INSERT INTO orders (
            order_code, customer, submitted_amount, total_amount_toman,
            status, request_fingerprint, created_at, updated_at
        ) VALUES (
            v_order_code, v_customer, v_submitted_amount, v_total,
            'pending_confirmation', v_fingerprint, v_now, v_now
        ) RETURNING * INTO v_order;
        v_order_id := v_order.id;

        FOR v_item IN SELECT value FROM jsonb_array_elements(v_snapshots) AS snapshots(value)
        LOOP
            INSERT INTO order_items (
                order_id, product_id, variant_id, sku_snapshot, product_name_snapshot,
                color_snapshot, attributes_snapshot, unit_price_toman, quantity, line_total_toman
            ) VALUES (
                v_order_id, v_item->>'productId', v_item->>'variantId',
                v_item->>'sku', v_item->>'productName', v_item->>'color', v_item->'attributes',
                (v_item->>'unitPriceToman')::BIGINT, (v_item->>'quantity')::INTEGER,
                (v_item->>'lineTotalToman')::BIGINT
            );
            UPDATE product_variants
            SET available_stock = available_stock - (v_item->>'quantity')::BIGINT,
                reserved_stock = reserved_stock + (v_item->>'quantity')::BIGINT,
                updated_at = v_now
            WHERE variant_id = v_item->>'variantId';
            INSERT INTO inventory_movements (
                variant_id, order_id, available_delta, reserved_delta, reason, created_at
            ) VALUES (
                v_item->>'variantId', v_order_id,
                -((v_item->>'quantity')::BIGINT), (v_item->>'quantity')::BIGINT,
                'order_reserved', v_now
            );
        END LOOP;

        INSERT INTO order_status_history (order_id, old_status, new_status, changed_at, source)
        VALUES (v_order_id, NULL, 'pending_confirmation', v_now, 'n8n');
        v_created := TRUE;
    END IF;

    SELECT COALESCE(jsonb_agg(jsonb_build_object(
        'productId', product_id,
        'variantId', variant_id,
        'sku', sku_snapshot,
        'productName', product_name_snapshot,
        'color', color_snapshot,
        'attributes', attributes_snapshot,
        'unitPriceToman', unit_price_toman,
        'quantity', quantity,
        'lineTotalToman', line_total_toman
    ) ORDER BY product_name_snapshot, sku_snapshot), '[]'::JSONB)
    INTO v_response_items
    FROM order_items
    WHERE order_id = v_order.id;

    RETURN jsonb_build_object(
        'id', v_order.id,
        'orderCode', v_order.order_code,
        'customer', v_order.customer,
        'items', v_response_items,
        'submittedAmount', v_order.submitted_amount,
        'totalAmountToman', v_order.total_amount_toman,
        'currency', 'TOMAN',
        'status', v_order.status,
        'createdAt', v_order.created_at,
        'updatedAt', v_order.updated_at,
        'created', v_created,
        'submittedAmountMatches', CASE
            WHEN v_order.submitted_amount IS NULL THEN NULL
            ELSE v_order.submitted_amount = v_order.total_amount_toman
        END
    );
END;
$function$;

REVOKE EXECUTE ON FUNCTION public.create_order_from_n8n(JSONB)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_from_n8n(JSONB) TO postgres;

ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.orders, public.order_items, public.order_status_history, public.inventory_movements
    FROM PUBLIC, anon, authenticated;

CREATE INDEX IF NOT EXISTS product_variants_active_product_sku_idx
    ON public.product_variants (product_id, sku) WHERE active;
CREATE INDEX IF NOT EXISTS orders_created_id_idx
    ON public.orders (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS orders_status_created_id_idx
    ON public.orders (status, created_at DESC, id DESC);

DROP INDEX IF EXISTS public.orders_created_idx;
DROP INDEX IF EXISTS public.orders_status_created_idx;

COMMIT;
