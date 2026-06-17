
-- Create a function to cleanup old external API logs, keeping only the last 100 per provider
CREATE OR REPLACE FUNCTION cleanup_external_api_logs()
RETURNS TRIGGER AS $$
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
$$ LANGUAGE plpgsql;

-- Create trigger to run after each insert
DROP TRIGGER IF EXISTS trigger_cleanup_external_api_logs ON external_api_logs;
CREATE TRIGGER trigger_cleanup_external_api_logs
AFTER INSERT ON external_api_logs
FOR EACH ROW
EXECUTE FUNCTION cleanup_external_api_logs();
