BEGIN;

CREATE TABLE public.customers (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    auth_user_id UUID NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
    username TEXT NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9_]{3,32}$'),
    mobile TEXT NOT NULL UNIQUE CHECK (mobile ~ '^09[0-9]{9}$'),
    email TEXT CHECK (email IS NULL OR char_length(email) BETWEEN 3 AND 254),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.customers FROM PUBLIC, anon, authenticated;
REVOKE ALL ON SEQUENCE public.customers_id_seq FROM PUBLIC, anon, authenticated;

-- Keep the Auth identity and the shop profile in the same signup transaction.
CREATE FUNCTION public.create_customer_profile()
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
    INSERT INTO public.customers (auth_user_id, name, username, mobile, email)
    VALUES (
        NEW.id,
        btrim(NEW.raw_user_meta_data->>'customer_name'),
        lower(btrim(NEW.raw_user_meta_data->>'customer_username')),
        '0' || substr(phone_digits, 3),
        NULLIF(btrim(NEW.raw_user_meta_data->>'customer_email'), '')
    );
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION public.create_customer_profile() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER create_customer_profile_on_signup
AFTER INSERT ON auth.users
FOR EACH ROW
WHEN (NULLIF(NEW.phone, '') IS NOT NULL AND NEW.raw_user_meta_data ? 'customer_username')
EXECUTE FUNCTION public.create_customer_profile();

COMMIT;
