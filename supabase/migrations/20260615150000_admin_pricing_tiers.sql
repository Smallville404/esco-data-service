-- Registry for admin pricing tiers (Super Admin -> Admin pricing)
CREATE TABLE IF NOT EXISTS public.admin_pricing_tiers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  value TEXT NOT NULL UNIQUE,
  label TEXT NOT NULL,
  description TEXT,
  color TEXT NOT NULL DEFAULT 'bg-gray-500/10 text-gray-600',
  is_system BOOLEAN NOT NULL DEFAULT false,
  sort_order INT NOT NULL DEFAULT 100,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE public.admin_pricing_tiers ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users can read admin pricing tiers"
  ON public.admin_pricing_tiers
  FOR SELECT
  TO authenticated
  USING (true);

CREATE POLICY "Super admins manage admin pricing tiers"
  ON public.admin_pricing_tiers
  FOR ALL
  TO authenticated
  USING (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.role = 'super_admin'
    )
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.profiles
      WHERE profiles.id = auth.uid() AND profiles.role = 'super_admin'
    )
  );

CREATE TRIGGER update_admin_pricing_tiers_updated_at
  BEFORE UPDATE ON public.admin_pricing_tiers
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Seed built-in tiers (match application constants)
INSERT INTO public.admin_pricing_tiers (value, label, description, color, is_system, sort_order)
VALUES
  ('master', 'Master', 'Top-tier admins with best pricing', 'bg-amber-500/10 text-amber-600', true, 1),
  ('super_dealer', 'Super Dealer', 'Elite dealer tier', 'bg-rose-500/10 text-rose-600', true, 2),
  ('premium', 'Premium', 'Premium admin tier', 'bg-emerald-500/10 text-emerald-600', true, 3),
  ('super_agent', 'Super Agent', 'Enhanced agent tier', 'bg-cyan-500/10 text-cyan-600', true, 4),
  ('vip_member', 'VIP Member', 'VIP membership tier', 'bg-violet-500/10 text-violet-600', true, 5),
  ('agent', 'Agent', 'Standard admin pricing tier', 'bg-blue-500/10 text-blue-600', true, 6),
  ('dealer', 'Dealer', 'Dealer level admin pricing', 'bg-purple-500/10 text-purple-600', true, 7),
  ('customer', 'Customer', 'Default admin pricing tier', 'bg-gray-500/10 text-gray-600', true, 8)
ON CONFLICT (value) DO NOTHING;

-- Allow dynamic tier values on pricing tables
ALTER TABLE public.data_plan_tier_pricing
  DROP CONSTRAINT IF EXISTS data_plan_tier_pricing_pricing_tier_check;

ALTER TABLE public.afa_tier_pricing
  DROP CONSTRAINT IF EXISTS afa_tier_pricing_pricing_tier_check;

-- Ensure every registered tier has AFA pricing row
INSERT INTO public.afa_tier_pricing (pricing_tier, price, is_active)
SELECT apt.value, COALESCE(existing.price, 0), COALESCE(existing.is_active, true)
FROM public.admin_pricing_tiers apt
LEFT JOIN public.afa_tier_pricing existing ON existing.pricing_tier = apt.value
WHERE existing.pricing_tier IS NULL
ON CONFLICT (pricing_tier) DO NOTHING;
