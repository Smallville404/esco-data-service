
-- Drop existing complete_withdrawal functions (there might be multiple overloads)
DROP FUNCTION IF EXISTS public.complete_withdrawal(UUID, BOOLEAN, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.complete_withdrawal(UUID, BOOLEAN, TEXT);
DROP FUNCTION IF EXISTS public.complete_withdrawal(p_escrow_id UUID, p_success BOOLEAN, p_moolre_transaction_id TEXT, p_moolre_response JSONB);

-- Create fixed complete_withdrawal RPC to check for 'locked' status instead of 'pending'
CREATE OR REPLACE FUNCTION public.complete_withdrawal(
  p_escrow_id UUID,
  p_success BOOLEAN,
  p_moolre_transaction_id TEXT DEFAULT NULL,
  p_moolre_response JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_escrow RECORD;
  v_is_commission_payout BOOLEAN;
BEGIN
  -- Get and lock the escrow record
  SELECT * INTO v_escrow
  FROM withdrawal_escrow
  WHERE id = p_escrow_id
  FOR UPDATE;
  
  IF v_escrow IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Escrow record not found');
  END IF;
  
  -- FIXED: Check for 'locked' or 'processing' status (not 'pending')
  IF v_escrow.status NOT IN ('locked', 'processing') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Escrow already processed (status: ' || v_escrow.status || ')');
  END IF;
  
  -- Check if this is a commission payout
  v_is_commission_payout := v_escrow.external_ref ILIKE '%COMM_PAYOUT_%';
  
  IF p_success THEN
    -- Mark escrow as completed
    UPDATE withdrawal_escrow
    SET status = 'completed',
        processed_at = now(),
        moolre_transaction_id = p_moolre_transaction_id,
        moolre_response = p_moolre_response
    WHERE id = p_escrow_id;
    
    -- Create completed transaction record
    INSERT INTO transactions (user_id, amount, type, status, reference, phone_number, description)
    VALUES (
      v_escrow.user_id, 
      v_escrow.total_debit, 
      'debit', 
      'completed', 
      v_escrow.external_ref, 
      v_escrow.recipient_phone,
      CASE WHEN v_is_commission_payout 
        THEN 'Commission payout to ' || v_escrow.recipient_phone || ' (Fee: GHS ' || v_escrow.fee || ')'
        ELSE 'Withdrawal to ' || v_escrow.recipient_phone || ' (Fee: GHS ' || v_escrow.fee || ')'
      END
    );
    
    RETURN jsonb_build_object('success', true, 'status', 'completed');
  ELSE
    -- Refund the funds to appropriate balance
    IF v_is_commission_payout THEN
      UPDATE wallets
      SET commission_balance = commission_balance + v_escrow.total_debit,
          updated_at = now()
      WHERE user_id = v_escrow.user_id;
    ELSE
      UPDATE wallets
      SET balance = balance + v_escrow.total_debit,
          updated_at = now()
      WHERE user_id = v_escrow.user_id;
    END IF;
    
    -- Mark escrow as failed
    UPDATE withdrawal_escrow
    SET status = 'failed',
        processed_at = now(),
        moolre_response = p_moolre_response
    WHERE id = p_escrow_id;
    
    RETURN jsonb_build_object('success', true, 'status', 'refunded');
  END IF;
END;
$$;
