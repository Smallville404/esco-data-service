-- Create function to clean up old notifications (older than 2 days)
CREATE OR REPLACE FUNCTION public.cleanup_old_notifications()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.notifications
  WHERE created_at < now() - interval '2 days';
END;
$$;

-- Enable pg_cron extension if not already enabled
CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Schedule the cleanup to run every hour
SELECT cron.schedule(
  'cleanup-old-notifications',
  '0 * * * *',  -- Run every hour at minute 0
  $$SELECT public.cleanup_old_notifications()$$
);

-- Also run cleanup immediately to clear any existing old notifications
SELECT public.cleanup_old_notifications();