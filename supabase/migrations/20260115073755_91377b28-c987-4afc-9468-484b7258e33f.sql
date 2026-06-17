-- Drop existing functions to avoid signature conflicts
DROP FUNCTION IF EXISTS public.debit_wallet(uuid, numeric, text, uuid, text, numeric);
DROP FUNCTION IF EXISTS public.transfer_funds(uuid, uuid, numeric, text);

-- Recreate debit_wallet with description support
CREATE OR REPLACE FUNCTION public.debit_wallet(
  p_user_id uuid, 
  p_amount numeric, 
  p_phone_number text DEFAULT NULL, 
  p_plan_id uuid DEFAULT NULL, 
  p_reference text DEFAULT NULL, 
  p_commission numeric DEFAULT NULL,
  p_description text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  current_balance numeric;
  new_balance numeric;
  tx_id uuid;
  final_description text;
BEGIN
  -- Lock the wallet row for update
  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;
  
  IF current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;
  
  IF current_balance < p_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient balance', 'available', current_balance);
  END IF;
  
  new_balance := current_balance - p_amount;
  
  -- Generate description if not provided
  final_description := COALESCE(
    p_description,
    CASE 
      WHEN p_phone_number IS NOT NULL THEN 'Data bundle purchase for ' || p_phone_number
      WHEN p_reference ILIKE '%Result Checker%' THEN p_reference
      WHEN p_reference ILIKE '%AFA%' THEN 'AFA Registration purchase'
      ELSE 'Wallet debit - ' || COALESCE(p_reference, 'Purchase')
    END
  );
  
  -- Atomic balance update
  UPDATE wallets SET balance = new_balance WHERE user_id = p_user_id;
  
  -- Create transaction record with description and balance tracking
  INSERT INTO transactions (user_id, amount, type, status, phone_number, plan_id, reference, commission_earned_by_parent, description, balance_before, balance_after)
  VALUES (p_user_id, p_amount, 'purchase', 'pending', p_phone_number, p_plan_id, p_reference, p_commission, final_description, current_balance, new_balance)
  RETURNING id INTO tx_id;
  
  RETURN jsonb_build_object(
    'success', true,
    'new_balance', new_balance,
    'transaction_id', tx_id
  );
END;
$$;

-- Recreate transfer_funds with description and balance tracking
CREATE OR REPLACE FUNCTION public.transfer_funds(
  from_user_id uuid, 
  to_user_id uuid, 
  transfer_amount numeric, 
  transfer_reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  from_balance numeric;
  to_balance numeric;
  from_new_balance numeric;
  to_new_balance numeric;
  from_description text;
  to_description text;
BEGIN
  -- Lock the wallets in a consistent order to prevent deadlocks
  PERFORM 1 FROM wallets WHERE user_id = LEAST(from_user_id, to_user_id) FOR UPDATE;
  PERFORM 1 FROM wallets WHERE user_id = GREATEST(from_user_id, to_user_id) FOR UPDATE;
  
  -- Get current balances
  SELECT balance INTO from_balance FROM wallets WHERE user_id = from_user_id;
  SELECT balance INTO to_balance FROM wallets WHERE user_id = to_user_id;
  
  IF from_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Sender wallet not found');
  END IF;
  
  IF to_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Recipient wallet not found');
  END IF;
  
  IF from_balance < transfer_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient balance', 'available', from_balance);
  END IF;
  
  from_new_balance := from_balance - transfer_amount;
  to_new_balance := to_balance + transfer_amount;
  
  -- Perform atomic updates
  UPDATE wallets SET balance = from_new_balance WHERE user_id = from_user_id;
  UPDATE wallets SET balance = to_new_balance WHERE user_id = to_user_id;
  
  -- Build descriptive references
  from_description := COALESCE(transfer_reference, 'Wallet transfer out');
  to_description := CASE 
    WHEN transfer_reference ILIKE '%Transfer to agent%' THEN 'Credit received - ' || transfer_reference
    WHEN transfer_reference ILIKE '%Debit from agent%' THEN transfer_reference
    ELSE COALESCE(transfer_reference, 'Wallet transfer in')
  END;
  
  -- Create transaction records with balance tracking
  INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
  VALUES (from_user_id, transfer_amount, 'debit', 'completed', from_description, from_description, from_balance, from_new_balance);
  
  INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
  VALUES (to_user_id, transfer_amount, 'credit', 'completed', to_description, to_description, to_balance, to_new_balance);
  
  RETURN jsonb_build_object(
    'success', true,
    'from_new_balance', from_new_balance,
    'to_new_balance', to_new_balance
  );
END;
$$;

-- Update cancel_storefront_order to include description
CREATE OR REPLACE FUNCTION public.cancel_storefront_order(p_order_id uuid, p_agent_id uuid, p_is_admin boolean DEFAULT false)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_order RECORD;
  v_commission_amount numeric := 0;
  v_agent_balance numeric;
  v_new_balance numeric;
  v_commission_tx_id uuid;
BEGIN
  SELECT * INTO v_order FROM storefront_orders WHERE id = p_order_id FOR UPDATE;
  
  IF v_order IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Order not found');
  END IF;
  
  IF v_order.status != 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only pending orders can be cancelled');
  END IF;
  
  IF NOT p_is_admin AND v_order.agent_id != p_agent_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'You do not own this order');
  END IF;
  
  SELECT id, amount INTO v_commission_tx_id, v_commission_amount
  FROM transactions
  WHERE user_id = v_order.agent_id
    AND type = 'commission'
    AND reference LIKE '%' || v_order.payment_reference || '%'
  LIMIT 1;
  
  IF v_commission_tx_id IS NOT NULL AND v_commission_amount > 0 THEN
    SELECT balance INTO v_agent_balance FROM wallets WHERE user_id = v_order.agent_id FOR UPDATE;
    
    IF v_agent_balance IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Agent wallet not found');
    END IF;
    
    IF v_agent_balance < v_commission_amount THEN
      RETURN jsonb_build_object('success', false, 'error', 'Insufficient balance to cover commission deduction', 'required', v_commission_amount, 'available', v_agent_balance);
    END IF;
    
    v_new_balance := v_agent_balance - v_commission_amount;
    
    UPDATE wallets SET balance = v_new_balance WHERE user_id = v_order.agent_id;
    
    INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
    VALUES (v_order.agent_id, v_commission_amount, 'debit', 'completed', 'SF_REV_' || v_order.payment_reference, 'Commission reversal - Storefront order #' || LEFT(p_order_id::text, 8) || ' cancelled', v_agent_balance, v_new_balance);
  END IF;
  
  UPDATE storefront_orders SET status = 'cancelled', updated_at = now() WHERE id = p_order_id;
  
  RETURN jsonb_build_object('success', true, 'order_id', p_order_id, 'commission_deducted', COALESCE(v_commission_amount, 0), 'message', 'Order cancelled successfully');
END;
$$;

-- Update complete_withdrawal to include description
CREATE OR REPLACE FUNCTION public.complete_withdrawal(p_escrow_id uuid, p_success boolean, p_moolre_transaction_id text DEFAULT NULL, p_moolre_response jsonb DEFAULT NULL)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_escrow RECORD;
  v_current_balance numeric;
  v_new_balance numeric;
BEGIN
  SELECT * INTO v_escrow FROM withdrawal_escrow WHERE id = p_escrow_id FOR UPDATE;
  
  IF v_escrow IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Escrow not found');
  END IF;
  
  IF v_escrow.status != 'locked' AND v_escrow.status != 'processing' THEN
    RETURN json_build_object('success', false, 'error', 'Invalid escrow status');
  END IF;
  
  IF p_success THEN
    UPDATE withdrawal_escrow SET status = 'completed', moolre_transaction_id = p_moolre_transaction_id, moolre_response = p_moolre_response, processed_at = now() WHERE id = p_escrow_id;
    
    INSERT INTO transactions (user_id, amount, type, status, reference, description)
    VALUES (v_escrow.user_id, v_escrow.total_debit, 'debit', 'completed', v_escrow.external_ref, 'Withdrawal to ' || v_escrow.recipient_phone || ' (Fee: GHS ' || v_escrow.fee || ')');
    
    RETURN json_build_object('success', true, 'status', 'completed');
  ELSE
    SELECT balance INTO v_current_balance FROM wallets WHERE user_id = v_escrow.user_id FOR UPDATE;
    v_new_balance := v_current_balance + v_escrow.total_debit;
    
    UPDATE wallets SET balance = v_new_balance, updated_at = now() WHERE user_id = v_escrow.user_id;
    
    UPDATE withdrawal_escrow SET status = 'failed', moolre_response = p_moolre_response, refunded_at = now() WHERE id = p_escrow_id;
    
    INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
    VALUES (v_escrow.user_id, v_escrow.total_debit, 'credit', 'completed', 'REFUND_' || v_escrow.external_ref, 'Withdrawal refund - Failed withdrawal to ' || v_escrow.recipient_phone, v_current_balance, v_new_balance);
    
    RETURN json_build_object('success', true, 'status', 'refunded');
  END IF;
END;
$$;

COMMENT ON FUNCTION public.debit_wallet IS 'Debits amount from wallet with description and balance tracking';
COMMENT ON FUNCTION public.transfer_funds IS 'Atomic fund transfer between users with dual transaction records';
COMMENT ON FUNCTION public.cancel_storefront_order IS 'Cancels storefront order with commission reversal and audit trail';
COMMENT ON FUNCTION public.complete_withdrawal IS 'Completes or refunds withdrawal escrow with transaction logging';