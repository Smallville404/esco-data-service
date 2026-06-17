-- Generated client cron setup for REPLACE_ESCO_DATASERVICE_SUPABASE_REF
-- 1) Run in Supabase SQL Editor AFTER db push:
--    SELECT vault.create_secret('<SET_CRON_SECRET>', 'CRON_SECRET', 'Cron auth for edge functions');
--    SELECT vault.create_secret('REPLACE_WITH_ANON_KEY_AFTER_CREATING_SUPABASE_PROJECT', 'SUPABASE_ANON_KEY', 'Anon key for pg_cron Authorization header');
-- 2) Set the same CRON_SECRET in Edge Function secrets.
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
    RAISE WARNING 'SUPABASE_ANON_KEY not found in Vault — run vault.create_secret for SUPABASE_ANON_KEY';
  END IF;

  RETURN jsonb_build_object(
    'Content-Type', 'application/json',
    'Authorization', 'Bearer ' || COALESCE(v_anon_key, ''),
    'x-cron-secret', COALESCE(v_secret, '')
  );
END;
$$;

REVOKE ALL ON FUNCTION public.cron_edge_function_headers() FROM PUBLIC;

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

SELECT cron.schedule('external-api-cron-job', '* * * * *', $$
  SELECT net.http_post(url := 'https://REPLACE_ESCO_DATASERVICE_SUPABASE_REF.supabase.co/functions/v1/external-api-cron', headers := public.cron_edge_function_headers(), body := '{}'::jsonb);
$$);

SELECT cron.schedule('check-external-order-status', '* * * * *', $$
  SELECT net.http_post(url := 'https://REPLACE_ESCO_DATASERVICE_SUPABASE_REF.supabase.co/functions/v1/check-external-order-status', headers := public.cron_edge_function_headers(), body := '{}'::jsonb);
$$);

SELECT cron.schedule('verify-pending-topups', '*/2 * * * *', $$
  SELECT net.http_post(url := 'https://REPLACE_ESCO_DATASERVICE_SUPABASE_REF.supabase.co/functions/v1/verify-pending-topups', headers := public.cron_edge_function_headers(), body := '{}'::jsonb);
$$);

SELECT cron.schedule('verify-pending-payouts', '*/5 * * * *', $$
  SELECT net.http_post(url := 'https://REPLACE_ESCO_DATASERVICE_SUPABASE_REF.supabase.co/functions/v1/verify-pending-payouts', headers := public.cron_edge_function_headers(), body := '{}'::jsonb);
$$);

SELECT cron.schedule('verify-storefront-payments', '*/2 * * * *', $$
  SELECT net.http_post(url := 'https://REPLACE_ESCO_DATASERVICE_SUPABASE_REF.supabase.co/functions/v1/verify-storefront-payments', headers := public.cron_edge_function_headers(), body := '{}'::jsonb);
$$);

SELECT cron.schedule('cleanup-expired-storefront-orders', '0 * * * *', $$
  SELECT net.http_post(url := 'https://REPLACE_ESCO_DATASERVICE_SUPABASE_REF.supabase.co/functions/v1/cleanup-expired-storefront-orders', headers := public.cron_edge_function_headers(), body := '{}'::jsonb);
$$);

CREATE OR REPLACE FUNCTION public.notify_super_admin_afa_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  PERFORM net.http_post(
    url := 'https://REPLACE_ESCO_DATASERVICE_SUPABASE_REF.supabase.co/functions/v1/notify-super-admin-afa-order',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := jsonb_build_object('record', row_to_json(NEW))
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Failed to notify super admins of AFA order: %', SQLERRM;
  RETURN NEW;
END;
$$;

CREATE OR REPLACE FUNCTION public.notify_super_admin_new_user()
RETURNS TRIGGER AS $$
DECLARE payload jsonb;
BEGIN
  payload := jsonb_build_object('record', jsonb_build_object(
    'id', NEW.id, 'email', NEW.email, 'full_name', NEW.full_name,
    'phone_number', NEW.phone_number, 'role', NEW.role, 'created_at', NEW.created_at
  ));
  PERFORM net.http_post(
    url := 'https://REPLACE_ESCO_DATASERVICE_SUPABASE_REF.supabase.co/functions/v1/notify-super-admin-new-user',
    headers := jsonb_build_object('Content-Type', 'application/json'),
    body := payload
  );
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Failed to notify super admin of new user: %', SQLERRM;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;
