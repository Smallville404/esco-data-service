
-- Drop all existing duplicate credit_wallet_commission functions
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text, text, uuid);
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text, uuid);
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text, text);
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text);

-- Create a single, clean version of the function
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
  -- Update wallet balance
  UPDATE wallets 
  SET balance = balance + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id;
  
  -- If no wallet exists, create one
  IF NOT FOUND THEN
    INSERT INTO wallets (user_id, balance)
    VALUES (p_user_id, p_amount);
  END IF;
  
  -- Create commission transaction record
  INSERT INTO commissions (
    user_id,
    amount,
    source,
    reference,
    created_at
  ) VALUES (
    p_user_id,
    p_amount,
    'storefront',
    p_reference,
    now()
  )
  RETURNING id INTO v_transaction_id;
  
  RETURN v_transaction_id;
END;
$$;
