-- Supabase Edge Functions require Authorization header; add anon key to cron requests.

CREATE OR REPLACE FUNCTION public.cron_edge_function_headers()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_secret text;
  v_anon_key text;
BEGIN
  SELECT decrypted_secret INTO v_secret
  FROM vault.decrypted_secrets
  WHERE name = 'CRON_SECRET'
  LIMIT 1;

  SELECT decrypted_secret INTO v_anon_key
  FROM vault.decrypted_secrets
  WHERE name = 'SUPABASE_ANON_KEY'
  LIMIT 1;

  IF v_secret IS NULL OR v_secret = '' THEN
    RAISE WARNING 'CRON_SECRET not found in Vault';
  END IF;

  IF v_anon_key IS NULL OR v_anon_key = '' THEN
    RAISE WARNING 'SUPABASE_ANON_KEY not found in Vault';
  END IF;

  RETURN jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || COALESCE(v_anon_key, ''),
    'x-cron-secret', COALESCE(v_secret, '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cron_edge_function_headers() FROM PUBLIC;
