BEGIN;

CREATE TABLE IF NOT EXISTS public.order_telegram_messages (
    order_id BIGINT NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
    chat_id BIGINT NOT NULL,
    message_id BIGINT NOT NULL CHECK (message_id > 0),
    PRIMARY KEY (order_id, chat_id, message_id),
    UNIQUE (chat_id, message_id)
);

ALTER TABLE public.order_telegram_messages ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.order_telegram_messages FROM PUBLIC, anon, authenticated;

COMMIT;
