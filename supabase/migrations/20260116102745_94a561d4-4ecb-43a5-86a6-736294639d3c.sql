-- Fix credit_wallet function to properly create transactions with idempotency key
CREATE OR REPLACE FUNCTION public.credit_wallet(
  p_user_id uuid, 
  p_amount numeric, 
  p_reference text DEFAULT NULL::text, 
  p_idempotency_key text DEFAULT NULL::text, 
  p_description text DEFAULT NULL::text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        balance_after = new_balance
    WHERE id = existing_tx.id;
  ELSE
    -- Always create a new transaction record
    INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
    VALUES (
      p_user_id, 
      p_amount, 
      'credit', 
      'completed', 
      COALESCE(p_idempotency_key, p_reference), -- Use idempotency key as reference if no explicit reference
      final_description, 
      current_balance, 
      new_balance
    );
  END IF;
  
  RETURN jsonb_build_object('success', true, 'new_balance', new_balance);
END;
$function$;