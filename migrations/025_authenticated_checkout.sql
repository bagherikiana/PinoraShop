BEGIN;

SET LOCAL lock_timeout = '5s';

ALTER TABLE public.orders ADD COLUMN customer_account_id BIGINT
    REFERENCES public.customers(id) ON DELETE RESTRICT;

CREATE INDEX orders_customer_created_idx
    ON public.orders(customer_account_id, created_at DESC, id DESC)
    WHERE customer_account_id IS NOT NULL;

CREATE FUNCTION public.require_order_customer()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
BEGIN
    NEW.customer_account_id := COALESCE(
        NEW.customer_account_id, NULLIF(current_setting('app.checkout_customer_id', true), '')::BIGINT
    );
    IF NEW.customer_account_id IS NULL THEN
        RAISE EXCEPTION USING ERRCODE = '23514', MESSAGE = 'CUSTOMER_LOGIN_REQUIRED';
    END IF;
    RETURN NEW;
END;
$$;

CREATE TRIGGER require_order_customer_on_insert
BEFORE INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.require_order_customer();

CREATE FUNCTION public.create_checkout_order(p_payload JSONB, p_session_hash TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
    account_id BIGINT;
    account_mobile TEXT;
    result JSONB;
    previous_account TEXT := current_setting('app.checkout_customer_id', true);
    reason TEXT;
BEGIN
    SELECT c.id, c.mobile INTO account_id, account_mobile
    FROM public.customer_sessions s
    JOIN public.customers c ON c.id = s.customer_id
    WHERE p_session_hash ~ '^[a-f0-9]{64}$'
      AND s.access_hash = p_session_hash
      AND s.access_expires_at > now() AND s.refresh_expires_at > now()
    FOR SHARE OF s;

    IF account_id IS NULL THEN
        RETURN jsonb_build_object('ok', false, 'code', 'CUSTOMER_LOGIN_REQUIRED', 'httpStatus', 401);
    END IF;

    p_payload := jsonb_set(p_payload, '{customer,phone}', to_jsonb(account_mobile));
    p_payload := p_payload || jsonb_build_object('customerAccountId', account_id);
    PERFORM set_config('app.checkout_customer_id', account_id::TEXT, true);
    result := public.create_order_from_n8n(p_payload);
    PERFORM set_config('app.checkout_customer_id', COALESCE(previous_account, ''), true);

    IF NOT EXISTS (
        SELECT FROM public.orders o
        WHERE o.id = (result->>'id')::BIGINT AND o.customer_account_id = account_id
    ) THEN
        RAISE EXCEPTION USING ERRCODE = '23505', MESSAGE = 'ORDER_CODE_CONFLICT';
    END IF;
    RETURN result || jsonb_build_object('ok', true);

EXCEPTION
    WHEN invalid_parameter_value OR no_data_found OR unique_violation OR check_violation THEN
        GET STACKED DIAGNOSTICS reason = MESSAGE_TEXT;
        IF reason IN ('ORDER_CODE_CONFLICT', 'INSUFFICIENT_STOCK') THEN
            RETURN jsonb_build_object('ok', false, 'code', reason, 'httpStatus', 409);
        ELSIF reason IN ('VARIANT_UNAVAILABLE', 'PRODUCT_UNAVAILABLE', 'VARIANT_REQUIRED',
                         'VARIANT_PRODUCT_MISMATCH', 'INVALID_ITEM_QUANTITY', 'ORDER_CODE_REQUIRED',
                         'CUSTOMER_FIELDS_REQUIRED', 'ORDER_ITEMS_REQUIRED', 'TOO_MANY_ORDER_ITEMS',
                         'PRODUCT_REFERENCE_REQUIRED', 'INVALID_SUBMITTED_AMOUNT') THEN
            RETURN jsonb_build_object('ok', false, 'code', reason, 'httpStatus', 422);
        END IF;
        RAISE;
END;
$$;

REVOKE ALL ON FUNCTION public.require_order_customer(), public.create_checkout_order(JSONB, TEXT)
    FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_checkout_order(JSONB, TEXT) TO postgres;

COMMIT;
