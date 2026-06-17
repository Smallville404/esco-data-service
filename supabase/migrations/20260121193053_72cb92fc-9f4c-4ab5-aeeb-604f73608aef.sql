-- Update credit_wallet function to accept initiated_by parameter
CREATE OR REPLACE FUNCTION public.credit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_reference text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_initiated_by uuid DEFAULT NULL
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
  final_description text;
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
  
  -- Use provided description or generate based on reference
  final_description := COALESCE(
    p_description,
    CASE 
      WHEN p_reference ILIKE '%manual%' OR p_idempotency_key ILIKE '%manual%' THEN 'Wallet top-up via manual MoMo deposit'
      WHEN p_reference ILIKE '%instant%' THEN 'Wallet top-up via instant deposit'
      WHEN p_reference ILIKE '%moolre%' THEN 'Wallet top-up via Moolre payment'
      ELSE 'Wallet credit - ' || COALESCE(p_reference, 'System credit')
    END
  );
  
  -- Atomic balance update
  UPDATE wallets SET balance = new_balance WHERE user_id = p_user_id;
  
  -- Handle transaction creation/update
  IF p_idempotency_key IS NOT NULL AND existing_tx.id IS NOT NULL THEN
    -- Update existing pending transaction
    UPDATE transactions 
    SET status = 'completed', 
        description = final_description,
        balance_before = current_balance,
        balance_after = new_balance,
        initiated_by = COALESCE(p_initiated_by, initiated_by)
    WHERE id = existing_tx.id;
  ELSE
    -- Always create a new transaction record
    INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after, initiated_by)
    VALUES (
      p_user_id, 
      p_amount, 
      'credit', 
      'completed', 
      COALESCE(p_idempotency_key, p_reference),
      final_description, 
      current_balance, 
      new_balance,
      p_initiated_by
    );
  END IF;
  
  RETURN jsonb_build_object('success', true, 'new_balance', new_balance);
END;
$$;

-- Update credit_wallet_commission function to accept initiated_by parameter
CREATE OR REPLACE FUNCTION public.credit_wallet_commission(
  p_user_id uuid,
  p_amount numeric,
  p_reference text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_initiated_by uuid DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_commission_balance numeric;
  new_commission_balance numeric;
  inserted_count int;
  final_description text;
BEGIN
  -- Lock the wallet row for update and get current commission balance
  SELECT COALESCE(commission_balance, 0) INTO current_commission_balance 
  FROM wallets 
  WHERE user_id = p_user_id 
  FOR UPDATE;

  IF current_commission_balance IS NULL THEN
    RAISE EXCEPTION 'Wallet not found';
  END IF;

  new_commission_balance := current_commission_balance + p_amount;
  
  -- Use provided description or generate from reference
  final_description := COALESCE(
    p_description,
    CASE 
      WHEN p_reference ILIKE '%SF_ADMIN_COMM%' THEN 'Admin commission from agent storefront sale - ' || p_reference
      WHEN p_reference ILIKE '%SF_COMM%' THEN 'Commission earned from storefront sale - ' || p_reference
      WHEN p_reference ILIKE '%COMM_%' THEN 'Commission earned from agent sale - ' || p_reference
      ELSE 'Commission earned - ' || COALESCE(p_reference, 'Transaction commission')
    END
  );

  -- Insert transaction with ON CONFLICT to prevent duplicates
  WITH inserted AS (
    INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after, initiated_by)
    VALUES (p_user_id, p_amount, 'commission', 'completed', p_reference, final_description, current_commission_balance, new_commission_balance, p_initiated_by)
    ON CONFLICT DO NOTHING
    RETURNING 1
  )
  SELECT COUNT(*) INTO inserted_count FROM inserted;

  -- Only update balance if transaction was inserted (not a duplicate)
  IF inserted_count = 0 THEN
    RETURN;
  END IF;

  -- Update commission_balance NOT main balance
  UPDATE wallets
  SET commission_balance = new_commission_balance
  WHERE user_id = p_user_id;
END;
$$;

-- Update debit_wallet function (with source) to accept initiated_by parameter
DROP FUNCTION IF EXISTS public.debit_wallet(uuid, numeric, text, uuid, text, numeric, text, text);

CREATE OR REPLACE FUNCTION public.debit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_phone_number text DEFAULT NULL,
  p_plan_id uuid DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_commission numeric DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_source text DEFAULT 'web',
  p_initiated_by uuid DEFAULT NULL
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
  
  -- Create transaction record with description, balance tracking, source, and initiated_by
  INSERT INTO transactions (user_id, amount, type, status, phone_number, plan_id, reference, commission_earned_by_parent, description, balance_before, balance_after, source, initiated_by)
  VALUES (p_user_id, p_amount, 'purchase', 'pending', p_phone_number, p_plan_id, p_reference, p_commission, final_description, current_balance, new_balance, p_source, COALESCE(p_initiated_by, p_user_id))
  RETURNING id INTO tx_id;
  
  RETURN jsonb_build_object(
    'success', true,
    'new_balance', new_balance,
    'transaction_id', tx_id
  );
END;
$$;