
-- Fix existing agent_afa_pricing records where price < admin's tier cost
-- First, let's update all agent_afa_pricing where the agent's price is less than their admin's tier cost

UPDATE agent_afa_pricing aap
SET price = atp.price,
    updated_at = now()
FROM profiles p
JOIN profiles admin ON admin.id = p.parent_id
JOIN afa_tier_pricing atp ON atp.pricing_tier = admin.pricing_tier
WHERE aap.agent_id = p.id
  AND aap.price < atp.price
  AND atp.is_active = true;

-- Create a trigger function to enforce minimum AFA pricing
CREATE OR REPLACE FUNCTION enforce_afa_minimum_pricing()
RETURNS TRIGGER AS $$
DECLARE
  admin_tier TEXT;
  admin_min_price NUMERIC;
BEGIN
  -- Get the admin's pricing tier for this agent
  SELECT admin.pricing_tier INTO admin_tier
  FROM profiles p
  JOIN profiles admin ON admin.id = p.parent_id
  WHERE p.id = NEW.agent_id;
  
  -- If no admin found (orphan agent or admin themselves), use the highest tier price as minimum
  IF admin_tier IS NULL THEN
    SELECT MIN(price) INTO admin_min_price FROM afa_tier_pricing WHERE is_active = true;
  ELSE
    -- Get the admin's tier cost
    SELECT price INTO admin_min_price 
    FROM afa_tier_pricing 
    WHERE pricing_tier = admin_tier AND is_active = true;
  END IF;
  
  -- If still null, default to base price
  IF admin_min_price IS NULL THEN
    SELECT base_price INTO admin_min_price FROM afa_pricing WHERE is_active = true LIMIT 1;
  END IF;
  
  -- Enforce minimum price
  IF NEW.price < COALESCE(admin_min_price, 0) THEN
    NEW.price := admin_min_price;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create trigger for INSERT and UPDATE
DROP TRIGGER IF EXISTS enforce_afa_minimum_pricing_trigger ON agent_afa_pricing;
CREATE TRIGGER enforce_afa_minimum_pricing_trigger
  BEFORE INSERT OR UPDATE ON agent_afa_pricing
  FOR EACH ROW
  EXECUTE FUNCTION enforce_afa_minimum_pricing();

-- Also create a function to cascade tier price increases to agent pricing
CREATE OR REPLACE FUNCTION cascade_afa_tier_price_increase()
RETURNS TRIGGER AS $$
BEGIN
  -- When a tier price increases, update all agent_afa_pricing for agents under admins with that tier
  IF NEW.price > OLD.price THEN
    UPDATE agent_afa_pricing aap
    SET price = NEW.price,
        updated_at = now()
    FROM profiles p
    JOIN profiles admin ON admin.id = p.parent_id
    WHERE aap.agent_id = p.id
      AND admin.pricing_tier = NEW.pricing_tier
      AND aap.price < NEW.price;
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create trigger for tier price changes
DROP TRIGGER IF EXISTS cascade_afa_tier_price_trigger ON afa_tier_pricing;
CREATE TRIGGER cascade_afa_tier_price_trigger
  AFTER UPDATE ON afa_tier_pricing
  FOR EACH ROW
  EXECUTE FUNCTION cascade_afa_tier_price_increase();
