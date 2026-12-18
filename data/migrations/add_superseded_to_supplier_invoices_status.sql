-- Ensure supplier_invoices.status allows 'Superseded' (safe if no check constraint exists)
DO $$
DECLARE
    constraint_name text;
BEGIN
    SELECT conname INTO constraint_name
    FROM pg_constraint
    WHERE conrelid = 'supplier_invoices'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) ILIKE '%status%';

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE supplier_invoices DROP CONSTRAINT %I', constraint_name);
        ALTER TABLE supplier_invoices
            ADD CONSTRAINT supplier_invoices_status_check
            CHECK (status IN ('Pending', 'Confirmed', 'Partial Paid', 'Paid', 'Disputed', 'Cancelled', 'Superseded'));
    END IF;
END $$;
