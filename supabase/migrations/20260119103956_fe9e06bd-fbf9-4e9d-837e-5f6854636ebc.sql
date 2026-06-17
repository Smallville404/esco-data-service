-- Update debit_wallet function to accept p_source parameter
CREATE OR REPLACE FUNCTION public.debit_wallet(
  p_user_id uuid, 
  p_amount numeric, 
  p_phone_number text DEFAULT NULL::text, 
  p_plan_id uuid DEFAULT NULL::uuid, 
  p_reference text DEFAULT NULL::text, 
  p_commission numeric DEFAULT NULL::numeric, 
  p_description text DEFAULT NULL::text,
  p_source text DEFAULT 'web'::text
)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  
  -- Create transaction record with description, balance tracking, and source
  INSERT INTO transactions (user_id, amount, type, status, phone_number, plan_id, reference, commission_earned_by_parent, description, balance_before, balance_after, source)
  VALUES (p_user_id, p_amount, 'purchase', 'pending', p_phone_number, p_plan_id, p_reference, p_commission, final_description, current_balance, new_balance, p_source)
  RETURNING id INTO tx_id;
  
  RETURN jsonb_build_object(
    'success', true,
    'new_balance', new_balance,
    'transaction_id', tx_id
  );
END;
$function$;