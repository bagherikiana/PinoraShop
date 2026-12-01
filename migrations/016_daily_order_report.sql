BEGIN;

CREATE INDEX IF NOT EXISTS order_status_history_daily_approved_idx
    ON public.order_status_history (changed_at, order_id)
    WHERE new_status = 'approved';

CREATE OR REPLACE FUNCTION public.daily_order_report(p_day DATE DEFAULT NULL)
RETURNS TABLE (
    report_day DATE,
    orders_received BIGINT,
    approved_revenue_toman NUMERIC,
    pending_orders BIGINT
)
LANGUAGE sql
STABLE
SET search_path = pg_catalog, public, pg_temp
AS $function$
    WITH local_day AS (
        SELECT COALESCE(p_day, (now() AT TIME ZONE 'Asia/Tehran')::date - 1) AS day
    ), bounds AS (
        SELECT day,
               day::timestamp AT TIME ZONE 'Asia/Tehran' AS starts,
               (day + 1)::timestamp AT TIME ZONE 'Asia/Tehran' AS ends
        FROM local_day
    )
    SELECT b.day,
           (SELECT count(*) FROM public.orders o
            WHERE o.created_at >= b.starts AND o.created_at < b.ends
              AND o.order_code NOT LIKE 'TEST-%'),
           COALESCE((
               SELECT sum(o.total_amount_toman)
               FROM public.orders o
               JOIN (
                   SELECT DISTINCT h.order_id
                   FROM public.order_status_history h
                   WHERE h.new_status = 'approved' AND h.changed_at >= b.starts AND h.changed_at < b.ends
               ) a ON a.order_id = o.id
               WHERE o.order_code NOT LIKE 'TEST-%'
           ), 0),
           (SELECT count(*) FROM public.orders o
            WHERE o.status = 'pending_confirmation' AND o.order_code NOT LIKE 'TEST-%')
    FROM bounds b;
$function$;

REVOKE ALL ON FUNCTION public.daily_order_report(DATE) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.daily_order_report(DATE) TO postgres;

COMMIT;
