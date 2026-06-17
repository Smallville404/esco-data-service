-- Enable pgcrypto in extensions schema
CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA extensions;

-- Update create_admin_api_key to use extensions.gen_random_bytes
CREATE OR REPLACE FUNCTION public.create_admin_api_key(_admin_id uuid, _name text DEFAULT 'Default API Key'::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'extensions'
AS $function$
DECLARE
  _actor_role app_role;
  _api_key text;
  _hash text;
  _prefix text;
  _key_id uuid;
BEGIN
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF auth.uid() <> _admin_id AND _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  _api_key := 'dlk_' || encode(extensions.gen_random_bytes(32), 'hex');
  _hash := encode(extensions.digest(_api_key, 'sha256'), 'hex');
  _prefix := left(_api_key, 8);

  INSERT INTO public.admin_api_keys (admin_id, api_key_hash, api_key_prefix, name, is_active)
  VALUES (_admin_id, _hash, _prefix, coalesce(_name, 'Default API Key'), true)
  RETURNING id INTO _key_id;

  PERFORM public.log_audit_event(
    auth.uid(),
    'api_key_created',
    'admin_api_keys',
    _key_id,
    NULL,
    jsonb_build_object('admin_id', _admin_id, 'name', coalesce(_name, 'Default API Key'), 'prefix', _prefix)
  );

  RETURN jsonb_build_object('api_key', _api_key, 'prefix', _prefix, 'id', _key_id);
END;
$function$;