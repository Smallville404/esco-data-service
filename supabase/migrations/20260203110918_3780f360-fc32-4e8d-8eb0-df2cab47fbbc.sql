-- Enable pg_cron extension if not already enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Create cron job to check external order status every 30 seconds
SELECT cron.schedule(
  'check-external-order-status',
  '*/1 * * * *', -- Every minute (cron minimum interval)
  $$
  SELECT net.http_post(
    url := 'https://adoefozylowntdjktpkk.supabase.co/functions/v1/check-external-order-status',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);

-- Also ensure pg_net extension is enabled for HTTP calls
CREATE EXTENSION IF NOT EXISTS pg_net;