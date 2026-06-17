
-- Custom agent pricing tiers created by Super Admins (global) or Admins (per-admin)
CREATE TABLE public.custom_agent_pricing_tiers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  value TEXT NOT NULL,
  label TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL DEFAULT 'bg-gray-500/10 text-gray-600',
  created_by UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Unique constraint: tier value must be unique per creator (or globally if created_by is null)
CREATE UNIQUE INDEX idx_custom_agent_tiers_unique_value 
  ON public.custom_agent_pricing_tiers (value, COALESCE(created_by, '00000000-0000-0000-0000-000000000000'::uuid));

ALTER TABLE public.custom_agent_pricing_tiers ENABLE ROW LEVEL SECURITY;

-- Super admins can do everything
CREATE POLICY "Super admins full access on custom_agent_pricing_tiers"
  ON public.custom_agent_pricing_tiers
  FOR ALL
  USING (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin')
  )
  WITH CHECK (
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin')
  );

-- Admins can manage their own tiers
CREATE POLICY "Admins manage own custom tiers"
  ON public.custom_agent_pricing_tiers
  FOR ALL
  USING (
    created_by = auth.uid() AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
  )
  WITH CHECK (
    created_by = auth.uid() AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'admin')
  );

-- Admins can read global tiers (created_by IS NULL)
CREATE POLICY "Admins can read global custom tiers"
  ON public.custom_agent_pricing_tiers
  FOR SELECT
  USING (
    created_by IS NULL AND
    EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role IN ('admin', 'super_admin'))
  );

-- Agents can read tiers relevant to them (global + their admin's)
CREATE POLICY "Agents can read relevant custom tiers"
  ON public.custom_agent_pricing_tiers
  FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles 
      WHERE id = auth.uid() 
      AND role = 'agent'
      AND (
        custom_agent_pricing_tiers.created_by IS NULL 
        OR custom_agent_pricing_tiers.created_by = profiles.parent_id
      )
    )
  );

-- Timestamp trigger
CREATE TRIGGER update_custom_agent_pricing_tiers_updated_at
  BEFORE UPDATE ON public.custom_agent_pricing_tiers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();
