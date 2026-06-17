-- validate_promotion_code must bypass RLS to read admin_promotion_codes for anonymous sign-up.
-- The "Anyone can view active promotion codes for validation" policy was removed in a prior migration,
-- which caused SECURITY DEFINER validation to return "Invalid code." for valid codes.

CREATE OR REPLACE FUNCTION public.validate_promotion_code(p_code text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_rate_limit_key TEXT;
  v_rate_count INT;
  v_window_ends_at TIMESTAMPTZ;
  v_promo_record RECORD;
  v_referral_record RECORD;
  v_admin_name TEXT;
  v_user_id UUID;
BEGIN
  v_user_id := COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);

  v_rate_limit_key := 'promo_validate_' || p_code;

  SELECT count, window_ends_at INTO v_rate_count, v_window_ends_at
  FROM action_rate_limits
  WHERE user_id = v_user_id
    AND action = v_rate_limit_key
    AND window_ends_at > NOW()
  ORDER BY window_ends_at DESC
  LIMIT 1;

  IF v_rate_count >= 5 THEN
    RETURN json_build_object(
      'success', false,
      'error', 'Too many attempts. Please wait and try again.',
      'rate_limited', true
    );
  END IF;

  INSERT INTO action_rate_limits (user_id, action, count, window_ends_at)
  VALUES (v_user_id, v_rate_limit_key, 1, NOW() + INTERVAL '1 minute')
  ON CONFLICT (user_id, action)
  DO UPDATE SET
    count = CASE
      WHEN action_rate_limits.window_ends_at < NOW() THEN 1
      ELSE action_rate_limits.count + 1
    END,
    window_ends_at = CASE
      WHEN action_rate_limits.window_ends_at < NOW() THEN NOW() + INTERVAL '1 minute'
      ELSE action_rate_limits.window_ends_at
    END;

  SELECT arc.admin_id, arc.uses_count, p.full_name, p.email
  INTO v_referral_record
  FROM admin_referral_codes arc
  JOIN profiles p ON arc.admin_id = p.id
  WHERE arc.code = UPPER(p_code) AND arc.is_active = true
  LIMIT 1;

  IF v_referral_record IS NOT NULL THEN
    v_admin_name := COALESCE(v_referral_record.full_name, v_referral_record.email, 'Unknown Admin');
    RETURN json_build_object(
      'success', true,
      'type', 'admin_referral',
      'admin_id', v_referral_record.admin_id,
      'admin_name', v_admin_name,
      'uses_count', v_referral_record.uses_count
    );
  END IF;

  SELECT * INTO v_promo_record
  FROM admin_promotion_codes
  WHERE code = UPPER(p_code) AND is_active = true
  LIMIT 1;

  IF v_promo_record IS NOT NULL THEN
    IF v_promo_record.expires_at IS NOT NULL AND v_promo_record.expires_at < NOW() THEN
      RETURN json_build_object('success', false, 'error', 'This code has expired.');
    END IF;

    IF v_promo_record.uses_count >= v_promo_record.max_uses THEN
      RETURN json_build_object('success', false, 'error', 'This code has reached its maximum uses.');
    END IF;

    RETURN json_build_object(
      'success', true,
      'type', 'promotion',
      'promo_id', v_promo_record.id,
      'uses_count', v_promo_record.uses_count,
      'max_uses', v_promo_record.max_uses,
      'target_role', CASE WHEN UPPER(p_code) LIKE 'SA_%' THEN 'super_admin' ELSE 'admin' END
    );
  END IF;

  RETURN json_build_object('success', false, 'error', 'Invalid code.');
END;
$$;

CREATE OR REPLACE FUNCTION public.use_promotion_code(
  p_code TEXT,
  p_user_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_promo_record RECORD;
  v_referral_record RECORD;
BEGIN
  SELECT * INTO v_referral_record
  FROM admin_referral_codes
  WHERE code = UPPER(p_code) AND is_active = true
  LIMIT 1;

  IF v_referral_record IS NOT NULL THEN
    UPDATE admin_referral_codes
    SET uses_count = uses_count + 1, updated_at = NOW()
    WHERE id = v_referral_record.id;

    RETURN json_build_object('success', true, 'type', 'admin_referral');
  END IF;

  SELECT * INTO v_promo_record
  FROM admin_promotion_codes
  WHERE code = UPPER(p_code)
    AND is_active = true
    AND (expires_at IS NULL OR expires_at > NOW())
    AND uses_count < max_uses
  LIMIT 1;

  IF v_promo_record IS NOT NULL THEN
    UPDATE admin_promotion_codes
    SET uses_count = uses_count + 1, updated_at = NOW()
    WHERE id = v_promo_record.id;

    RETURN json_build_object('success', true, 'type', 'promotion');
  END IF;

  RETURN json_build_object('success', false, 'error', 'Invalid or expired code.');
END;
$$;

GRANT EXECUTE ON FUNCTION public.validate_promotion_code(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_promotion_code(TEXT, UUID) TO anon, authenticated;
