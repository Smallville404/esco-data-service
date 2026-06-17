
-- Create a function to debit from commission_balance for payouts
CREATE OR REPLACE FUNCTION public.debit_commission_balance(
  p_user_id uuid,
  p_amount numeric,
  p_reference text DEFAULT NULL::text,
  p_description text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  current_commission_balance numeric;
  new_commission_balance numeric;
  final_description text;
BEGIN
  -- Lock the wallet row for update
  SELECT COALESCE(commission_balance, 0) INTO current_commission_balance 
  FROM wallets 
  WHERE user_id = p_user_id 
  FOR UPDATE;
  
  IF current_commission_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;
  
  IF current_commission_balance < p_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient commission balance', 'available', current_commission_balance);
  END IF;
  
  new_commission_balance := current_commission_balance - p_amount;
  
  -- Generate description if not provided
  final_description := COALESCE(
    p_description,
    'Commission payout - ' || COALESCE(p_reference, 'Withdrawal')
  );
  
  -- Atomic balance update
  UPDATE wallets SET commission_balance = new_commission_balance WHERE user_id = p_user_id;
  
  -- Create transaction record
  INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
  VALUES (p_user_id, p_amount, 'debit', 'pending', p_reference, final_description, current_commission_balance, new_commission_balance);
  
  RETURN jsonb_build_object(
    'success', true,
    'new_balance', new_commission_balance
  );
END;
$function$;
