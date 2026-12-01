from __future__ import annotations


def enqueue_customer_email(pool, email: str, purpose: str) -> None:
    with pool.connection() as conn:
        conn.execute(
            """
            INSERT INTO public.customer_email_queue (email, purpose)
            SELECT %s, %s
            WHERE (%s = 'login') = EXISTS (
                SELECT 1 FROM auth.users
                WHERE lower(email) = %s AND email_confirmed_at IS NOT NULL
                  AND NOT is_anonymous AND deleted_at IS NULL
            )
            ON CONFLICT (email, purpose) DO UPDATE
            SET state = 'pending', attempts = 0, requested_at = now(),
                next_attempt_at = now(), lease_id = NULL, last_error = NULL
            WHERE customer_email_queue.state IN ('sent', 'failed')
              AND customer_email_queue.next_attempt_at <= now()
            """,
            (email, purpose, purpose, email),
        )
