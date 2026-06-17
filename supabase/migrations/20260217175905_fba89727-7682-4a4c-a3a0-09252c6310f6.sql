
CREATE OR REPLACE FUNCTION public.secure_purchase(
  p_user_id uuid,
  p_plan_id uuid,
  p_phone_number text,
  p_reference text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_source text DEFAULT 'web',
  p_initiated_by uuid DEFAULT NULL
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_correct_price numeric;
  v_current_balance numeric;
  v_new_balance numeric;
  v_tx_id uuid;
  v_plan_size numeric;
  v_plan_network_name text;
  v_user_role app_role;
  v_parent_id uuid;
  v_parent_tier text;
  v_admin_cost numeric;
  v_commission numeric := 0;
  v_final_description text;
  v_recent_duplicate uuid;
BEGIN
  -- DUPLICATE PREVENTION: Check for identical order in last 30 seconds
  SELECT id INTO v_recent_duplicate
  FROM transactions
  WHERE user_id = p_user_id
    AND phone_number = p_phone_number
    AND plan_id = p_plan_id
    AND type = 'purchase'
    AND created_at > now() - interval '30 seconds'
  LIMIT 1;

  IF v_recent_duplicate IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Duplicate order detected. An identical order was placed moments ago.',
      'duplicate_transaction_id', v_recent_duplicate
    );
  END IF;

  -- Get the correct price from server
  v_correct_price := get_user_plan_price(p_user_id, p_plan_id);
  
  -- Get plan details for description
  SELECT dp.size_gb, n.name INTO v_plan_size, v_plan_network_name
  FROM data_plans dp
  JOIN networks n ON dp.network_id = n.id
  WHERE dp.id = p_plan_id;
  
  -- Get user role and parent info for commission calculation
  SELECT role, parent_id INTO v_user_role, v_parent_id
  FROM profiles WHERE id = p_user_id;
  
  -- Calculate commission for agents
  IF v_user_role = 'agent' AND v_parent_id IS NOT NULL THEN
    SELECT pricing_tier INTO v_parent_tier
    FROM profiles WHERE id = v_parent_id;
    v_parent_tier := COALESCE(v_parent_tier, 'customer');
    
    SELECT price INTO v_admin_cost
    FROM data_plan_tier_pricing
    WHERE plan_id = p_plan_id AND pricing_tier = v_parent_tier;
    
    v_admin_cost := COALESCE(v_admin_cost, (SELECT base_price FROM data_plans WHERE id = p_plan_id));
    
    IF v_correct_price > v_admin_cost THEN
      v_commission := v_correct_price - v_admin_cost;
    END IF;
  END IF;
  
  -- Lock the wallet row for update
  SELECT balance INTO v_current_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;
  
  IF v_current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;
  
  IF v_current_balance < v_correct_price THEN
    RETURN jsonb_build_object(
      'success', false, 
      'error', 'Insufficient balance', 
      'available', v_current_balance,
      'required', v_correct_price
    );
  END IF;
  
  v_new_balance := v_current_balance - v_correct_price;
  
  v_final_description := COALESCE(
    p_description,
    v_plan_size || 'GB data bundle purchase'
  );
  
  UPDATE wallets SET balance = v_new_balance, updated_at = now() WHERE user_id = p_user_id;
  
  INSERT INTO transactions (
    user_id, amount, type, status, phone_number, plan_id, reference, 
    commission_earned_by_parent, description, balance_before, balance_after, 
    source, initiated_by
  )
  VALUES (
    p_user_id, v_correct_price, 'purchase', 'pending', p_phone_number, p_plan_id, 
    COALESCE(p_reference, 'Purchase-' || extract(epoch from now())::bigint::text), 
    v_commission, v_final_description, v_current_balance, v_new_balance, 
    p_source, COALESCE(p_initiated_by, p_user_id)
  )
  RETURNING id INTO v_tx_id;
  
  RETURN jsonb_build_object(
    'success', true,
    'new_balance', v_new_balance,
    'transaction_id', v_tx_id,
    'amount_charged', v_correct_price
  );
END;
$$;
