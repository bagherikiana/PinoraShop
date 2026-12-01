BEGIN;

CREATE OR REPLACE FUNCTION public.decide_order(
    p_order_id BIGINT,
    p_decision TEXT,
    p_source TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
    v_order public.orders%ROWTYPE;
    v_item RECORD;
    v_available_delta BIGINT;
    v_reserved_delta BIGINT;
    v_final_status TEXT;
    v_now TIMESTAMPTZ := NOW();
BEGIN
    IF p_decision NOT IN ('approve', 'reject') THEN
        RETURN jsonb_build_object('ok', FALSE, 'code', 'INVALID_DECISION');
    END IF;

    IF p_source NOT IN ('telegram', 'admin_api') THEN
        RETURN jsonb_build_object('ok', FALSE, 'code', 'INVALID_DECISION_SOURCE');
    END IF;

    SELECT * INTO v_order
    FROM public.orders
    WHERE id = p_order_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('ok', FALSE, 'code', 'ORDER_NOT_FOUND');
    END IF;

    IF v_order.status <> 'pending_confirmation' THEN
        RETURN jsonb_build_object(
            'ok', FALSE,
            'code', 'ORDER_ALREADY_DECIDED',
            'status', v_order.status,
            'orderCode', v_order.order_code
        );
    END IF;

    FOR v_item IN
        SELECT oi.variant_id, oi.quantity
        FROM public.order_items oi
        WHERE oi.order_id = v_order.id
        ORDER BY oi.variant_id
    LOOP
        IF p_decision = 'reject' THEN
            v_available_delta := v_item.quantity;
            v_reserved_delta := -v_item.quantity;
            v_final_status := 'rejected';
        ELSE
            v_available_delta := 0;
            v_reserved_delta := -v_item.quantity;
            v_final_status := 'approved';
        END IF;

        UPDATE public.product_variants
        SET available_stock = available_stock + v_available_delta,
            reserved_stock = reserved_stock + v_reserved_delta,
            updated_at = v_now
        WHERE variant_id = v_item.variant_id
          AND reserved_stock >= v_item.quantity;

        IF NOT FOUND THEN
            RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'RESERVED_STOCK_INVARIANT';
        END IF;

        INSERT INTO public.inventory_movements (
            variant_id, order_id, available_delta, reserved_delta, reason, created_at
        ) VALUES (
            v_item.variant_id, v_order.id, v_available_delta, v_reserved_delta,
            CASE WHEN p_decision = 'reject' THEN 'order_released' ELSE 'order_approved' END,
            v_now
        );
    END LOOP;

    UPDATE public.orders
    SET status = v_final_status, updated_at = v_now
    WHERE id = v_order.id;

    INSERT INTO public.order_status_history (
        order_id, old_status, new_status, changed_at, source
    ) VALUES (
        v_order.id, v_order.status, v_final_status, v_now, p_source
    );

    RETURN jsonb_build_object(
        'ok', TRUE,
        'id', v_order.id,
        'orderCode', v_order.order_code,
        'decision', p_decision,
        'status', v_final_status,
        'updatedAt', v_now
    );
END;
$function$;

CREATE OR REPLACE FUNCTION public.decide_order_from_telegram(p_callback_data TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
    v_decision TEXT := split_part(COALESCE(p_callback_data, ''), ':', 1);
    v_id_text TEXT := split_part(COALESCE(p_callback_data, ''), ':', 2);
    v_order_id BIGINT;
BEGIN
    IF v_decision NOT IN ('approve', 'reject')
       OR v_id_text !~ '^[0-9]{1,19}$'
       OR split_part(COALESCE(p_callback_data, ''), ':', 3) <> '' THEN
        RETURN jsonb_build_object('ok', FALSE, 'code', 'INVALID_CALLBACK');
    END IF;

    BEGIN
        v_order_id := v_id_text::BIGINT;
    EXCEPTION WHEN numeric_value_out_of_range THEN
        RETURN jsonb_build_object('ok', FALSE, 'code', 'INVALID_CALLBACK');
    END;

    RETURN public.decide_order(v_order_id, v_decision, 'telegram');
END;
$function$;

REVOKE ALL ON FUNCTION public.decide_order(BIGINT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.decide_order_from_telegram(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.decide_order(BIGINT, TEXT, TEXT) TO postgres;
GRANT EXECUTE ON FUNCTION public.decide_order_from_telegram(TEXT) TO postgres;

COMMIT;
