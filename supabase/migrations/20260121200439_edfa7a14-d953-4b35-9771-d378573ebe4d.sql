-- Drop ALL existing overloaded versions of credit_wallet
DROP FUNCTION IF EXISTS public.credit_wallet(uuid, numeric, text);
DROP FUNCTION IF EXISTS public.credit_wallet(uuid, numeric, text, text);
DROP FUNCTION IF EXISTS public.credit_wallet(uuid, numeric, text, text, text);
DROP FUNCTION IF EXISTS public.credit_wallet(uuid, numeric, text, text, text, uuid);

-- Drop ALL existing overloaded versions of credit_wallet_commission
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text);
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text, uuid);

-- Drop ALL existing overloaded versions of debit_wallet
DROP FUNCTION IF EXISTS public.debit_wallet(uuid, numeric, text);
DROP FUNCTION IF EXISTS public.debit_wallet(uuid, numeric, text, text);
DROP FUNCTION IF EXISTS public.debit_wallet(uuid, numeric, text, text, text);
DROP FUNCTION IF EXISTS public.debit_wallet(uuid, numeric, text, text, text, uuid);

-- Recreate unified credit_wallet function
CREATE OR REPLACE FUNCTION public.credit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_reference text,
  p_idempotency_key text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_initiated_by uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transaction_id uuid;
  v_existing_id uuid;
BEGIN
  -- Check idempotency
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM transactions
    WHERE idempotency_key = p_idempotency_key
    LIMIT 1;
    
    IF v_existing_id IS NOT NULL THEN
      RETURN v_existing_id;
    END IF;
  END IF;

  -- Update wallet balance
  UPDATE wallets
  SET balance = balance + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id;

  -- Create transaction record with initiated_by (defaults to user_id if not provided)
  INSERT INTO transactions (
    user_id,
    type,
    amount,
    reference,
    status,
    description,
    idempotency_key,
    initiated_by
  )
  VALUES (
    p_user_id,
    'credit',
    p_amount,
    p_reference,
    'completed',
    COALESCE(p_description, 'Wallet credit'),
    p_idempotency_key,
    COALESCE(p_initiated_by, p_user_id)
  )
  RETURNING id INTO v_transaction_id;

  RETURN v_transaction_id;
END;
$$;

-- Recreate unified debit_wallet function
CREATE OR REPLACE FUNCTION public.debit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_reference text,
  p_idempotency_key text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_initiated_by uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transaction_id uuid;
  v_existing_id uuid;
  v_current_balance numeric;
BEGIN
  -- Check idempotency
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM transactions
    WHERE idempotency_key = p_idempotency_key
    LIMIT 1;
    
    IF v_existing_id IS NOT NULL THEN
      RETURN v_existing_id;
    END IF;
  END IF;

  -- Get current balance
  SELECT balance INTO v_current_balance
  FROM wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF v_current_balance IS NULL THEN
    RAISE EXCEPTION 'Wallet not found for user %', p_user_id;
  END IF;

  IF v_current_balance < p_amount THEN
    RAISE EXCEPTION 'Insufficient balance. Current: %, Required: %', v_current_balance, p_amount;
  END IF;

  -- Update wallet balance
  UPDATE wallets
  SET balance = balance - p_amount,
      updated_at = now()
  WHERE user_id = p_user_id;

  -- Create transaction record with initiated_by (defaults to user_id if not provided)
  INSERT INTO transactions (
    user_id,
    type,
    amount,
    reference,
    status,
    description,
    idempotency_key,
    initiated_by
  )
  VALUES (
    p_user_id,
    'debit',
    p_amount,
    p_reference,
    'completed',
    COALESCE(p_description, 'Wallet debit'),
    p_idempotency_key,
    COALESCE(p_initiated_by, p_user_id)
  )
  RETURNING id INTO v_transaction_id;

  RETURN v_transaction_id;
END;
$$;

-- Recreate unified credit_wallet_commission function
CREATE OR REPLACE FUNCTION public.credit_wallet_commission(
  p_user_id uuid,
  p_amount numeric,
  p_reference text,
  p_initiated_by uuid DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transaction_id uuid;
BEGIN
  -- Update wallet balance
  UPDATE wallets
  SET balance = balance + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id;

  -- Create commission transaction record with initiated_by (defaults to user_id if not provided)
  INSERT INTO transactions (
    user_id,
    type,
    amount,
    reference,
    status,
    description,
    initiated_by
  )
  VALUES (
    p_user_id,
    'commission',
    p_amount,
    p_reference,
    'completed',
    'Commission earned',
    COALESCE(p_initiated_by, p_user_id)
  )
  RETURNING id INTO v_transaction_id;

  RETURN v_transaction_id;
END;
$$;