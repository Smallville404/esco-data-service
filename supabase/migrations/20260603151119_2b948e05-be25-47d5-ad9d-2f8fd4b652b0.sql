CREATE OR REPLACE FUNCTION public.get_storefront_checker_pricing(p_agent_id uuid)
RETURNS TABLE(wassce_price numeric, bece_price numeric, is_wassce_active boolean, is_bece_active boolean, wassce_stock bigint, bece_stock bigint)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_pin_admin_id uuid;
  v_src_wassce numeric := 0;
  v_src_bece numeric := 0;
  v_m_wassce numeric := 0;
  v_m_bece numeric := 0;
  v_m_wassce_active boolean := false;
  v_m_bece_active boolean := false;
  v_has_settings boolean := false;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = p_agent_id
      AND p.store_is_active = true
      AND p.role IN ('agent', 'admin', 'super_admin')
  ) THEN
    RETURN;
  END IF;

  SELECT ur.user_id INTO v_pin_admin_id
  FROM user_roles ur
  JOIN admin_result_checker_settings s ON s.admin_id = ur.user_id
  WHERE ur.role = 'super_admin'
  ORDER BY s.created_at
  LIMIT 1;

  IF v_pin_admin_id IS NULL THEN
    SELECT s.admin_id INTO v_pin_admin_id
    FROM admin_result_checker_settings s
    ORDER BY s.created_at
    LIMIT 1;
  END IF;

  SELECT COALESCE(s.wassce_price,0), COALESCE(s.bece_price,0)
    INTO v_src_wassce, v_src_bece
  FROM admin_result_checker_settings s
  WHERE s.admin_id = v_pin_admin_id;

  SELECT true,
         COALESCE(s.wassce_price,0), COALESCE(s.bece_price,0),
         COALESCE(s.is_wassce_active,false), COALESCE(s.is_bece_active,false)
    INTO v_has_settings, v_m_wassce, v_m_bece, v_m_wassce_active, v_m_bece_active
  FROM admin_result_checker_settings s
  WHERE s.admin_id = p_agent_id;

  IF p_agent_id = v_pin_admin_id THEN
    RETURN QUERY SELECT
      v_m_wassce,
      v_m_bece,
      v_m_wassce_active,
      v_m_bece_active,
      (SELECT COUNT(*)::bigint FROM result_checker_pins p
         WHERE p.admin_id = v_pin_admin_id AND p.exam_type='WASSCE' AND p.status='available'),
      (SELECT COUNT(*)::bigint FROM result_checker_pins p
         WHERE p.admin_id = v_pin_admin_id AND p.exam_type='BECE' AND p.status='available');
    RETURN;
  END IF;

  RETURN QUERY SELECT
    CASE WHEN v_m_wassce > 0 THEN v_m_wassce ELSE v_src_wassce END,
    CASE WHEN v_m_bece   > 0 THEN v_m_bece   ELSE v_src_bece   END,
    CASE WHEN v_has_settings THEN v_m_wassce_active ELSE (v_src_wassce > 0) END,
    CASE WHEN v_has_settings THEN v_m_bece_active   ELSE (v_src_bece   > 0) END,
    (SELECT COUNT(*)::bigint FROM result_checker_pins p
       WHERE p.admin_id = v_pin_admin_id AND p.exam_type='WASSCE' AND p.status='available'),
    (SELECT COUNT(*)::bigint FROM result_checker_pins p
       WHERE p.admin_id = v_pin_admin_id AND p.exam_type='BECE' AND p.status='available');
END;
$function$;