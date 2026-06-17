
-- Fix the get_storefront_stock RPC to include both agents AND admins (both can have storefronts)
CREATE OR REPLACE FUNCTION public.get_storefront_stock(p_agent_id uuid)
 RETURNS TABLE(network_id uuid, is_out_of_stock boolean)
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
BEGIN
  -- Verify user has active store (can be agent OR admin)
  IF NOT EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = p_agent_id 
      AND store_is_active = true 
      AND role IN ('agent', 'admin')
  ) THEN
    RETURN;
  END IF;

  RETURN QUERY
  SELECT ass.network_id, ass.is_out_of_stock
  FROM agent_store_stock ass
  WHERE ass.agent_id = p_agent_id;
END;
$function$;
