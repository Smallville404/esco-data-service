-- Create a function to notify super admins when AFA order is created
CREATE OR REPLACE FUNCTION public.notify_super_admin_afa_order()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  edge_function_url TEXT;
  service_role_key TEXT;
BEGIN
  -- Call the edge function via pg_net (async HTTP request)
  -- The edge function URL is constructed from environment
  edge_function_url := 'https://adoefozylowntdjktpkk.supabase.co/functions/v1/notify-super-admin-afa-order';
  
  -- Make async HTTP POST to the edge function
  PERFORM net.http_post(
    url := edge_function_url,
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || current_setting('app.settings.service_role_key', true)
    ),
    body := jsonb_build_object('record', row_to_json(NEW))
  );
  
  RETURN NEW;
EXCEPTION
  WHEN OTHERS THEN
    -- Log but don't fail the insert
    RAISE WARNING 'Failed to notify super admins of AFA order: %', SQLERRM;
    RETURN NEW;
END;
$$;

-- Create trigger on afa_orders table
DROP TRIGGER IF EXISTS trigger_notify_super_admin_afa_order ON public.afa_orders;

CREATE TRIGGER trigger_notify_super_admin_afa_order
  AFTER INSERT ON public.afa_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.notify_super_admin_afa_order();