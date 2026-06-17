-- Ensure external-api-cron runs every minute on this project (idempotent).
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

CREATE OR REPLACE FUNCTION public.cron_edge_function_headers()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_secret text;
BEGIN
  SELECT decrypted_secret INTO v_secret
  FROM vault.decrypted_secrets
  WHERE name = 'CRON_SECRET'
  LIMIT 1;

  RETURN jsonb_build_object(
    'Content-Type', 'application/json',
    'x-cron-secret', COALESCE(v_secret, '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cron_edge_function_headers() FROM PUBLIC;

SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname = 'external-api-cron-job';

SELECT cron.schedule(
  'external-api-cron-job',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://jkaqzydcgfpuulmpztod.supabase.co/functions/v1/external-api-cron',
    headers := public.cron_edge_function_headers(),
    body := '{}'::jsonb
  );
  $$
);
