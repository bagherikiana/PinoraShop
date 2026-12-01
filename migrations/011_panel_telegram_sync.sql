BEGIN;

ALTER TABLE public.order_telegram_messages
    ADD COLUMN IF NOT EXISTS panel_synced_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS panel_sync_attempts INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS panel_sync_next_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS order_telegram_messages_panel_sync_idx
    ON public.order_telegram_messages (panel_sync_next_at, order_id, chat_id, message_id)
    WHERE panel_synced_at IS NULL AND panel_sync_attempts < 6;

COMMIT;
