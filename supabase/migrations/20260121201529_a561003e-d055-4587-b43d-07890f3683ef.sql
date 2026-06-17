-- Add idempotency_key column to transactions table for duplicate prevention
ALTER TABLE public.transactions 
ADD COLUMN IF NOT EXISTS idempotency_key TEXT;

-- Create unique index for idempotency
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_idempotency_key 
ON public.transactions(idempotency_key) 
WHERE idempotency_key IS NOT NULL;