-- Resolve account email from phone for password login (no OTP).
CREATE OR REPLACE FUNCTION public.resolve_login_email_by_phone(p_phone text)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_last9 text;
  v_email text;
BEGIN
  IF p_phone IS NULL OR length(trim(p_phone)) < 9 THEN
    RETURN json_build_object('found', false, 'error', 'Invalid phone number');
  END IF;

  v_last9 := right(regexp_replace(p_phone, '\D', '', 'g'), 9);

  IF length(v_last9) <> 9 THEN
    RETURN json_build_object('found', false, 'error', 'Invalid phone number');
  END IF;

  SELECT p.email
  INTO v_email
  FROM public.profiles p
  WHERE p.phone_number IN (
    '+233' || v_last9,
    '233' || v_last9,
    '0' || v_last9
  )
  LIMIT 1;

  IF v_email IS NULL THEN
    RETURN json_build_object('found', false);
  END IF;

  RETURN json_build_object('found', true, 'email', v_email);
END;
$$;

REVOKE ALL ON FUNCTION public.resolve_login_email_by_phone(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.resolve_login_email_by_phone(text) TO anon, authenticated;
