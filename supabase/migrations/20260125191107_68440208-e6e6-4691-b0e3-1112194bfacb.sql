-- Update lock_withdrawal_funds to record balance before/after
CREATE OR REPLACE FUNCTION public.lock_withdrawal_funds(
  p_user_id uuid, 
  p_amount numeric, 
  p_fee numeric, 
  p_recipient_phone text, 
  p_external_ref text
)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_total_debit NUMERIC;
  v_current_balance NUMERIC;
  v_current_commission_balance NUMERIC;
  v_balance_before NUMERIC;
  v_balance_after NUMERIC;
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
    v_balance_before := v_current_commission_balance;
    v_balance_after := v_current_commission_balance - v_total_debit;
    
    IF v_current_commission_balance < v_total_debit THEN
      RETURN json_build_object('success', false, 'error', 'Insufficient commission balance');
    END IF;
    
    -- Debit commission_balance atomically
    UPDATE wallets
    SET commission_balance = commission_balance - v_total_debit,
        updated_at = now()
    WHERE user_id = p_user_id;
  ELSE
    v_balance_before := v_current_balance;
    v_balance_after := v_current_balance - v_total_debit;
    
    IF v_current_balance < v_total_debit THEN
      RETURN json_build_object('success', false, 'error', 'Insufficient balance');
    END IF;
    
    -- Debit regular balance atomically
    UPDATE wallets
    SET balance = balance - v_total_debit,
        updated_at = now()
    WHERE user_id = p_user_id;
  END IF;
  
  -- Create escrow record with balance tracking
  INSERT INTO withdrawal_escrow (
    user_id, amount, fee, total_debit, recipient_phone, external_ref, 
    balance_before, balance_after
  )
  VALUES (
    p_user_id, p_amount, p_fee, v_total_debit, p_recipient_phone, p_external_ref,
    v_balance_before, v_balance_after
  )
  RETURNING id INTO v_escrow_id;
  
  RETURN json_build_object(
    'success', true,
    'escrow_id', v_escrow_id,
    'amount', p_amount,
    'fee', p_fee,
    'total_debit', v_total_debit,
    'is_commission_payout', v_is_commission_payout,
    'balance_before', v_balance_before,
    'balance_after', v_balance_after
  );
END;
$function$;