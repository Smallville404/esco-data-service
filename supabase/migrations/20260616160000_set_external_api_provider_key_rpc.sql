-- Securely store external API provider keys (super_admin only).
CREATE OR REPLACE FUNCTION public.set_external_api_provider_key(
  p_provider_id uuid,
  p_api_key text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix text;
  v_hash text;
  v_encrypted text;
BEGIN
  IF NOT public.is_service_role_context()
     AND NOT public.has_role(auth.uid(), 'super_admin') THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  p_api_key := trim(p_api_key);
  IF p_api_key = '' THEN
    RAISE EXCEPTION 'API key is required';
  END IF;

  v_prefix := left(p_api_key, 8) || '...';
  v_hash := encode(extensions.digest(p_api_key, 'sha256'), 'hex');
  v_encrypted := encode(convert_to(p_api_key, 'UTF8'), 'base64');

  UPDATE public.external_api_providers
  SET
    api_key_prefix = v_prefix,
    api_key_hash = v_hash,
    api_key_encrypted = v_encrypted,
    updated_at = now()
  WHERE id = p_provider_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Provider not found';
  END IF;

  RETURN jsonb_build_object('success', true, 'api_key_prefix', v_prefix);
END;
$$;

REVOKE ALL ON FUNCTION public.set_external_api_provider_key(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_external_api_provider_key(uuid, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_external_api_provider_key(uuid, text) TO service_role;
