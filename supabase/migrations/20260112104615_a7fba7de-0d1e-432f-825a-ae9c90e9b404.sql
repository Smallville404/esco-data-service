-- Create a function to notify super admins of new user registrations
CREATE OR REPLACE FUNCTION public.notify_super_admin_new_user()
RETURNS TRIGGER AS $$
DECLARE
  payload jsonb;
BEGIN
  -- Build the payload with the new record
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

  -- Call the edge function to notify super admins
  PERFORM net.http_post(
    url := CONCAT(current_setting('app.settings.supabase_url', true), '/functions/v1/notify-super-admin-new-user'),
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', CONCAT('Bearer ', current_setting('app.settings.service_role_key', true))
    ),
    body := payload
  );

  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Log the error but don't fail the transaction
    RAISE WARNING 'Failed to notify super admin of new user: %', SQLERRM;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Create trigger to fire on new profile inserts
DROP TRIGGER IF EXISTS on_new_user_notify_super_admin ON public.profiles;
CREATE TRIGGER on_new_user_notify_super_admin
  AFTER INSERT ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_super_admin_new_user();