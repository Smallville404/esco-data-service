
-- Drop old function (returns uuid) and create new version with idempotency (returns jsonb)
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text);

CREATE OR REPLACE FUNCTION public.credit_wallet_commission(
  p_user_id uuid, 
  p_amount numeric, 
  p_reference text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_transaction_id uuid;
  v_existing_ref boolean := false;
BEGIN
  -- Check for existing commission with same reference (idempotency check)
  IF p_reference IS NOT NULL THEN
    SELECT EXISTS(
      SELECT 1 FROM transactions 
      WHERE reference = p_reference 
        AND type = 'credit'
        AND source = 'storefront'
    ) INTO v_existing_ref;
    
    IF v_existing_ref THEN
      -- Already processed, return early
      RETURN jsonb_build_object('success', true, 'already_processed', true);
    END IF;
  END IF;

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
  
  -- Create a transaction record for audit trail (with idempotency key)
  v_transaction_id := gen_random_uuid();
  
  IF p_reference IS NOT NULL THEN
    INSERT INTO transactions (
      id, user_id, amount, type, status, reference, description, source
    ) VALUES (
      v_transaction_id,
      p_user_id,
      p_amount,
      'credit',
      'completed',
      p_reference,
      'Storefront commission credited',
      'storefront'
    ) ON CONFLICT DO NOTHING;
  END IF;
  
  RETURN jsonb_build_object('success', true, 'transaction_id', v_transaction_id);
END;
$function$;
