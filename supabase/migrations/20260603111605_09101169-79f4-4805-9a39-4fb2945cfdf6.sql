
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
  v_src_wassce numeric := 0;
  v_src_bece numeric := 0;
  v_m_wassce numeric := 0;
  v_m_bece numeric := 0;
  v_m_wassce_active boolean := false;
  v_m_bece_active boolean := false;
  v_has_settings boolean := false;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.id = p_agent_id
      AND store_is_active = true
      AND role IN ('agent', 'admin', 'super_admin')
  ) THEN
    RETURN;
  END IF;

  -- Pin admin = the Super Admin (upstream source of pins)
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

  -- Source (Super Admin) prices and activation
  SELECT COALESCE(wassce_price,0), COALESCE(bece_price,0)
    INTO v_src_wassce, v_src_bece
  FROM admin_result_checker_settings
  WHERE admin_id = v_pin_admin_id;

  -- Merchant's own row (may not exist)
  SELECT true,
         COALESCE(wassce_price,0), COALESCE(bece_price,0),
         COALESCE(is_wassce_active,false), COALESCE(is_bece_active,false)
    INTO v_has_settings, v_m_wassce, v_m_bece, v_m_wassce_active, v_m_bece_active
  FROM admin_result_checker_settings
  WHERE admin_id = p_agent_id;

  -- If merchant is the super admin themselves, just use their prices/activation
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

  -- For non-super-admin merchants: enable checker if super admin has price>0 and pins available.
  -- Use merchant price if set (>0), else fall back to super admin's price.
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
$$;

GRANT EXECUTE ON FUNCTION public.get_storefront_checker_pricing(uuid) TO anon, authenticated;

-- Default platform-wide payment gateway to Paystack (storefront + wallet topups)
INSERT INTO public.platform_settings (key, value, description)
VALUES ('storefront_payment_gateway', '"paystack"'::jsonb, 'Active gateway for storefront and wallet top-up payments')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
