
-- Drop and recreate the function to correctly update commission_balance
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text);

CREATE OR REPLACE FUNCTION public.credit_wallet_commission(
  p_user_id uuid,
  p_amount numeric,
  p_reference text DEFAULT NULL
)
RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_transaction_id uuid;
BEGIN
  -- Update wallet commission_balance (NOT regular balance)
  UPDATE wallets 
  SET commission_balance = COALESCE(commission_balance, 0) + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id;
  
  -- If no wallet exists, create one with commission_balance
  IF NOT FOUND THEN
    INSERT INTO wallets (user_id, balance, commission_balance)
    VALUES (p_user_id, 0, p_amount);
  END IF;
  
  -- Generate transaction ID for return
  v_transaction_id := gen_random_uuid();
  
  RETURN v_transaction_id;
END;
$$;
