-- Drop the old cron job
SELECT cron.unschedule('external-api-cron-job');

-- Create a new cron job that uses the x-cron-secret header
SELECT cron.schedule(
  'external-api-cron-job',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://adoefozylowntdjktpkk.supabase.co/functions/v1/external-api-cron',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'CRON_SECRET' LIMIT 1)
    ),
    body := '{}'::jsonb
  );
  $$
);