-- Update debit_wallet function to set initial status as 'pending' instead of 'completed'
CREATE OR REPLACE FUNCTION public.debit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_phone_number text DEFAULT NULL,
  p_plan_id uuid DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_commission numeric DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_balance numeric;
  new_balance numeric;
  tx_id uuid;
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
  
  -- Atomic balance update
  UPDATE wallets SET balance = new_balance WHERE user_id = p_user_id;
  
  -- Create transaction record with 'pending' status (requires super admin approval)
  INSERT INTO transactions (user_id, amount, type, status, phone_number, plan_id, reference, commission_earned_by_parent)
  VALUES (p_user_id, p_amount, 'purchase', 'pending', p_phone_number, p_plan_id, p_reference, p_commission)
  RETURNING id INTO tx_id;
  
  RETURN jsonb_build_object(
    'success', true,
    'new_balance', new_balance,
    'transaction_id', tx_id
  );
END;
$$;