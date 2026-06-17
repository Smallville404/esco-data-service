-- Storefront checker prices must never be below current platform cost.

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
SET search_path = public
AS $function$
DECLARE
  v_platform_admin_id uuid;
  v_platform_wassce numeric := 0;
  v_platform_bece numeric := 0;
  v_platform_wassce_active boolean := false;
  v_platform_bece_active boolean := false;
  v_m_wassce numeric := 0;
  v_m_bece numeric := 0;
  v_m_wassce_active boolean := false;
  v_m_bece_active boolean := false;
  v_has_settings boolean := false;
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM profiles p
    WHERE p.id = p_agent_id
      AND p.store_is_active = true
      AND p.role IN ('agent', 'admin', 'super_admin')
  ) THEN
    RETURN;
  END IF;

  v_platform_admin_id := public.get_platform_super_admin_id();
  IF v_platform_admin_id IS NULL THEN
    RETURN;
  END IF;

  SELECT
    COALESCE(s.wassce_price, 0),
    COALESCE(s.bece_price, 0),
    COALESCE(s.is_wassce_active, false),
    COALESCE(s.is_bece_active, false)
  INTO
    v_platform_wassce,
    v_platform_bece,
    v_platform_wassce_active,
    v_platform_bece_active
  FROM admin_result_checker_settings s
  WHERE s.admin_id = v_platform_admin_id;

  SELECT
    true,
    COALESCE(s.wassce_price, 0),
    COALESCE(s.bece_price, 0),
    COALESCE(s.is_wassce_active, false),
    COALESCE(s.is_bece_active, false)
  INTO
    v_has_settings,
    v_m_wassce,
    v_m_bece,
    v_m_wassce_active,
    v_m_bece_active
  FROM admin_result_checker_settings s
  WHERE s.admin_id = p_agent_id;

  IF p_agent_id = v_platform_admin_id THEN
    RETURN QUERY
    SELECT
      v_m_wassce,
      v_m_bece,
      v_m_wassce_active,
      v_m_bece_active,
      (SELECT COUNT(*)::bigint FROM result_checker_pins p
         WHERE p.admin_id = v_platform_admin_id AND p.exam_type = 'WASSCE' AND p.status = 'available'),
      (SELECT COUNT(*)::bigint FROM result_checker_pins p
         WHERE p.admin_id = v_platform_admin_id AND p.exam_type = 'BECE' AND p.status = 'available');
    RETURN;
  END IF;

  RETURN QUERY
  SELECT
    CASE
      WHEN v_m_wassce > 0 THEN GREATEST(v_m_wassce, v_platform_wassce)
      ELSE v_platform_wassce
    END,
    CASE
      WHEN v_m_bece > 0 THEN GREATEST(v_m_bece, v_platform_bece)
      ELSE v_platform_bece
    END,
    CASE WHEN v_has_settings THEN v_m_wassce_active ELSE v_platform_wassce_active END,
    CASE WHEN v_has_settings THEN v_m_bece_active ELSE v_platform_bece_active END,
    (SELECT COUNT(*)::bigint FROM result_checker_pins p
       WHERE p.admin_id = v_platform_admin_id AND p.exam_type = 'WASSCE' AND p.status = 'available'),
    (SELECT COUNT(*)::bigint FROM result_checker_pins p
       WHERE p.admin_id = v_platform_admin_id AND p.exam_type = 'BECE' AND p.status = 'available');
END;
$function$;

-- Persist: raise any merchant sell price that is still below platform cost.
UPDATE admin_result_checker_settings m
SET
  wassce_price = GREATEST(m.wassce_price, p.wassce_price),
  bece_price = GREATEST(m.bece_price, p.bece_price),
  updated_at = now()
FROM admin_result_checker_settings p
WHERE p.admin_id = public.get_platform_super_admin_id()
  AND m.admin_id <> p.admin_id
  AND (
    (m.wassce_price > 0 AND m.wassce_price < p.wassce_price)
    OR (m.bece_price > 0 AND m.bece_price < p.bece_price)
  );
