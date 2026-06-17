-- Create table for role-based data plan pricing (Super Admin -> Admin tiers)
CREATE TABLE public.data_plan_tier_pricing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id uuid NOT NULL REFERENCES public.data_plans(id) ON DELETE CASCADE,
  pricing_tier text NOT NULL CHECK (pricing_tier IN ('master', 'agent', 'dealer', 'customer')),
  price numeric NOT NULL DEFAULT 0,
  is_out_of_stock boolean DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(plan_id, pricing_tier)
);

-- Enable RLS
ALTER TABLE public.data_plan_tier_pricing ENABLE ROW LEVEL SECURITY;

-- Super admins can manage all tier pricing
DROP POLICY IF EXISTS "Super admins can manage tier pricing" ON public.data_plan_tier_pricing;

CREATE POLICY "Super admins can manage tier pricing"
ON public.data_plan_tier_pricing
FOR ALL
USING (has_role(auth.uid(), 'super_admin'))
WITH CHECK (has_role(auth.uid(), 'super_admin'));

-- Everyone can view tier pricing (needed for purchases)
DROP POLICY IF EXISTS "Everyone can view tier pricing" ON public.data_plan_tier_pricing;

CREATE POLICY "Everyone can view tier pricing"
ON public.data_plan_tier_pricing
FOR SELECT
USING (true);

-- Create trigger for updated_at
CREATE TRIGGER update_data_plan_tier_pricing_updated_at
BEFORE UPDATE ON public.data_plan_tier_pricing
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();