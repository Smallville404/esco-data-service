CREATE OR REPLACE FUNCTION public.credit_wallet_commission(p_user_id uuid, p_amount numeric, p_reference text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_transaction_id uuid;
  v_existing_ref boolean := false;
  v_order_id text;
  v_description text;
  v_source text;
BEGIN
  -- Check for existing commission with same reference (idempotency check)
  IF p_reference IS NOT NULL THEN
    -- Extract order ID from reference for broader matching
    v_order_id := regexp_replace(p_reference, '^(SF_(ADMIN_|GP_)?COMM_(AFA_)?|AFA_COMM_|COMM_CASCADE_)', '');
    
    -- Check for EXACT reference match OR any reference containing the order ID
    SELECT EXISTS(
      SELECT 1 FROM transactions 
      WHERE user_id = p_user_id
        AND type = 'credit'
        AND (source = 'storefront' OR source = 'afa')
        AND (
          reference = p_reference 
          OR (v_order_id IS NOT NULL AND v_order_id <> '' AND reference ILIKE '%' || v_order_id || '%')
        )
    ) INTO v_existing_ref;
    
    IF v_existing_ref THEN
      RETURN jsonb_build_object('success', true, 'already_processed', true);
    END IF;
  END IF;

  -- Determine description and source based on reference prefix
  IF p_reference IS NOT NULL AND p_reference LIKE 'AFA_COMM_%' THEN
    v_description := 'AFA registration commission credited';
    v_source := 'afa';
  ELSE
    v_description := 'Storefront commission credited';
    v_source := 'storefront';
  END IF;

  -- Update wallet commission_balance (NOT regular balance)
  UPDATE wallets 
  SET commission_balance = COALESCE(commission_balance, 0) + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id;
  
  IF NOT FOUND THEN
    INSERT INTO wallets (user_id, balance, commission_balance)
    VALUES (p_user_id, 0, p_amount);
  END IF;
  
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
      v_description,
      v_source
    ) ON CONFLICT DO NOTHING;
    
    IF NOT FOUND THEN
      UPDATE wallets 
      SET commission_balance = commission_balance - p_amount,
          updated_at = now()
      WHERE user_id = p_user_id;
      RETURN jsonb_build_object('success', true, 'already_processed', true);
    END IF;
  END IF;
  
  RETURN jsonb_build_object('success', true, 'transaction_id', v_transaction_id);
END;
$function$;