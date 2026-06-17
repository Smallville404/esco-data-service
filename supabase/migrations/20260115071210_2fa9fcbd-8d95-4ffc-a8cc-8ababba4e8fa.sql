-- Add description and audit fields to transactions table
ALTER TABLE public.transactions
ADD COLUMN IF NOT EXISTS description text,
ADD COLUMN IF NOT EXISTS balance_before numeric,
ADD COLUMN IF NOT EXISTS balance_after numeric,
ADD COLUMN IF NOT EXISTS initiated_by uuid REFERENCES public.profiles(id),
ADD COLUMN IF NOT EXISTS initiated_by_name text,
ADD COLUMN IF NOT EXISTS ip_address text,
ADD COLUMN IF NOT EXISTS related_order_id uuid,
ADD COLUMN IF NOT EXISTS metadata jsonb DEFAULT '{}'::jsonb;

-- Add index for faster lookups by user
CREATE INDEX IF NOT EXISTS idx_transactions_user_id_created_at ON public.transactions(user_id, created_at DESC);

-- Create a function to auto-generate descriptions for existing transactions
CREATE OR REPLACE FUNCTION public.generate_transaction_description(
  p_type text,
  p_amount numeric,
  p_phone_number text DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_refund_reason text DEFAULT NULL
) RETURNS text AS $$
DECLARE
  v_description text;
BEGIN
  CASE p_type
    WHEN 'credit' THEN
      IF p_reference ILIKE '%manual%' OR p_reference ILIKE '%instant%' THEN
        v_description := 'Wallet top-up via ' || COALESCE(p_reference, 'deposit');
      ELSE
        v_description := 'Wallet credit - ' || COALESCE(p_reference, 'System credit');
      END IF;
    WHEN 'debit' THEN
      IF p_phone_number IS NOT NULL THEN
        v_description := 'Data bundle purchase for ' || p_phone_number;
      ELSE
        v_description := 'Wallet debit - ' || COALESCE(p_reference, 'System debit');
      END IF;
    WHEN 'refund' THEN
      v_description := 'Refund: ' || COALESCE(p_refund_reason, 'Order refunded');
    WHEN 'commission' THEN
      v_description := 'Commission earned - ' || COALESCE(p_reference, 'Transaction commission');
    WHEN 'purchase' THEN
      v_description := 'Data bundle purchase' || CASE WHEN p_phone_number IS NOT NULL THEN ' for ' || p_phone_number ELSE '' END;
    ELSE
      v_description := p_type || ' - ' || COALESCE(p_reference, 'Transaction');
  END CASE;
  
  RETURN v_description;
END;
$$ LANGUAGE plpgsql STABLE SET search_path = public;

-- Backfill descriptions for existing transactions that don't have one
UPDATE public.transactions
SET description = public.generate_transaction_description(type::text, amount, phone_number, reference, refund_reason)
WHERE description IS NULL;

-- Create trigger to auto-set description if not provided
CREATE OR REPLACE FUNCTION public.set_transaction_description()
RETURNS TRIGGER AS $$
BEGIN
  -- Auto-generate description if not provided
  IF NEW.description IS NULL THEN
    NEW.description := public.generate_transaction_description(NEW.type::text, NEW.amount, NEW.phone_number, NEW.reference, NEW.refund_reason);
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

DROP TRIGGER IF EXISTS trg_set_transaction_description ON public.transactions;
CREATE TRIGGER trg_set_transaction_description
  BEFORE INSERT ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.set_transaction_description();

-- Comment on columns for documentation
COMMENT ON COLUMN public.transactions.description IS 'Human-readable description of the transaction purpose';
COMMENT ON COLUMN public.transactions.balance_before IS 'Wallet balance before this transaction';
COMMENT ON COLUMN public.transactions.balance_after IS 'Wallet balance after this transaction';
COMMENT ON COLUMN public.transactions.initiated_by IS 'User ID who initiated this transaction';
COMMENT ON COLUMN public.transactions.initiated_by_name IS 'Cached name of the user who initiated this transaction';
COMMENT ON COLUMN public.transactions.ip_address IS 'IP address from where the transaction was initiated';
COMMENT ON COLUMN public.transactions.related_order_id IS 'Related order/transaction ID if applicable';
COMMENT ON COLUMN public.transactions.metadata IS 'Additional metadata as JSON';