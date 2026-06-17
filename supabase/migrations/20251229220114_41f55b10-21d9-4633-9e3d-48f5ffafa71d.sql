-- Add pricing_tier column to profiles table for agent role assignment
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS pricing_tier TEXT DEFAULT 'subscriber';

-- Add comment for documentation
COMMENT ON COLUMN public.profiles.pricing_tier IS 'Pricing tier for agents: subscriber, wholesaler, or customer';