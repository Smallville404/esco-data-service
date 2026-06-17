-- Create RPC function to get storefront AFA pricing
-- This function returns AFA registration pricing for a given agent's storefront
CREATE OR REPLACE FUNCTION public.get_storefront_afa_pricing(p_agent_id uuid)
RETURNS TABLE(
  id uuid,
  agent_id uuid,
  price numeric,
  is_active boolean
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  -- Verify agent/admin has active store
  IF NOT EXISTS (
    SELECT 1 FROM profiles 
    WHERE profiles.id = p_agent_id 
      AND store_is_active = true 
      AND role IN ('agent', 'admin')
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT 
    aap.id,
    aap.agent_id,
    aap.price,
    aap.is_active
  FROM agent_afa_pricing aap
  WHERE aap.agent_id = p_agent_id
    AND aap.is_active = true;
END;
$$;

-- Grant execute permission to public (anonymous and authenticated)
GRANT EXECUTE ON FUNCTION public.get_storefront_afa_pricing(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.get_storefront_afa_pricing(uuid) TO authenticated;