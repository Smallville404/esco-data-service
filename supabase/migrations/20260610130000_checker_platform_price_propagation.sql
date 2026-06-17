-- Super-admin checker price updates: sync pin stock + bump merchant storefront sell prices by delta.

CREATE OR REPLACE FUNCTION public.apply_checker_platform_price_update(
  p_super_admin_id uuid,
  p_wassce_price numeric,
  p_bece_price numeric,
  p_is_wassce_active boolean,
  p_is_bece_active boolean
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_old_wassce numeric := 0;
  v_old_bece numeric := 0;
  v_wassce_delta numeric := 0;
  v_bece_delta numeric := 0;
  v_merchants_bumped integer := 0;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF auth.uid() <> p_super_admin_id AND NOT public.has_role(auth.uid(), 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  IF NOT public.has_role(p_super_admin_id, 'super_admin'::app_role) THEN
    RAISE EXCEPTION 'Invalid super admin id';
  END IF;

  SELECT COALESCE(wassce_price, 0), COALESCE(bece_price, 0)
    INTO v_old_wassce, v_old_bece
  FROM admin_result_checker_settings
  WHERE admin_id = p_super_admin_id;

  v_wassce_delta := COALESCE(p_wassce_price, 0) - v_old_wassce;
  v_bece_delta := COALESCE(p_bece_price, 0) - v_old_bece;

  INSERT INTO admin_result_checker_settings (
    admin_id, wassce_price, bece_price, is_wassce_active, is_bece_active
  )
  VALUES (
    p_super_admin_id, p_wassce_price, p_bece_price, p_is_wassce_active, p_is_bece_active
  )
  ON CONFLICT (admin_id) DO UPDATE SET
    wassce_price = EXCLUDED.wassce_price,
    bece_price = EXCLUDED.bece_price,
    is_wassce_active = EXCLUDED.is_wassce_active,
    is_bece_active = EXCLUDED.is_bece_active,
    updated_at = now();

  UPDATE result_checker_pins
  SET price = p_wassce_price, updated_at = now()
  WHERE admin_id = p_super_admin_id
    AND exam_type = 'WASSCE'
    AND status = 'available';

  UPDATE result_checker_pins
  SET price = p_bece_price, updated_at = now()
  WHERE admin_id = p_super_admin_id
    AND exam_type = 'BECE'
    AND status = 'available';

  IF v_wassce_delta <> 0 THEN
    UPDATE admin_result_checker_settings
    SET
      wassce_price = GREATEST(wassce_price + v_wassce_delta, p_wassce_price),
      updated_at = now()
    WHERE admin_id <> p_super_admin_id
      AND wassce_price > 0;
    GET DIAGNOSTICS v_merchants_bumped = ROW_COUNT;
  END IF;

  IF v_bece_delta <> 0 THEN
    UPDATE admin_result_checker_settings
    SET
      bece_price = GREATEST(bece_price + v_bece_delta, p_bece_price),
      updated_at = now()
    WHERE admin_id <> p_super_admin_id
      AND bece_price > 0;
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'wassce_delta', v_wassce_delta,
    'bece_delta', v_bece_delta,
    'merchants_updated', v_merchants_bumped
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.apply_checker_platform_price_update(uuid, numeric, numeric, boolean, boolean)
  TO authenticated;

-- One-time sync: align pin stock prices and bump merchant sell prices from current super-admin settings.
DO $$
DECLARE
  v_sa_id uuid;
  v_wassce numeric := 0;
  v_bece numeric := 0;
  v_old_wassce numeric := 0;
  v_old_bece numeric := 0;
  v_wassce_delta numeric := 0;
  v_bece_delta numeric := 0;
BEGIN
  SELECT ur.user_id INTO v_sa_id
  FROM user_roles ur
  WHERE ur.role = 'super_admin'
  ORDER BY ur.id
  LIMIT 1;

  IF v_sa_id IS NULL THEN
    RETURN;
  END IF;

  SELECT COALESCE(wassce_price, 0), COALESCE(bece_price, 0)
    INTO v_wassce, v_bece
  FROM admin_result_checker_settings
  WHERE admin_id = v_sa_id;

  IF v_wassce <= 0 AND v_bece <= 0 THEN
    RETURN;
  END IF;

  SELECT COALESCE(MIN(price) FILTER (WHERE exam_type = 'WASSCE' AND status = 'available'), 0),
         COALESCE(MIN(price) FILTER (WHERE exam_type = 'BECE' AND status = 'available'), 0)
    INTO v_old_wassce, v_old_bece
  FROM result_checker_pins
  WHERE admin_id = v_sa_id;

  v_wassce_delta := v_wassce - v_old_wassce;
  v_bece_delta := v_bece - v_old_bece;

  IF v_wassce > 0 THEN
    UPDATE result_checker_pins
    SET price = v_wassce, updated_at = now()
    WHERE admin_id = v_sa_id
      AND exam_type = 'WASSCE'
      AND status = 'available'
      AND price IS DISTINCT FROM v_wassce;
  END IF;

  IF v_bece > 0 THEN
    UPDATE result_checker_pins
    SET price = v_bece, updated_at = now()
    WHERE admin_id = v_sa_id
      AND exam_type = 'BECE'
      AND status = 'available'
      AND price IS DISTINCT FROM v_bece;
  END IF;

  IF v_wassce_delta <> 0 THEN
    UPDATE admin_result_checker_settings
    SET
      wassce_price = GREATEST(wassce_price + v_wassce_delta, v_wassce),
      updated_at = now()
    WHERE admin_id <> v_sa_id
      AND wassce_price > 0;
  END IF;

  IF v_bece_delta <> 0 THEN
    UPDATE admin_result_checker_settings
    SET
      bece_price = GREATEST(bece_price + v_bece_delta, v_bece),
      updated_at = now()
    WHERE admin_id <> v_sa_id
      AND bece_price > 0;
  END IF;
END $$;
