BEGIN;

ALTER TABLE public.inbound_webhook_tokens
    DROP CONSTRAINT inbound_webhook_tokens_endpoint_check,
    ADD CONSTRAINT inbound_webhook_tokens_endpoint_check CHECK (
        endpoint IN ('orders', 'support', 'faq-index', 'product-copy')
    );

COMMIT;
