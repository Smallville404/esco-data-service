
-- Update lock_withdrawal_funds to support commission payouts
CREATE OR REPLACE FUNCTION public.lock_withdrawal_funds(p_user_id uuid, p_amount numeric, p_fee numeric, p_recipient_phone text, p_external_ref text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total_debit NUMERIC;
  v_current_balance NUMERIC;
  v_current_commission_balance NUMERIC;
  v_escrow_id UUID;
  v_is_commission_payout BOOLEAN;
BEGIN
  v_total_debit := p_amount + p_fee;
  
  -- Check if this is a commission payout
  v_is_commission_payout := p_external_ref ILIKE '%COMM_PAYOUT_%';
  
  -- Lock the wallet row for update
  SELECT balance, COALESCE(commission_balance, 0) 
  INTO v_current_balance, v_current_commission_balance
  FROM wallets
  WHERE user_id = p_user_id
  FOR UPDATE;
  
  IF v_current_balance IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Wallet not found');
  END IF;
  
  -- Commission payouts use commission_balance, regular withdrawals use balance
  IF v_is_commission_payout THEN
    IF v_current_commission_balance < v_total_debit THEN
      RETURN json_build_object('success', false, 'error', 'Insufficient commission balance');
    END IF;
    
    -- Debit commission_balance atomically
    UPDATE wallets
    SET commission_balance = commission_balance - v_total_debit,
        updated_at = now()
    WHERE user_id = p_user_id;
  ELSE
    IF v_current_balance < v_total_debit THEN
      RETURN json_build_object('success', false, 'error', 'Insufficient balance');
    END IF;
    
    -- Debit regular balance atomically
    UPDATE wallets
    SET balance = balance - v_total_debit,
        updated_at = now()
    WHERE user_id = p_user_id;
  END IF;
  
  -- Create escrow record
  INSERT INTO withdrawal_escrow (user_id, amount, fee, total_debit, recipient_phone, external_ref)
  VALUES (p_user_id, p_amount, p_fee, v_total_debit, p_recipient_phone, p_external_ref)
  RETURNING id INTO v_escrow_id;
  
  RETURN json_build_object(
    'success', true,
    'escrow_id', v_escrow_id,
    'amount', p_amount,
    'fee', p_fee,
    'total_debit', v_total_debit,
    'is_commission_payout', v_is_commission_payout
  );
END;
$function$;

-- Update complete_withdrawal to handle refunds correctly for commission payouts
CREATE OR REPLACE FUNCTION public.complete_withdrawal(
  p_escrow_id uuid, 
  p_success boolean, 
  p_moolre_transaction_id text DEFAULT NULL,
  p_moolre_response json DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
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
    RAISE EXCEPTION 'Escrow record not found';
  END IF;
  
  IF v_escrow.status != 'pending' THEN
    RAISE EXCEPTION 'Escrow already processed';
  END IF;
  
  -- Check if this is a commission payout
  v_is_commission_payout := v_escrow.external_ref ILIKE '%COMM_PAYOUT_%';
  
  IF p_success THEN
    -- Mark escrow as completed
    UPDATE withdrawal_escrow
    SET status = 'completed',
        completed_at = now(),
        moolre_transaction_id = p_moolre_transaction_id
    WHERE id = p_escrow_id;
    
    -- Create completed transaction record
    INSERT INTO transactions (user_id, amount, type, status, reference, phone_number, description, balance_before, balance_after)
    VALUES (
      v_escrow.user_id, 
      v_escrow.amount, 
      'debit', 
      'completed', 
      v_escrow.external_ref, 
      v_escrow.recipient_phone,
      CASE WHEN v_is_commission_payout THEN 'Commission payout to MoMo' ELSE 'Withdrawal to MoMo' END,
      v_escrow.total_debit,
      0
    );
    
    -- If there's a fee, record it separately
    IF v_escrow.fee > 0 THEN
      INSERT INTO transactions (user_id, amount, type, status, reference, description)
      VALUES (
        v_escrow.user_id, 
        v_escrow.fee, 
        'fee', 
        'completed', 
        'FEE_' || v_escrow.external_ref,
        CASE WHEN v_is_commission_payout THEN 'Commission payout fee' ELSE 'Withdrawal fee' END
      );
    END IF;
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
        completed_at = now(),
        failure_reason = COALESCE(p_moolre_response::text, 'Transfer failed')
    WHERE id = p_escrow_id;
  END IF;
END;
$function$;
