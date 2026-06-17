-- Create a function to propagate Super Admin stock status
-- This function checks if Super Admin has marked a tier as out of stock and returns true if so
CREATE OR REPLACE FUNCTION public.is_super_admin_stock_out(
  p_plan_id UUID,
  p_pricing_tier TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Check if any tier for this plan is marked out of stock by Super Admin
  -- If p_pricing_tier is provided, check that specific tier
  -- Otherwise check if ALL tiers are out of stock
  IF p_pricing_tier IS NOT NULL THEN
    RETURN EXISTS (
      SELECT 1 FROM data_plan_tier_pricing
      WHERE plan_id = p_plan_id
        AND pricing_tier = p_pricing_tier
        AND is_out_of_stock = TRUE
    );
  ELSE
    -- For general check (network level), return true if ANY tier is out of stock
    RETURN EXISTS (
      SELECT 1 FROM data_plan_tier_pricing
      WHERE plan_id = p_plan_id
        AND is_out_of_stock = TRUE
    );
  END IF;
END;
$$;

-- Create a function to check if entire network is out of stock at Super Admin level
CREATE OR REPLACE FUNCTION public.is_network_super_admin_stock_out(
  p_network_id UUID,
  p_pricing_tier TEXT DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_plan_count INT;
  v_out_of_stock_count INT;
BEGIN
  -- Count total active plans for this network
  SELECT COUNT(*) INTO v_plan_count
  FROM data_plans
  WHERE network_id = p_network_id AND is_active = TRUE;
  
  IF v_plan_count = 0 THEN
    RETURN FALSE;
  END IF;
  
  -- Count plans that are out of stock for the tier
  IF p_pricing_tier IS NOT NULL THEN
    SELECT COUNT(DISTINCT dp.id) INTO v_out_of_stock_count
    FROM data_plans dp
    JOIN data_plan_tier_pricing tp ON dp.id = tp.plan_id
    WHERE dp.network_id = p_network_id
      AND dp.is_active = TRUE
      AND tp.pricing_tier = p_pricing_tier
      AND tp.is_out_of_stock = TRUE;
  ELSE
    -- Check if ALL plans are out for ANY tier
    SELECT COUNT(DISTINCT dp.id) INTO v_out_of_stock_count
    FROM data_plans dp
    JOIN data_plan_tier_pricing tp ON dp.id = tp.plan_id
    WHERE dp.network_id = p_network_id
      AND dp.is_active = TRUE
      AND tp.is_out_of_stock = TRUE;
  END IF;
  
  -- Return true if all plans are out of stock
  RETURN v_out_of_stock_count >= v_plan_count;
END;
$$;

-- Create a trigger function to auto-adjust agent prices when Super Admin tier prices increase
CREATE OR REPLACE FUNCTION public.cascade_tier_price_increase()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_price NUMERIC;
  v_new_price NUMERIC;
  v_price_diff NUMERIC;
  v_record RECORD;
BEGIN
  -- Only run on UPDATE when price increases
  IF TG_OP = 'UPDATE' AND NEW.price > OLD.price THEN
    v_old_price := OLD.price;
    v_new_price := NEW.price;
    v_price_diff := v_new_price - v_old_price;
    
    -- Find all admins with this pricing tier and update their agent prices
    -- for this plan to maintain their margins
    FOR v_record IN
      SELECT ap.id, ap.admin_id, ap.plan_id, ap.agent_price, ap.pricing_tier AS agent_tier
      FROM agent_pricing ap
      JOIN profiles p ON ap.admin_id = p.id
      WHERE ap.plan_id = NEW.plan_id
        AND p.pricing_tier = NEW.pricing_tier
        AND ap.agent_price < v_new_price  -- Only adjust if currently below new super admin price
    LOOP
      -- Update agent price: add the difference to maintain margin
      -- Or at minimum, set to the new Super Admin price
      UPDATE agent_pricing
      SET agent_price = GREATEST(v_record.agent_price + v_price_diff, v_new_price),
          updated_at = NOW()
      WHERE id = v_record.id;
    END LOOP;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger on data_plan_tier_pricing
DROP TRIGGER IF EXISTS trigger_cascade_tier_price ON data_plan_tier_pricing;
CREATE TRIGGER trigger_cascade_tier_price
  AFTER UPDATE ON data_plan_tier_pricing
  FOR EACH ROW
  EXECUTE FUNCTION cascade_tier_price_increase();

-- Similar trigger for AFA pricing
CREATE OR REPLACE FUNCTION public.cascade_afa_tier_price_increase()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_price NUMERIC;
  v_new_price NUMERIC;
  v_price_diff NUMERIC;
  v_record RECORD;
BEGIN
  -- Only run on UPDATE when price increases
  IF TG_OP = 'UPDATE' AND NEW.price > OLD.price THEN
    v_old_price := OLD.price;
    v_new_price := NEW.price;
    v_price_diff := v_new_price - v_old_price;
    
    -- Find all agents under admins with this pricing tier
    -- and update their AFA prices to maintain margins
    FOR v_record IN
      SELECT aap.id, aap.agent_id, aap.price
      FROM agent_afa_pricing aap
      JOIN profiles agent_profile ON aap.agent_id = agent_profile.id
      JOIN profiles admin_profile ON agent_profile.parent_id = admin_profile.id
      WHERE admin_profile.pricing_tier = NEW.pricing_tier
        AND aap.price < v_new_price  -- Only adjust if currently below new price
    LOOP
      UPDATE agent_afa_pricing
      SET price = GREATEST(v_record.price + v_price_diff, v_new_price),
          updated_at = NOW()
      WHERE id = v_record.id;
    END LOOP;
  END IF;
  
  RETURN NEW;
END;
$$;

-- Create trigger on afa_tier_pricing
DROP TRIGGER IF EXISTS trigger_cascade_afa_tier_price ON afa_tier_pricing;
CREATE TRIGGER trigger_cascade_afa_tier_price
  AFTER UPDATE ON afa_tier_pricing
  FOR EACH ROW
  EXECUTE FUNCTION cascade_afa_tier_price_increase();

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.is_super_admin_stock_out(UUID, TEXT) TO authenticated, anon;
GRANT EXECUTE ON FUNCTION public.is_network_super_admin_stock_out(UUID, TEXT) TO authenticated, anon;