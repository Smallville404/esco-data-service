-- Add submitted_transaction_id column to pending_manual_topups
ALTER TABLE public.pending_manual_topups 
ADD COLUMN IF NOT EXISTS submitted_transaction_id TEXT;

-- Create index for faster lookup by transaction ID
CREATE INDEX IF NOT EXISTS idx_pending_manual_topups_submitted_tx_id 
ON public.pending_manual_topups(submitted_transaction_id) 
WHERE submitted_transaction_id IS NOT NULL;

-- Create unmatched_momo_payments table for storing payments without matching topup requests
CREATE TABLE IF NOT EXISTS public.unmatched_momo_payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  transaction_id TEXT NOT NULL UNIQUE,
  amount NUMERIC NOT NULL,
  sender_name TEXT,
  reference TEXT,
  raw_message TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  matched_topup_id UUID REFERENCES public.pending_manual_topups(id),
  matched_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Create index on transaction_id for fast lookups
CREATE INDEX IF NOT EXISTS idx_unmatched_momo_payments_tx_id 
ON public.unmatched_momo_payments(transaction_id);

-- Create index on status for filtering
CREATE INDEX IF NOT EXISTS idx_unmatched_momo_payments_status 
ON public.unmatched_momo_payments(status);

-- Enable RLS
ALTER TABLE public.unmatched_momo_payments ENABLE ROW LEVEL SECURITY;

-- Super admins can view/manage all unmatched payments
DROP POLICY IF EXISTS "Super admins can manage unmatched payments" ON public.unmatched_momo_payments;

CREATE POLICY "Super admins can manage unmatched payments"
ON public.unmatched_momo_payments
FOR ALL
USING (
  EXISTS (
    SELECT 1 FROM public.profiles 
    WHERE id = auth.uid() AND role = 'super_admin'
  )
);

-- Create trigger for updated_at
CREATE TRIGGER update_unmatched_momo_payments_updated_at
BEFORE UPDATE ON public.unmatched_momo_payments
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Create function to verify transaction ID and match with pending topup
CREATE OR REPLACE FUNCTION public.verify_transaction_id(
  p_user_id UUID,
  p_topup_id UUID,
  p_transaction_id TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pending_topup RECORD;
  v_unmatched_payment RECORD;
BEGIN
  -- First verify the topup belongs to the user and is pending
  SELECT * INTO v_pending_topup
  FROM pending_manual_topups
  WHERE id = p_topup_id 
    AND user_id = p_user_id 
    AND status = 'pending'
    AND expires_at > now();
    
  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'No valid pending topup found for this user'
    );
  END IF;
  
  -- Check if this transaction ID is already used
  IF EXISTS (
    SELECT 1 FROM pending_manual_topups 
    WHERE momo_transaction_id = p_transaction_id 
    AND status = 'credited'
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This transaction ID has already been used'
    );
  END IF;
  
  -- Check if there's an unmatched payment with this transaction ID
  SELECT * INTO v_unmatched_payment
  FROM unmatched_momo_payments
  WHERE transaction_id = p_transaction_id
    AND status = 'pending';
  
  IF FOUND THEN
    -- Verify amount matches (with small tolerance)
    IF ABS(v_unmatched_payment.amount - v_pending_topup.amount) > 1 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'Amount mismatch: payment was for GHS ' || v_unmatched_payment.amount || ' but topup is for GHS ' || v_pending_topup.amount
      );
    END IF;
    
    -- Process the topup immediately
    PERFORM process_manual_topup(
      v_pending_topup.reference_code,
      p_transaction_id,
      COALESCE(v_unmatched_payment.sender_name, 'MTN MoMo')
    );
    
    -- Mark unmatched payment as matched
    UPDATE unmatched_momo_payments
    SET status = 'matched',
        matched_topup_id = p_topup_id,
        matched_at = now()
    WHERE id = v_unmatched_payment.id;
    
    RETURN jsonb_build_object(
      'success', true,
      'message', 'Payment matched and wallet credited!',
      'amount', v_unmatched_payment.amount,
      'immediate', true
    );
  ELSE
    -- No unmatched payment found yet - store the transaction ID for future matching
    UPDATE pending_manual_topups
    SET submitted_transaction_id = p_transaction_id,
        updated_at = now()
    WHERE id = p_topup_id;
    
    RETURN jsonb_build_object(
      'success', true,
      'message', 'Transaction ID saved. Your wallet will be credited when we receive the payment.',
      'pending', true
    );
  END IF;
END;
$$;