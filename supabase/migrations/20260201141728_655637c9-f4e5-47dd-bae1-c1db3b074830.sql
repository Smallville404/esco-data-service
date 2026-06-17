-- Create table for agent storefront Sunday pricing
CREATE TABLE IF NOT EXISTS public.agent_store_sunday_pricing (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agent_id uuid NOT NULL,
  plan_id uuid NOT NULL,
  sunday_price numeric NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(agent_id, plan_id)
);

-- Enable RLS
ALTER TABLE public.agent_store_sunday_pricing ENABLE ROW LEVEL SECURITY;

-- RLS Policies
DROP POLICY IF EXISTS "Agents can manage their store Sunday pricing" ON public.agent_store_sunday_pricing;

CREATE POLICY "Agents can manage their store Sunday pricing"
ON public.agent_store_sunday_pricing
FOR ALL
USING (agent_id = auth.uid())
WITH CHECK (agent_id = auth.uid());

DROP POLICY IF EXISTS "Authenticated users can view agent store Sunday pricing" ON public.agent_store_sunday_pricing;

CREATE POLICY "Authenticated users can view agent store Sunday pricing"
ON public.agent_store_sunday_pricing
FOR SELECT
USING (auth.uid() IS NOT NULL);

-- Update trigger for updated_at
CREATE TRIGGER update_agent_store_sunday_pricing_updated_at
BEFORE UPDATE ON public.agent_store_sunday_pricing
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Update get_storefront_pricing to return Sunday prices when Sunday pricing is active
CREATE OR REPLACE FUNCTION public.get_storefront_pricing(p_agent_id uuid)
RETURNS TABLE(
  plan_id uuid,
  price numeric,
  network_id uuid,
  network_name text,
  network_logo_url text,
  size_gb numeric,
  is_active boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_is_sunday_active boolean;
BEGIN
  -- Verify agent/admin has active store
  IF NOT EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = p_agent_id 
      AND store_is_active = true 
      AND role IN ('agent', 'admin')
  ) THEN
    RETURN;
  END IF;

  -- Check if Sunday pricing is currently active
  SELECT public.is_sunday_pricing_active() INTO v_is_sunday_active;

  RETURN QUERY
  SELECT 
    asp.plan_id,
    -- Use Sunday price if active and exists, otherwise regular price
    CASE 
      WHEN v_is_sunday_active AND assp.sunday_price IS NOT NULL THEN assp.sunday_price
      ELSE asp.price
    END as price,
    dp.network_id,
    n.name as network_name,
    n.logo_url as network_logo_url,
    dp.size_gb,
    asp.is_active
  FROM agent_store_pricing asp
  JOIN data_plans dp ON dp.id = asp.plan_id
  JOIN networks n ON n.id = dp.network_id
  LEFT JOIN agent_store_sunday_pricing assp ON assp.agent_id = asp.agent_id AND assp.plan_id = asp.plan_id AND assp.is_active = true
  WHERE asp.agent_id = p_agent_id
    AND asp.is_active = true
    AND dp.is_active = true
    AND n.is_active = true
  ORDER BY n.name, dp.size_gb;
END;
$$;

-- Grant execute permissions
GRANT EXECUTE ON FUNCTION public.get_storefront_pricing(uuid) TO anon, authenticated;