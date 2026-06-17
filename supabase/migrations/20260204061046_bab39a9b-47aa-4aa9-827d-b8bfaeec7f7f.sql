
-- Fix remaining SECURITY DEFINER functions without search_path

-- Drop old function overloads and recreate with proper search_path
DROP FUNCTION IF EXISTS public.super_admin_complete_instant_topup(uuid, uuid);
DROP FUNCTION IF EXISTS public.super_admin_complete_manual_topup(uuid, uuid);

-- Recreate with SET search_path = public
CREATE OR REPLACE FUNCTION public.super_admin_complete_instant_topup(p_transaction_id uuid, p_admin_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  tx_record record;
  current_balance numeric;
  new_balance numeric;
  admin_role text;
BEGIN
  -- Verify caller is super admin
  SELECT role INTO admin_role FROM profiles WHERE id = p_admin_id;
  IF admin_role IS DISTINCT FROM 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Only super admins can complete topups');
  END IF;

  -- Get the pending transaction with lock
  SELECT * INTO tx_record FROM transactions 
  WHERE id = p_transaction_id 
  FOR UPDATE;

  IF tx_record IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transaction not found');
  END IF;

  IF tx_record.status = 'completed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transaction already completed');
  END IF;

  IF tx_record.type != 'credit' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only credit transactions can be completed');
  END IF;

  -- Lock and get current wallet balance
  SELECT balance INTO current_balance FROM wallets WHERE user_id = tx_record.user_id FOR UPDATE;
  
  IF current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User wallet not found');
  END IF;

  new_balance := current_balance + tx_record.amount;

  -- Update wallet balance
  UPDATE wallets SET balance = new_balance WHERE user_id = tx_record.user_id;

  -- Update transaction to completed
  UPDATE transactions 
  SET 
    status = 'completed',
    balance_before = current_balance,
    balance_after = new_balance,
    description = COALESCE(tx_record.description, '') || ' [Manually completed by admin]'
  WHERE id = p_transaction_id;

  -- Log the action
  INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_data)
  VALUES (
    p_admin_id,
    'complete_instant_topup',
    'transaction',
    p_transaction_id,
    jsonb_build_object(
      'transaction_id', p_transaction_id,
      'user_id', tx_record.user_id,
      'amount', tx_record.amount,
      'previous_balance', current_balance,
      'new_balance', new_balance
    )
  );

  RETURN jsonb_build_object(
    'success', true, 
    'new_balance', new_balance,
    'amount_credited', tx_record.amount
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.super_admin_complete_manual_topup(p_topup_id uuid, p_admin_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path = public
AS $function$
DECLARE
  topup_record record;
  current_balance numeric;
  new_balance numeric;
  admin_role text;
BEGIN
  -- Verify caller is super admin
  SELECT role INTO admin_role FROM profiles WHERE id = p_admin_id;
  IF admin_role IS DISTINCT FROM 'super_admin' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Only super admins can complete topups');
  END IF;

  -- Get the pending manual topup with lock
  SELECT * INTO topup_record FROM pending_manual_topups 
  WHERE id = p_topup_id 
  FOR UPDATE;

  IF topup_record IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Manual topup request not found');
  END IF;

  IF topup_record.status = 'credited' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Topup already credited');
  END IF;

  IF topup_record.status NOT IN ('pending', 'matched', 'expired') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot complete topup with status: ' || topup_record.status);
  END IF;

  -- Lock and get current wallet balance
  SELECT balance INTO current_balance FROM wallets WHERE user_id = topup_record.user_id FOR UPDATE;
  
  IF current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User wallet not found');
  END IF;

  new_balance := current_balance + topup_record.amount;

  -- Update wallet balance
  UPDATE wallets SET balance = new_balance WHERE user_id = topup_record.user_id;

  -- Update manual topup to credited
  UPDATE pending_manual_topups 
  SET 
    status = 'credited',
    credited_at = now(),
    updated_at = now()
  WHERE id = p_topup_id;

  -- Create a transaction record for the manual topup
  INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
  VALUES (
    topup_record.user_id,
    topup_record.amount,
    'credit',
    'completed',
    'MANUAL_' || topup_record.reference_code,
    'Wallet top-up via manual MoMo deposit [Manually completed by admin]',
    current_balance,
    new_balance
  );

  -- Log the action
  INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_data)
  VALUES (
    p_admin_id,
    'complete_manual_topup',
    'pending_manual_topup',
    p_topup_id,
    jsonb_build_object(
      'topup_id', p_topup_id,
      'user_id', topup_record.user_id,
      'amount', topup_record.amount,
      'reference_code', topup_record.reference_code,
      'previous_balance', current_balance,
      'new_balance', new_balance
    )
  );

  RETURN jsonb_build_object(
    'success', true, 
    'new_balance', new_balance,
    'amount_credited', topup_record.amount
  );
END;
$function$;
