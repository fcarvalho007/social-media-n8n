-- Pending: apply with the migration tool only after the owner authorises installation.
-- Each send list belongs to one delivery service; egoi_lista_id holds that service's list ID.
ALTER TABLE public.nl_egoi_listas
  ADD COLUMN IF NOT EXISTS fornecedor text NOT NULL DEFAULT 'egoi';
ALTER TABLE public.nl_egoi_listas
  ADD CONSTRAINT nl_egoi_listas_fornecedor_check CHECK (fornecedor IN ('egoi', 'brevo'));
COMMENT ON COLUMN public.nl_egoi_listas.fornecedor IS 'Delivery service for this list: egoi or brevo';
