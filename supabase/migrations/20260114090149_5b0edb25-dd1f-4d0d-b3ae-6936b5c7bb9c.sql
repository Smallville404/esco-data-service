
-- Fix search_path security issue for cleanup_external_api_logs function
CREATE OR REPLACE FUNCTION cleanup_external_api_logs()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
  -- Delete logs older than the 100 most recent for this provider
  DELETE FROM external_api_logs
  WHERE id IN (
    SELECT id FROM external_api_logs
    WHERE provider_id = NEW.provider_id
    ORDER BY created_at DESC
    OFFSET 100
  );
  RETURN NEW;
END;
$$;
