BEGIN;

ALTER TABLE public.admin_identities
    ADD COLUMN IF NOT EXISTS linked_panel_id BIGINT,
    ADD CONSTRAINT admin_identities_linked_panel_fk
        FOREIGN KEY (linked_panel_id) REFERENCES public.admin_identities (id),
    ADD CONSTRAINT admin_identities_linked_panel_role
        CHECK (linked_panel_id IS NULL OR (channel = 'telegram' AND linked_panel_id <> id));

CREATE UNIQUE INDEX admin_identities_linked_panel_unique
    ON public.admin_identities (linked_panel_id)
    WHERE linked_panel_id IS NOT NULL;

COMMIT;
