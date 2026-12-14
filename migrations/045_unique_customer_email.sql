CREATE OR REPLACE FUNCTION public.enforce_unique_customer_email()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
DECLARE
    address text := lower(btrim(NEW.email));
BEGIN
    IF address IS NULL THEN
        RETURN NEW;
    END IF;
    IF TG_OP = 'UPDATE' AND address IS NOT DISTINCT FROM lower(btrim(OLD.email)) THEN
        RETURN NEW;
    END IF;
    PERFORM pg_advisory_xact_lock(hashtextextended('customer-email:' || address, 0));
    IF EXISTS (
        SELECT 1 FROM public.customers
        WHERE lower(btrim(email)) = address AND id IS DISTINCT FROM NEW.id
    ) THEN
        RAISE unique_violation USING CONSTRAINT = 'customers_email_unique', MESSAGE = 'Customer email already registered';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS customers_unique_email ON public.customers;
CREATE TRIGGER customers_unique_email
BEFORE INSERT OR UPDATE OF email ON public.customers
FOR EACH ROW EXECUTE FUNCTION public.enforce_unique_customer_email();
