-- Fix pg_cron jobs: point to Fab Data project (xaozwzkvmlaremacqamv) and use CRON_SECRET from Vault.
-- Prerequisite: store the same value in Vault AND Edge Function secrets:
--   SELECT vault.create_secret('<your-secret>', 'CRON_SECRET', 'Cron auth for edge functions');

CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Helper: build cron auth headers from Vault CRON_SECRET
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

  IF v_secret IS NULL OR v_secret = '' THEN
    RAISE WARNING 'CRON_SECRET not found in Vault — cron HTTP calls will fail auth until vault.create_secret is run';
  END IF;

  RETURN jsonb_build_object(
    'Content-Type', 'application/json',
    'x-cron-secret', COALESCE(v_secret, '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cron_edge_function_headers() FROM PUBLIC;

-- Remove old jobs (wrong project URL and/or deprecated auth headers)
SELECT cron.unschedule(jobid)
FROM cron.job
WHERE jobname IN (
  'external-api-cron-job',
  'check-external-order-status',
  'verify-pending-topups',
  'verify-pending-payouts',
  'verify-storefront-payments',
  'cleanup-expired-storefront-orders'
);

-- external-api-cron: process pending orders every minute
SELECT cron.schedule(
  'external-api-cron-job',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://xaozwzkvmlaremacqamv.supabase.co/functions/v1/external-api-cron',
    headers := public.cron_edge_function_headers(),
    body := '{}'::jsonb
  );
  $$
);

-- check-external-order-status: poll provider status every minute
SELECT cron.schedule(
  'check-external-order-status',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://xaozwzkvmlaremacqamv.supabase.co/functions/v1/check-external-order-status',
    headers := public.cron_edge_function_headers(),
    body := '{}'::jsonb
  );
  $$
);

-- verify-pending-topups: confirm instant wallet top-ups every 2 minutes
SELECT cron.schedule(
  'verify-pending-topups',
  '*/2 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://xaozwzkvmlaremacqamv.supabase.co/functions/v1/verify-pending-topups',
    headers := public.cron_edge_function_headers(),
    body := '{}'::jsonb
  );
  $$
);

-- verify-pending-payouts: resolve stuck withdrawal escrows every 5 minutes
SELECT cron.schedule(
  'verify-pending-payouts',
  '*/5 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://xaozwzkvmlaremacqamv.supabase.co/functions/v1/verify-pending-payouts',
    headers := public.cron_edge_function_headers(),
    body := '{}'::jsonb
  );
  $$
);

-- verify-storefront-payments: sweep pending storefront payments every 2 minutes
SELECT cron.schedule(
  'verify-storefront-payments',
  '*/2 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://xaozwzkvmlaremacqamv.supabase.co/functions/v1/verify-storefront-payments',
    headers := public.cron_edge_function_headers(),
    body := '{}'::jsonb
  );
  $$
);

-- cleanup-expired-storefront-orders: remove stale pending orders hourly
SELECT cron.schedule(
  'cleanup-expired-storefront-orders',
  '0 * * * *',
  $$
  SELECT net.http_post(
    url := 'https://xaozwzkvmlaremacqamv.supabase.co/functions/v1/cleanup-expired-storefront-orders',
    headers := public.cron_edge_function_headers(),
    body := '{}'::jsonb
  );
  $$
);

-- Fix AFA order notify trigger: was hardcoded to old Supabase project
CREATE OR REPLACE FUNCTION public.notify_super_admin_afa_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://xaozwzkvmlaremacqamv.supabase.co/functions/v1/notify-super-admin-afa-order',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('record', row_to_json(NEW))
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to notify super admins of AFA order: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Fix new-user notify trigger: app.settings.supabase_url was unset
CREATE OR REPLACE FUNCTION public.notify_super_admin_new_user()
RETURNS TRIGGER AS $$
DECLARE
  payload jsonb;
BEGIN
  payload := jsonb_build_object(
    'record', jsonb_build_object(
      'id', NEW.id,
      'email', NEW.email,
      'full_name', NEW.full_name,
      'phone_number', NEW.phone_number,
      'role', NEW.role,
      'created_at', NEW.created_at
    )
  );

  PERFORM net.http_post(
    url := 'https://xaozwzkvmlaremacqamv.supabase.co/functions/v1/notify-super-admin-new-user',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := payload
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    RAISE WARNING 'Failed to notify super admin of new user: %', SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
