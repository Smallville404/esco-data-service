CREATE OR REPLACE FUNCTION public.validate_promotion_code(p_code text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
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
  -- Get current user or use a nil UUID for anonymous
  v_user_id := COALESCE(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
  
  -- Rate limiting: 5 attempts per minute per code
  v_rate_limit_key := 'promo_validate_' || p_code;
  
  SELECT count, window_ends_at INTO v_rate_count, v_window_ends_at
  FROM action_rate_limits
  WHERE action = v_rate_limit_key AND window_ends_at > NOW()
  ORDER BY window_ends_at DESC
  LIMIT 1;
  
  IF v_rate_count >= 5 THEN
    RETURN json_build_object(
      'success', false,
      'error', 'Too many attempts. Please wait and try again.',
      'rate_limited', true
    );
  END IF;
  
  -- Update/insert rate limit counter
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
  
  -- Check admin referral codes first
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
  
  -- Check promotion codes
  SELECT * INTO v_promo_record
  FROM admin_promotion_codes
  WHERE code = UPPER(p_code) AND is_active = true
  LIMIT 1;
  
  IF v_promo_record IS NOT NULL THEN
    -- Check expiry
    IF v_promo_record.expires_at IS NOT NULL AND v_promo_record.expires_at < NOW() THEN
      RETURN json_build_object('success', false, 'error', 'This code has expired.');
    END IF;
    
    -- Check max uses
    IF (v_promo_record.uses_count >= v_promo_record.max_uses) THEN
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
  
  -- No valid code found
  RETURN json_build_object('success', false, 'error', 'Invalid code.');
END;
$$;