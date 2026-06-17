-- Create table for tier-based AFA pricing (Super Admin -> Admin tiers)
CREATE TABLE public.afa_tier_pricing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  pricing_tier text NOT NULL CHECK (pricing_tier IN ('master', 'agent', 'dealer', 'customer')),
  price numeric NOT NULL DEFAULT 0,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(pricing_tier)
);

-- Enable RLS
ALTER TABLE public.afa_tier_pricing ENABLE ROW LEVEL SECURITY;

-- Super admins can manage all tier pricing
DROP POLICY IF EXISTS "Super admins can manage AFA tier pricing" ON public.afa_tier_pricing;

CREATE POLICY "Super admins can manage AFA tier pricing"
ON public.afa_tier_pricing
FOR ALL
USING (has_role(auth.uid(), 'super_admin'))
WITH CHECK (has_role(auth.uid(), 'super_admin'));

-- Everyone can view tier pricing (needed for purchases)
DROP POLICY IF EXISTS "Everyone can view AFA tier pricing" ON public.afa_tier_pricing;

CREATE POLICY "Everyone can view AFA tier pricing"
ON public.afa_tier_pricing
FOR SELECT
USING (true);

-- Create trigger for updated_at
CREATE TRIGGER update_afa_tier_pricing_updated_at
BEFORE UPDATE ON public.afa_tier_pricing
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Insert default pricing from base price
INSERT INTO public.afa_tier_pricing (pricing_tier, price) VALUES
('master', 5.00),
('agent', 5.00),
('dealer', 5.00),
('customer', 5.00);