-- Create a secure function to get the correct price for a plan based on user role and pricing tier
-- This ensures pricing is ALWAYS resolved server-side, not client-side
CREATE OR REPLACE FUNCTION public.get_user_plan_price(
  p_user_id uuid,
  p_plan_id uuid
)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_role app_role;
  v_user_tier text;
  v_parent_id uuid;
  v_parent_tier text;
  v_plan_network_id uuid;
  v_plan_network_name text;
  v_plan_base_price numeric;
  v_is_mtn boolean := false;
  v_is_sunday_active boolean := false;
  v_price numeric;
BEGIN
  -- Get user info
  SELECT role, pricing_tier, parent_id INTO v_user_role, v_user_tier, v_parent_id
  FROM profiles WHERE id = p_user_id;
  
  IF v_user_role IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  
  -- Default tier if not set
  v_user_tier := COALESCE(v_user_tier, 'customer');
  
  -- Get plan info
  SELECT dp.network_id, dp.base_price, n.name 
  INTO v_plan_network_id, v_plan_base_price, v_plan_network_name
  FROM data_plans dp
  JOIN networks n ON dp.network_id = n.id
  WHERE dp.id = p_plan_id;
  
  IF v_plan_base_price IS NULL THEN
    RAISE EXCEPTION 'Plan not found';
  END IF;
  
  -- Check if MTN network
  v_is_mtn := LOWER(v_plan_network_name) LIKE '%mtn%';
  
  -- Check if Sunday pricing is active
  v_is_sunday_active := is_sunday_pricing_active();
  
  -- ADMIN pricing logic
  IF v_user_role = 'admin' THEN
    -- Check Sunday pricing for MTN (admin tier pricing)
    IF v_is_mtn AND v_is_sunday_active THEN
      SELECT sunday_price INTO v_price
      FROM sunday_mtn_pricing
      WHERE plan_id = p_plan_id AND pricing_tier = v_user_tier;
      
      IF v_price IS NOT NULL THEN
        RETURN v_price;
      END IF;
    END IF;
    
    -- Regular tier pricing for admin
    SELECT price INTO v_price
    FROM data_plan_tier_pricing
    WHERE plan_id = p_plan_id AND pricing_tier = v_user_tier;
    
    RETURN COALESCE(v_price, v_plan_base_price);
  END IF;
  
  -- AGENT pricing logic
  IF v_user_role = 'agent' THEN
    -- Get parent admin tier for fallback
    SELECT pricing_tier INTO v_parent_tier
    FROM profiles WHERE id = v_parent_id;
    v_parent_tier := COALESCE(v_parent_tier, 'customer');
    
    -- Check Sunday agent pricing set by admin (if MTN and Sunday active)
    IF v_is_mtn AND v_is_sunday_active THEN
      SELECT sunday_price INTO v_price
      FROM admin_sunday_agent_pricing
      WHERE plan_id = p_plan_id AND admin_id = v_parent_id AND pricing_tier = v_user_tier;
      
      IF v_price IS NOT NULL THEN
        RETURN v_price;
      END IF;
    END IF;
    
    -- Check agent-specific pricing from their parent admin
    SELECT agent_price INTO v_price
    FROM agent_pricing
    WHERE plan_id = p_plan_id AND admin_id = v_parent_id AND pricing_tier = v_user_tier;
    
    IF v_price IS NOT NULL THEN
      RETURN v_price;
    END IF;
    
    -- Fallback to parent admin's tier pricing
    SELECT price INTO v_price
    FROM data_plan_tier_pricing
    WHERE plan_id = p_plan_id AND pricing_tier = v_parent_tier;
    
    RETURN COALESCE(v_price, v_plan_base_price);
  END IF;
  
  -- For any other role, return base price
  RETURN v_plan_base_price;
END;
$$;

-- Create a secure purchase function that validates price server-side
CREATE OR REPLACE FUNCTION public.secure_purchase(
  p_user_id uuid,
  p_plan_id uuid,
  p_phone_number text,
  p_reference text DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_source text DEFAULT 'web',
  p_initiated_by uuid DEFAULT NULL
)
RETURNS jsonb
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
BEGIN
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
    -- Get parent admin's tier
    SELECT pricing_tier INTO v_parent_tier
    FROM profiles WHERE id = v_parent_id;
    v_parent_tier := COALESCE(v_parent_tier, 'customer');
    
    -- Get admin's cost (tier pricing)
    SELECT price INTO v_admin_cost
    FROM data_plan_tier_pricing
    WHERE plan_id = p_plan_id AND pricing_tier = v_parent_tier;
    
    v_admin_cost := COALESCE(v_admin_cost, (SELECT base_price FROM data_plans WHERE id = p_plan_id));
    
    -- Commission is the difference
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
  
  -- Generate description
  v_final_description := COALESCE(
    p_description,
    v_plan_size || 'GB data bundle purchase'
  );
  
  -- Atomic balance update
  UPDATE wallets SET balance = v_new_balance, updated_at = now() WHERE user_id = p_user_id;
  
  -- Create transaction record
  INSERT INTO transactions (
    user_id, 
    amount, 
    type, 
    status, 
    phone_number, 
    plan_id, 
    reference, 
    commission_earned_by_parent, 
    description, 
    balance_before, 
    balance_after, 
    source, 
    initiated_by
  )
  VALUES (
    p_user_id, 
    v_correct_price, 
    'purchase', 
    'pending', 
    p_phone_number, 
    p_plan_id, 
    COALESCE(p_reference, 'Purchase-' || extract(epoch from now())::bigint::text), 
    v_commission, 
    v_final_description, 
    v_current_balance, 
    v_new_balance, 
    p_source, 
    COALESCE(p_initiated_by, p_user_id)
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

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.get_user_plan_price(uuid, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.secure_purchase(uuid, uuid, text, text, text, text, uuid) TO authenticated;