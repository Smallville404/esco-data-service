-- Drop the existing check constraint
ALTER TABLE data_plan_tier_pricing DROP CONSTRAINT IF EXISTS data_plan_tier_pricing_pricing_tier_check;

-- Add new check constraint with additional tiers
ALTER TABLE data_plan_tier_pricing ADD CONSTRAINT data_plan_tier_pricing_pricing_tier_check 
CHECK (pricing_tier IN ('master', 'super_dealer', 'premium', 'super_agent', 'vip_member', 'agent', 'dealer', 'customer'));

-- Also update afa_tier_pricing if it has similar constraint
ALTER TABLE afa_tier_pricing DROP CONSTRAINT IF EXISTS afa_tier_pricing_pricing_tier_check;

ALTER TABLE afa_tier_pricing ADD CONSTRAINT afa_tier_pricing_pricing_tier_check 
CHECK (pricing_tier IN ('master', 'super_dealer', 'premium', 'super_agent', 'vip_member', 'agent', 'dealer', 'customer'));