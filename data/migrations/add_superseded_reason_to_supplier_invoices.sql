-- Adds superseded_reason column to supplier_invoices so accounting can record and audit
-- why a Pro Forma / invoice was superseded (e.g. early checkout, rate amendment, replacement Final Invoice).
ALTER TABLE public.supplier_invoices
  ADD COLUMN IF NOT EXISTS superseded_reason TEXT NULL;
