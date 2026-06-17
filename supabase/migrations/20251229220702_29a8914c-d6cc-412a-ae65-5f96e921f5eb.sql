-- Add pricing_tier column to agent_pricing to support tier-specific prices
ALTER TABLE public.agent_pricing 
ADD COLUMN IF NOT EXISTS pricing_tier TEXT DEFAULT 'subscriber';

-- Drop the existing unique constraint if it exists
ALTER TABLE public.agent_pricing 
DROP CONSTRAINT IF EXISTS agent_pricing_admin_id_plan_id_key;

-- Create new unique constraint that includes pricing_tier
ALTER TABLE public.agent_pricing 
ADD CONSTRAINT agent_pricing_admin_plan_tier_key UNIQUE (admin_id, plan_id, pricing_tier);

-- Add comment for documentation
COMMENT ON COLUMN public.agent_pricing.pricing_tier IS 'Pricing tier: subscriber, wholesaler, or customer';