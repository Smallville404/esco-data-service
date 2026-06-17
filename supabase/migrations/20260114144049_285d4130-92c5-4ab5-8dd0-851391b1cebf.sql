-- Drop the old cron job
SELECT cron.unschedule('external-api-cron-job');

-- Create a new cron job that uses anon key with internal marker
SELECT cron.schedule(
  'external-api-cron-job',
  '* * * * *',
  $$
  SELECT net.http_post(
    url := 'https://adoefozylowntdjktpkk.supabase.co/functions/v1/external-api-cron',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFkb2Vmb3p5bG93bnRkamt0cGtrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY5ODcyMzEsImV4cCI6MjA4MjU2MzIzMX0.0XA-sBEUeBtuRNRV_XWAt4QudHYHVnDPGfU4QXnqirc',
      'x-pg-cron-internal', 'true'
    ),
    body := '{}'::jsonb
  );
  $$
);