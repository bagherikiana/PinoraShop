BEGIN;

SET LOCAL lock_timeout = '5s';
LOCK TABLE public.customers IN ACCESS EXCLUSIVE MODE;

DO $migration$
BEGIN
    IF EXISTS (SELECT 1 FROM public.customers WHERE name IS NOT NULL) THEN
        RAISE EXCEPTION 'Preserve existing customer names before removing this column';
    END IF;
END;
$migration$;

ALTER TABLE public.customers
    DROP COLUMN name,
    DROP CONSTRAINT customers_username_key,
    DROP CONSTRAINT customers_username_check,
    ADD CONSTRAINT customers_username_not_blank CHECK (username ~ '[^[:space:]]');

CREATE OR REPLACE FUNCTION public.create_customer_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
    phone_digits TEXT := ltrim(NEW.phone, '+');
BEGIN
    IF phone_digits !~ '^989[0-9]{9}$' THEN
        RAISE EXCEPTION USING ERRCODE = '22023', MESSAGE = 'INVALID_CUSTOMER_MOBILE';
    END IF;
    INSERT INTO public.customers (auth_user_id, username, mobile, email)
    VALUES (
        NEW.id,
        btrim(NEW.raw_user_meta_data->>'customer_username'),
        '0' || substr(phone_digits, 3),
        NULLIF(btrim(NEW.raw_user_meta_data->>'customer_email'), '')
    );
    RETURN NEW;
END;
$function$;

COMMIT;
