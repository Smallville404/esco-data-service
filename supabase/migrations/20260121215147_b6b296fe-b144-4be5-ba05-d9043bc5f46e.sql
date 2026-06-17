-- Add commission tracking column to storefront_orders
ALTER TABLE public.storefront_orders 
ADD COLUMN IF NOT EXISTS commission_credited BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS commission_error TEXT;

-- Create index for reconciliation queries
CREATE INDEX IF NOT EXISTS idx_storefront_orders_commission_credited 
ON public.storefront_orders (commission_credited) 
WHERE payment_status = 'completed' AND commission_credited = FALSE;