-- Fix 1: Update handle_new_user to properly set parent_id from raw_user_meta_data
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, parent_id, is_approved)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    COALESCE((NEW.raw_user_meta_data->>'role')::app_role, 'agent'),
    (NEW.raw_user_meta_data->>'parent_id')::uuid,
    CASE WHEN (NEW.raw_user_meta_data->>'role')::app_role = 'super_admin' THEN true ELSE false END
  );
  
  -- Insert into user_roles
  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, COALESCE((NEW.raw_user_meta_data->>'role')::app_role, 'agent'));
  
  -- Create wallet for the user
  INSERT INTO public.wallets (user_id, balance)
  VALUES (NEW.id, 0);
  
  RETURN NEW;
END;
$$;

-- Fix 3: Create atomic wallet transfer function to prevent race conditions
CREATE OR REPLACE FUNCTION public.transfer_funds(
  from_user_id uuid,
  to_user_id uuid,
  transfer_amount numeric,
  transfer_reference text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  from_balance numeric;
  to_balance numeric;
  result jsonb;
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
  
  -- Perform atomic updates
  UPDATE wallets SET balance = balance - transfer_amount WHERE user_id = from_user_id;
  UPDATE wallets SET balance = balance + transfer_amount WHERE user_id = to_user_id;
  
  -- Create transaction records
  INSERT INTO transactions (user_id, amount, type, status, reference)
  VALUES (from_user_id, transfer_amount, 'debit', 'completed', COALESCE(transfer_reference, 'Transfer out'));
  
  INSERT INTO transactions (user_id, amount, type, status, reference)
  VALUES (to_user_id, transfer_amount, 'credit', 'completed', COALESCE(transfer_reference, 'Transfer in'));
  
  RETURN jsonb_build_object(
    'success', true,
    'from_new_balance', from_balance - transfer_amount,
    'to_new_balance', to_balance + transfer_amount
  );
END;
$$;

-- Create atomic wallet debit function for purchases
CREATE OR REPLACE FUNCTION public.debit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_phone_number text DEFAULT NULL,
  p_plan_id uuid DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_commission numeric DEFAULT 0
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
  
  -- Create transaction record
  INSERT INTO transactions (user_id, amount, type, status, phone_number, plan_id, reference, commission_earned_by_parent)
  VALUES (p_user_id, p_amount, 'purchase', 'completed', p_phone_number, p_plan_id, p_reference, p_commission)
  RETURNING id INTO tx_id;
  
  RETURN jsonb_build_object(
    'success', true,
    'new_balance', new_balance,
    'transaction_id', tx_id
  );
END;
$$;

-- Create atomic wallet credit function for payments
CREATE OR REPLACE FUNCTION public.credit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_reference text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_balance numeric;
  new_balance numeric;
  existing_tx record;
BEGIN
  -- Idempotency check - prevent duplicate credits
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id, status INTO existing_tx FROM transactions 
    WHERE reference = p_idempotency_key AND user_id = p_user_id AND type = 'credit'
    LIMIT 1;
    
    IF existing_tx.id IS NOT NULL THEN
      IF existing_tx.status = 'completed' THEN
        RETURN jsonb_build_object('success', true, 'already_processed', true, 'message', 'Already credited');
      END IF;
    END IF;
  END IF;

  -- Lock the wallet row for update
  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;
  
  IF current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;
  
  new_balance := current_balance + p_amount;
  
  -- Atomic balance update
  UPDATE wallets SET balance = new_balance WHERE user_id = p_user_id;
  
  -- Update existing pending transaction or create new one
  IF p_idempotency_key IS NOT NULL THEN
    UPDATE transactions SET status = 'completed' WHERE reference = p_idempotency_key AND user_id = p_user_id;
  ELSE
    INSERT INTO transactions (user_id, amount, type, status, reference)
    VALUES (p_user_id, p_amount, 'credit', 'completed', p_reference);
  END IF;
  
  RETURN jsonb_build_object('success', true, 'new_balance', new_balance);
END;
$$;