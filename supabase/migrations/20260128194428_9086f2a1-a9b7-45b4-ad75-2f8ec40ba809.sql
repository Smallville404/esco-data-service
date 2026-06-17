-- Add unique constraint on payment_reference to prevent duplicate orders at database level
-- This is CRITICAL for preventing race conditions between webhook and cron

-- First check if constraint already exists and drop if partial
DO $$
BEGIN
  -- Drop existing non-unique index if any
  DROP INDEX IF EXISTS idx_storefront_orders_payment_reference;
EXCEPTION WHEN OTHERS THEN
  NULL;
END $$;

-- Create unique constraint (this also creates an index)
ALTER TABLE public.storefront_orders
ADD CONSTRAINT storefront_orders_payment_reference_unique 
UNIQUE (payment_reference);

COMMENT ON CONSTRAINT storefront_orders_payment_reference_unique ON public.storefront_orders IS 
'Prevents duplicate orders from webhook/cron race conditions - only one order per payment reference';

-- Also ensure the storefront_payment_intents has unique constraint (should exist but verify)
DO $$
BEGIN
  ALTER TABLE public.storefront_payment_intents
  ADD CONSTRAINT storefront_payment_intents_payment_reference_unique 
  UNIQUE (payment_reference);
EXCEPTION WHEN duplicate_object THEN
  NULL; -- Already exists
END $$;