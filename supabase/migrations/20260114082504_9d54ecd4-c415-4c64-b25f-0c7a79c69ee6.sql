-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

-- Create the cron job to call the external-api-cron function every minute
SELECT cron.schedule(
  'external-api-cron-job',
  '* * * * *',  -- Every minute
  $$
  SELECT net.http_post(
    url := 'https://adoefozylowntdjktpkk.supabase.co/functions/v1/external-api-cron',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := '{}'::jsonb
  );
  $$
);