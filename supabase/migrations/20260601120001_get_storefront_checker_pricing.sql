-- Public storefront: expose active result checker pricing and stock for a merchant store
CREATE OR REPLACE FUNCTION public.get_storefront_checker_pricing(p_agent_id uuid)
RETURNS TABLE(
  wassce_price numeric,
  bece_price numeric,
  is_wassce_active boolean,
  is_bece_active boolean,
  wassce_stock bigint,
  bece_stock bigint
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  v_pin_admin_id uuid;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.id = p_agent_id
      AND store_is_active = true
      AND role IN ('agent', 'admin')
  ) THEN
    RETURN;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM admin_result_checker_settings m
    WHERE m.admin_id = p_agent_id
      AND (m.is_wassce_active OR m.is_bece_active)
  ) THEN
    RETURN;
  END IF;

  SELECT s.admin_id INTO v_pin_admin_id
  FROM admin_result_checker_settings s
  WHERE s.admin_id <> p_agent_id
  ORDER BY s.created_at
  LIMIT 1;

  IF v_pin_admin_id IS NULL THEN
    SELECT s.admin_id INTO v_pin_admin_id
    FROM admin_result_checker_settings s
    ORDER BY s.created_at
    LIMIT 1;
  END IF;

  RETURN QUERY
  SELECT
    COALESCE(m.wassce_price, 0::numeric),
    COALESCE(m.bece_price, 0::numeric),
    COALESCE(m.is_wassce_active, false),
    COALESCE(m.is_bece_active, false),
    CASE WHEN v_pin_admin_id IS NULL THEN 0::bigint ELSE (
      SELECT COUNT(*)::bigint FROM result_checker_pins p
      WHERE p.admin_id = v_pin_admin_id
        AND p.exam_type = 'WASSCE'
        AND p.status = 'available'
    ) END,
    CASE WHEN v_pin_admin_id IS NULL THEN 0::bigint ELSE (
      SELECT COUNT(*)::bigint FROM result_checker_pins p
      WHERE p.admin_id = v_pin_admin_id
        AND p.exam_type = 'BECE'
        AND p.status = 'available'
    ) END
  FROM admin_result_checker_settings m
  WHERE m.admin_id = p_agent_id;
END;
$$;

GRANT EXECUTE ON FUNCTION public.get_storefront_checker_pricing(uuid) TO anon;
GRANT EXECUTE ON FUNCTION public.get_storefront_checker_pricing(uuid) TO authenticated;
