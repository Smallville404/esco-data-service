-- Drop existing credit_wallet function to change return type
DROP FUNCTION IF EXISTS public.credit_wallet(uuid, numeric, text, text, text, uuid);

-- Recreate credit_wallet with bulletproof idempotency (row locking + ON CONFLICT)
CREATE OR REPLACE FUNCTION public.credit_wallet(
  p_user_id uuid, 
  p_amount numeric, 
  p_reference text, 
  p_idempotency_key text DEFAULT NULL::text, 
  p_description text DEFAULT NULL::text, 
  p_initiated_by uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_transaction_id uuid;
  v_existing_id uuid;
  v_new_balance numeric;
BEGIN
  -- Acquire row lock on wallet to prevent race conditions
  SELECT balance INTO v_new_balance
  FROM wallets
  WHERE user_id = p_user_id
  FOR UPDATE;
  
  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  -- Check idempotency - if key exists, return existing transaction (already processed)
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM transactions
    WHERE idempotency_key = p_idempotency_key
    LIMIT 1;
    
    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', true, 
        'already_processed', true, 
        'transaction_id', v_existing_id,
        'new_balance', v_new_balance
      );
    END IF;
  END IF;

  -- Update wallet balance
  UPDATE wallets
  SET balance = balance + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_new_balance;

  -- Create transaction record using ON CONFLICT for extra safety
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
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_transaction_id;

  -- If insert was skipped due to conflict, get existing transaction
  IF v_transaction_id IS NULL AND p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_transaction_id
    FROM transactions
    WHERE idempotency_key = p_idempotency_key;
    
    -- Rollback the balance update since this was a duplicate
    UPDATE wallets
    SET balance = balance - p_amount,
        updated_at = now()
    WHERE user_id = p_user_id
    RETURNING balance INTO v_new_balance;
    
    RETURN jsonb_build_object(
      'success', true, 
      'already_processed', true, 
      'transaction_id', v_transaction_id,
      'new_balance', v_new_balance
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true, 
    'transaction_id', v_transaction_id, 
    'new_balance', v_new_balance
  );
END;
$function$;

-- Create trigger function to notify users on wallet credit
CREATE OR REPLACE FUNCTION public.notify_wallet_credit()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Only for credit transactions with completed status
  IF NEW.type = 'credit' AND NEW.status = 'completed' THEN
    INSERT INTO notifications (
      user_id,
      type,
      title,
      message,
      data,
      read
    )
    VALUES (
      NEW.user_id,
      'wallet_credit',
      'Wallet Credited',
      'Your wallet has been credited with GH₵' || ROUND(NEW.amount::numeric, 2)::text,
      jsonb_build_object(
        'transaction_id', NEW.id,
        'amount', NEW.amount,
        'reference', NEW.reference,
        'description', NEW.description
      ),
      false
    );
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger on transactions table for credits
DROP TRIGGER IF EXISTS trigger_notify_wallet_credit ON transactions;
CREATE TRIGGER trigger_notify_wallet_credit
  AFTER INSERT ON transactions
  FOR EACH ROW
  EXECUTE FUNCTION notify_wallet_credit();