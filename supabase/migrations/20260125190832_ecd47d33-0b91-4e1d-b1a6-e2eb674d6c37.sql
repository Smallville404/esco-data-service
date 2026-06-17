-- Add balance tracking columns to withdrawal_escrow
ALTER TABLE public.withdrawal_escrow 
ADD COLUMN IF NOT EXISTS balance_before numeric,
ADD COLUMN IF NOT EXISTS balance_after numeric;

COMMENT ON COLUMN public.withdrawal_escrow.balance_before IS 'Commission balance before withdrawal';
COMMENT ON COLUMN public.withdrawal_escrow.balance_after IS 'Commission balance after withdrawal';