-- Create table for admin's Sunday agent pricing
-- This stores the prices admins charge their agents on Sundays
CREATE TABLE public.admin_sunday_agent_pricing (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  admin_id UUID NOT NULL,
  plan_id UUID NOT NULL REFERENCES public.data_plans(id) ON DELETE CASCADE,
  pricing_tier TEXT NOT NULL DEFAULT 'subscriber',
  sunday_price NUMERIC NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(admin_id, plan_id, pricing_tier)
);

-- Enable RLS
ALTER TABLE public.admin_sunday_agent_pricing ENABLE ROW LEVEL SECURITY;

-- Admins can manage their own Sunday agent pricing
DROP POLICY IF EXISTS "Admins can manage their Sunday agent pricing" ON public.admin_sunday_agent_pricing;

CREATE POLICY "Admins can manage their Sunday agent pricing"
ON public.admin_sunday_agent_pricing
FOR ALL
USING (admin_id = auth.uid());

-- Agents can view their admin's Sunday pricing
DROP POLICY IF EXISTS "Agents can view their admin's Sunday pricing" ON public.admin_sunday_agent_pricing;

CREATE POLICY "Agents can view their admin's Sunday pricing"
ON public.admin_sunday_agent_pricing
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.id = auth.uid()
    AND profiles.parent_id = admin_sunday_agent_pricing.admin_id
  )
);

-- Super admins can view all Sunday agent pricing
DROP POLICY IF EXISTS "Super admins can view all Sunday agent pricing" ON public.admin_sunday_agent_pricing;

CREATE POLICY "Super admins can view all Sunday agent pricing"
ON public.admin_sunday_agent_pricing
FOR SELECT
USING (get_user_role(auth.uid()) = 'super_admin'::app_role);

-- Create trigger for updated_at
CREATE TRIGGER update_admin_sunday_agent_pricing_updated_at
BEFORE UPDATE ON public.admin_sunday_agent_pricing
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();