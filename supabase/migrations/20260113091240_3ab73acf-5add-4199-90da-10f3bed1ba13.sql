
-- =====================================================
-- FINAL SECURITY TIGHTENING - Fix remaining exposures
-- =====================================================

-- 1. Drop and recreate get_storefront_pricing with updated return type
DROP FUNCTION IF EXISTS public.get_storefront_pricing(UUID);

CREATE FUNCTION public.get_storefront_pricing(p_agent_id UUID)
RETURNS TABLE (
  plan_id UUID,
  price NUMERIC,
  network_id UUID,
  network_name TEXT,
  network_logo_url TEXT,
  size_gb NUMERIC,
  is_active BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
BEGIN
  -- Verify agent has active store
  IF NOT EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = p_agent_id 
      AND store_is_active = true 
      AND role = 'agent'
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT 
    asp.plan_id,
    asp.price,
    dp.network_id,
    n.name as network_name,
    n.logo_url as network_logo_url,
    dp.size_gb,
    asp.is_active
  FROM agent_store_pricing asp
  JOIN data_plans dp ON dp.id = asp.plan_id
  JOIN networks n ON n.id = dp.network_id
  WHERE asp.agent_id = p_agent_id
    AND asp.is_active = true
    AND dp.is_active = true
    AND n.is_active = true
  ORDER BY n.name, dp.size_gb;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_storefront_pricing(UUID) TO anon, authenticated;
