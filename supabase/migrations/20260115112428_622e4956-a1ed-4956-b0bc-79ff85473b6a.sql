-- Update get_storefront_pricing to allow both agent and admin roles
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