-- Add supplier/hotel booking confirmation reference number to purchase_orders
ALTER TABLE purchase_orders
ADD COLUMN IF NOT EXISTS confirmation_number TEXT;
