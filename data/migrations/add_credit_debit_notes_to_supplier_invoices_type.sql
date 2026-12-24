-- data/migrations/add_credit_debit_notes_to_supplier_invoices_type.sql
-- Allows 'Credit Note' and 'Debit Note' alongside 'Pro Forma', 'Final', and 'Signed Voucher'
-- on supplier_invoices.invoice_type for enterprise hotel & supplier reconciliation.
ALTER TABLE public.supplier_invoices
  DROP CONSTRAINT IF EXISTS supplier_invoices_invoice_type_check;

ALTER TABLE public.supplier_invoices
  ADD CONSTRAINT supplier_invoices_invoice_type_check
  CHECK (invoice_type IN ('Pro Forma', 'Final', 'Signed Voucher', 'Credit Note', 'Debit Note'));
