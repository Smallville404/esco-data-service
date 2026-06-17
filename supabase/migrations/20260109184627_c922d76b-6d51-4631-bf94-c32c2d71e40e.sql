-- Create trigger function to cascade admin agent_pricing increases to agent_store_pricing
CREATE OR REPLACE FUNCTION public.cascade_agent_price_increase()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_old_price NUMERIC;
  v_new_price NUMERIC;
  v_price_diff NUMERIC;
  v_record RECORD;
BEGIN
  -- Only run on UPDATE when price increases
  IF TG_OP = 'UPDATE' AND NEW.agent_price > OLD.agent_price THEN
    v_old_price := OLD.agent_price;
    v_new_price := NEW.agent_price;
    v_price_diff := v_new_price - v_old_price;
    
    -- Find all agents under this admin and update their store prices
    -- for this plan to maintain their margins
    FOR v_record IN
      SELECT asp.id, asp.agent_id, asp.plan_id, asp.price
      FROM agent_store_pricing asp
      JOIN profiles p ON asp.agent_id = p.id
      WHERE asp.plan_id = NEW.plan_id
        AND p.parent_id = NEW.admin_id
        AND asp.price < v_new_price  -- Only adjust if currently below new admin price
    LOOP
      -- Update store price: add the difference to maintain margin
      -- Or at minimum, set to the new admin price
      UPDATE agent_store_pricing
      SET price = GREATEST(v_record.price + v_price_diff, v_new_price),
          updated_at = NOW()
      WHERE id = v_record.id;
    END LOOP;
  END IF;
  
  RETURN NEW;
END;
$function$;

-- Create the trigger on agent_pricing table
DROP TRIGGER IF EXISTS trigger_cascade_agent_price_increase ON agent_pricing;
CREATE TRIGGER trigger_cascade_agent_price_increase
  AFTER UPDATE ON agent_pricing
  FOR EACH ROW
  EXECUTE FUNCTION cascade_agent_price_increase();

-- Also create cascade for AFA pricing: admin agent_afa_pricing → agent store AFA
-- Note: agent_afa_pricing is the agent's own pricing for their storefront customers
-- When admin's tier price increases, agents under that admin should also have their prices adjusted
-- This is already handled by cascade_afa_tier_price_increase

-- Create trigger for admin AFA pricing → agent store AFA pricing cascade
CREATE OR REPLACE FUNCTION public.cascade_admin_afa_price_increase()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_old_price NUMERIC;
  v_new_price NUMERIC;
  v_price_diff NUMERIC;
  v_admin_id UUID;
  v_record RECORD;
BEGIN
  -- Only run on UPDATE when price increases
  IF TG_OP = 'UPDATE' AND NEW.price > OLD.price THEN
    v_old_price := OLD.price;
    v_new_price := NEW.price;
    v_price_diff := v_new_price - v_old_price;
    
    -- The agent who updated their AFA pricing - check if they're an admin
    -- Get their role to determine if they have agents under them
    SELECT id INTO v_admin_id FROM profiles 
    WHERE id = NEW.agent_id AND role = 'admin';
    
    -- If this is an admin updating their AFA price, cascade to their agents
    IF v_admin_id IS NOT NULL THEN
      FOR v_record IN
        SELECT aap.id, aap.agent_id, aap.price
        FROM agent_afa_pricing aap
        JOIN profiles p ON aap.agent_id = p.id
        WHERE p.parent_id = v_admin_id
          AND p.role = 'agent'
          AND aap.price < v_new_price
      LOOP
        UPDATE agent_afa_pricing
        SET price = GREATEST(v_record.price + v_price_diff, v_new_price),
            updated_at = NOW()
        WHERE id = v_record.id;
      END LOOP;
    END IF;
  END IF;
  
  RETURN NEW;
END;
$function$;

-- Create the trigger on agent_afa_pricing table for admin → agent cascade
DROP TRIGGER IF EXISTS trigger_cascade_admin_afa_price_increase ON agent_afa_pricing;
CREATE TRIGGER trigger_cascade_admin_afa_price_increase
  AFTER UPDATE ON agent_afa_pricing
  FOR EACH ROW
  EXECUTE FUNCTION cascade_admin_afa_price_increase();