CREATE OR REPLACE FUNCTION public.get_storefront_afa_pricing(p_agent_id uuid)
 RETURNS TABLE(id uuid, agent_id uuid, price numeric, is_active boolean)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Verify store owner has an active storefront. Unified user model: super_admin + admin.
  IF NOT EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.id = p_agent_id
      AND store_is_active = true
      AND role IN ('agent', 'admin', 'super_admin')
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
$function$;