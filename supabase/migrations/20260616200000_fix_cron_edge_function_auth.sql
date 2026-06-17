-- Restore Authorization header for pg_cron → Edge Function calls.
-- Migration 20260616150000 dropped the Bearer token; Supabase gateway returns 401 without it.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM vault.secrets WHERE name = 'SUPABASE_ANON_KEY') THEN
    PERFORM vault.create_secret(
      'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImprYXF6eWRjZ2ZwdXVsbXB6dG9kIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODE1MTYxNjQsImV4cCI6MjA5NzA5MjE2NH0.nupxUtfnFOAAp14sMFrF6L88EXiww1Zz-xNl4dWMJj0',
      'SUPABASE_ANON_KEY',
      'Public anon key for pg_cron edge function Authorization header'
    );
  END IF;
END $$;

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
