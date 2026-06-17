
DROP FUNCTION IF EXISTS public.get_user_plan_price(uuid, uuid);

CREATE FUNCTION public.get_user_plan_price(p_plan_id uuid, p_user_id uuid)
RETURNS numeric
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_role app_role;
  v_user_tier text;
  v_parent_id uuid;
  v_parent_role app_role;
  v_parent_tier text;
  v_grandparent_id uuid;
  v_grandparent_tier text;
  v_plan_network_id uuid;
  v_plan_network_name text;
  v_plan_base_price numeric;
  v_is_mtn boolean := false;
  v_is_sunday_active boolean := false;
  v_price numeric;
BEGIN
  SELECT role, pricing_tier, parent_id INTO v_user_role, v_user_tier, v_parent_id
  FROM profiles WHERE id = p_user_id;
  
  IF v_user_role IS NULL THEN
    RAISE EXCEPTION 'User not found';
  END IF;
  
  v_user_tier := COALESCE(v_user_tier, 'customer');
  
  SELECT dp.network_id, dp.base_price, n.name 
  INTO v_plan_network_id, v_plan_base_price, v_plan_network_name
  FROM data_plans dp
  JOIN networks n ON dp.network_id = n.id
  WHERE dp.id = p_plan_id;
  
  IF v_plan_base_price IS NULL THEN
    RAISE EXCEPTION 'Plan not found';
  END IF;
  
  v_is_mtn := LOWER(v_plan_network_name) LIKE '%mtn%';
  v_is_sunday_active := is_sunday_pricing_active();
  
  -- ADMIN pricing
  IF v_user_role = 'admin' THEN
    IF v_is_mtn AND v_is_sunday_active THEN
      SELECT sunday_price INTO v_price
      FROM sunday_mtn_pricing
      WHERE plan_id = p_plan_id AND pricing_tier = v_user_tier;
      IF v_price IS NOT NULL THEN RETURN v_price; END IF;
    END IF;
    
    SELECT price INTO v_price
    FROM data_plan_tier_pricing
    WHERE plan_id = p_plan_id AND pricing_tier = v_user_tier;
    
    RETURN COALESCE(v_price, v_plan_base_price);
  END IF;
  
  -- AGENT pricing (handles both regular agents and sub-agents)
  IF v_user_role = 'agent' THEN
    SELECT role, pricing_tier, parent_id INTO v_parent_role, v_parent_tier, v_grandparent_id
    FROM profiles WHERE id = v_parent_id;
    v_parent_tier := COALESCE(v_parent_tier, 'customer');
    
    -- Sunday agent pricing from parent
    IF v_is_mtn AND v_is_sunday_active THEN
      SELECT sunday_price INTO v_price
      FROM admin_sunday_agent_pricing
      WHERE plan_id = p_plan_id AND admin_id = v_parent_id AND pricing_tier = v_user_tier;
      IF v_price IS NOT NULL THEN RETURN v_price; END IF;
    END IF;
    
    -- Agent-specific pricing from parent
    SELECT agent_price INTO v_price
    FROM agent_pricing
    WHERE plan_id = p_plan_id AND admin_id = v_parent_id AND pricing_tier = v_user_tier;
    IF v_price IS NOT NULL THEN RETURN v_price; END IF;
    
    -- Parent is ADMIN: fallback to admin's tier pricing
    IF v_parent_role = 'admin' THEN
      SELECT price INTO v_price
      FROM data_plan_tier_pricing
      WHERE plan_id = p_plan_id AND pricing_tier = v_parent_tier;
      RETURN COALESCE(v_price, v_plan_base_price);
    END IF;
    
    -- Parent is AGENT (sub-agent): resolve through parent agent's pricing chain
    IF v_parent_role = 'agent' THEN
      -- Parent agent's pricing from grandparent admin
      SELECT agent_price INTO v_price
      FROM agent_pricing
      WHERE plan_id = p_plan_id AND admin_id = v_grandparent_id AND pricing_tier = v_parent_tier;
      IF v_price IS NOT NULL THEN RETURN v_price; END IF;
      
      -- Grandparent admin's tier pricing
      SELECT pricing_tier INTO v_grandparent_tier
      FROM profiles WHERE id = v_grandparent_id;
      v_grandparent_tier := COALESCE(v_grandparent_tier, 'customer');
      
      SELECT price INTO v_price
      FROM data_plan_tier_pricing
      WHERE plan_id = p_plan_id AND pricing_tier = v_grandparent_tier;
      RETURN COALESCE(v_price, v_plan_base_price);
    END IF;
    
    -- Generic fallback
    SELECT price INTO v_price
    FROM data_plan_tier_pricing
    WHERE plan_id = p_plan_id AND pricing_tier = v_parent_tier;
    RETURN COALESCE(v_price, v_plan_base_price);
  END IF;
  
  RETURN v_plan_base_price;
END;
$$;
