-- Create Sunday pricing table for MTN network
CREATE TABLE public.sunday_mtn_pricing (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  plan_id UUID NOT NULL REFERENCES public.data_plans(id) ON DELETE CASCADE,
  pricing_tier TEXT NOT NULL,
  sunday_price NUMERIC NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(plan_id, pricing_tier)
);

-- Create Sunday pricing settings table for global control
CREATE TABLE public.sunday_pricing_settings (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  is_active BOOLEAN NOT NULL DEFAULT false,
  force_override BOOLEAN NOT NULL DEFAULT false,
  force_override_value BOOLEAN DEFAULT NULL,
  force_override_by UUID REFERENCES public.profiles(id),
  force_override_at TIMESTAMP WITH TIME ZONE,
  switch_hour INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Insert default settings row
INSERT INTO public.sunday_pricing_settings (id, is_active, force_override, switch_hour)
VALUES (gen_random_uuid(), false, false, 0);

-- Enable RLS
ALTER TABLE public.sunday_mtn_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sunday_pricing_settings ENABLE ROW LEVEL SECURITY;

-- RLS policies for sunday_mtn_pricing
CREATE POLICY "Super admins can manage Sunday pricing"
  ON public.sunday_mtn_pricing
  FOR ALL
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Authenticated users can view Sunday pricing"
  ON public.sunday_mtn_pricing
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- RLS policies for sunday_pricing_settings
CREATE POLICY "Super admins can manage Sunday settings"
  ON public.sunday_pricing_settings
  FOR ALL
  USING (has_role(auth.uid(), 'super_admin'::app_role))
  WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

CREATE POLICY "Authenticated users can view Sunday settings"
  ON public.sunday_pricing_settings
  FOR SELECT
  USING (auth.uid() IS NOT NULL);

-- Create function to check if Sunday pricing is currently active
CREATE OR REPLACE FUNCTION public.is_sunday_pricing_active()
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  settings_row sunday_pricing_settings%ROWTYPE;
  current_dow INTEGER;
BEGIN
  -- Get settings
  SELECT * INTO settings_row FROM sunday_pricing_settings LIMIT 1;
  
  -- If force override is enabled, use that value
  IF settings_row.force_override = true THEN
    RETURN COALESCE(settings_row.force_override_value, false);
  END IF;
  
  -- Otherwise check if it's Sunday (0 = Sunday in PostgreSQL)
  current_dow := EXTRACT(DOW FROM now() AT TIME ZONE 'Africa/Accra');
  
  RETURN current_dow = 0;
END;
$$;

-- Create function to get effective MTN price considering Sunday pricing
CREATE OR REPLACE FUNCTION public.get_effective_mtn_price(
  p_plan_id UUID,
  p_pricing_tier TEXT
)
RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  sunday_active BOOLEAN;
  sunday_price NUMERIC;
  regular_price NUMERIC;
BEGIN
  -- Check if Sunday pricing is active
  sunday_active := is_sunday_pricing_active();
  
  IF sunday_active THEN
    -- Try to get Sunday price
    SELECT sp.sunday_price INTO sunday_price
    FROM sunday_mtn_pricing sp
    WHERE sp.plan_id = p_plan_id AND sp.pricing_tier = p_pricing_tier;
    
    IF sunday_price IS NOT NULL THEN
      RETURN sunday_price;
    END IF;
  END IF;
  
  -- Fall back to regular tier pricing
  SELECT price INTO regular_price
  FROM data_plan_tier_pricing
  WHERE plan_id = p_plan_id AND pricing_tier = p_pricing_tier;
  
  IF regular_price IS NOT NULL THEN
    RETURN regular_price;
  END IF;
  
  -- Fall back to base price
  SELECT base_price INTO regular_price
  FROM data_plans
  WHERE id = p_plan_id;
  
  RETURN COALESCE(regular_price, 0);
END;
$$;

-- Add trigger for updated_at
CREATE TRIGGER update_sunday_mtn_pricing_updated_at
  BEFORE UPDATE ON public.sunday_mtn_pricing
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_sunday_pricing_settings_updated_at
  BEFORE UPDATE ON public.sunday_pricing_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();