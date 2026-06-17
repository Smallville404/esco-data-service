
-- Fix: Update create_admin_commission trigger to send SMS via the send-sms edge function
-- using pg_net with the service role key (which is available in database settings)

CREATE OR REPLACE FUNCTION public.create_admin_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  parent_admin_id uuid;
  commission_amount numeric;
  commission_ref text;
  agent_name text;
  plan_size numeric;
  network_name text;
  commission_message text;
  reference_text text;
  admin_profile RECORD;
  v_supabase_url text;
  v_service_role_key text;
  v_sms_message text;
BEGIN
  -- Only process purchase transactions
  IF NEW.type <> 'purchase' THEN
    RETURN NEW;
  END IF;

  -- CRITICAL: Skip storefront transactions by source field
  IF NEW.source = 'storefront' THEN
    RETURN NEW;
  END IF;

  -- CRITICAL: Skip storefront transactions by reference pattern
  IF NEW.reference IS NOT NULL AND (
    NEW.reference LIKE 'order_STOREFRONT_%' OR
    NEW.reference LIKE 'SF_%' OR
    NEW.reference LIKE '%STOREFRONT%' OR
    NEW.reference LIKE 'PAYSTACK-%' OR
    NEW.reference ILIKE '%storefront%'
  ) THEN
    RETURN NEW;
  END IF;

  commission_amount := COALESCE(NEW.commission_earned_by_parent, 0);
  IF commission_amount <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT p.parent_id INTO parent_admin_id FROM profiles p WHERE p.id = NEW.user_id;
  IF parent_admin_id IS NULL THEN
    RETURN NEW;
  END IF;

  SELECT COALESCE(full_name, email, 'Agent')
  INTO agent_name
  FROM profiles
  WHERE id = NEW.user_id;

  SELECT dp.size_gb, n.name
  INTO plan_size, network_name
  FROM data_plans dp
  JOIN networks n ON n.id = dp.network_id
  WHERE dp.id = NEW.plan_id;

  commission_ref := 'COMM_' || NEW.id;

  IF plan_size IS NOT NULL AND network_name IS NOT NULL THEN
    commission_message :=
      'Commission received from ' || agent_name ||
      ' sale of ' || trim(to_char(plan_size, 'FM999999990.##')) ||
      'GB ' || network_name;
  ELSE
    commission_message := 'Commission received from ' || agent_name || ' sale';
  END IF;

  reference_text := commission_ref || ' - ' || commission_message;

  -- Enhanced duplicate check
  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = parent_admin_id
      AND type IN ('commission', 'credit')
      AND (
        reference LIKE commission_ref || '%' 
        OR reference LIKE 'SF_ADMIN_COMM_%' || NEW.id::text || '%'
        OR reference LIKE 'SF_ADMIN_COMM_%' || COALESCE(NEW.reference, '') || '%'
        OR reference LIKE 'COMM_%' || NEW.id::text || '%'
        OR (source = 'storefront' AND amount = commission_amount 
            AND created_at >= NOW() - interval '1 hour')
      )
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM public.credit_wallet_commission(parent_admin_id, commission_amount, reference_text);

  -- Get admin profile for SMS notification
  SELECT full_name, phone_number INTO admin_profile
  FROM profiles
  WHERE id = parent_admin_id;

  -- Create in-app notification
  IF admin_profile.phone_number IS NOT NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (
      parent_admin_id,
      'commission_earned',
      'Commission Earned',
      'You earned GHS ' || trim(to_char(commission_amount, 'FM999999990.00')) || ' commission from ' || agent_name || '''s sale.',
      jsonb_build_object(
        'amount', commission_amount,
        'agent_name', agent_name,
        'phone_number', admin_profile.phone_number,
        'details', commission_message
      )
    );

    -- Build SMS message
    v_sms_message := 'Commission Alert: You earned GHS ' || 
      trim(to_char(commission_amount, 'FM999999990.00')) || 
      ' from ' || agent_name || '''s ' ||
      CASE WHEN plan_size IS NOT NULL AND network_name IS NOT NULL 
        THEN trim(to_char(plan_size, 'FM999999990.##')) || 'GB ' || network_name || ' '
        ELSE ''
      END || 'purchase.';

    -- Send SMS via send-sms edge function using pg_net
    BEGIN
      v_supabase_url := current_setting('app.settings.supabase_url', true);
      v_service_role_key := current_setting('app.settings.service_role_key', true);
      
      -- Fallback to reading from config
      IF v_supabase_url IS NULL OR v_supabase_url = '' THEN
        v_supabase_url := 'https://adoefozylowntdjktpkk.supabase.co';
      END IF;

      IF v_service_role_key IS NOT NULL AND v_service_role_key <> '' THEN
        PERFORM net.http_post(
          url := v_supabase_url || '/functions/v1/send-sms',
          body := jsonb_build_object(
            'recipient', admin_profile.phone_number,
            'message', v_sms_message,
            'notification_type', 'commission_alert',
            'user_id', parent_admin_id::text
          ),
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', 'Bearer ' || v_service_role_key
          )
        );
      ELSE
        -- Fallback: Use anon key (send-sms may accept it)
        PERFORM net.http_post(
          url := v_supabase_url || '/functions/v1/send-sms',
          body := jsonb_build_object(
            'recipient', admin_profile.phone_number,
            'message', v_sms_message,
            'notification_type', 'commission_alert',
            'user_id', parent_admin_id::text
          ),
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'apikey', 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFkb2Vmb3p5bG93bnRkamt0cGtrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY5ODcyMzEsImV4cCI6MjA4MjU2MzIzMX0.0XA-sBEUeBtuRNRV_XWAt4QudHYHVnDPGfU4QXnqirc',
            'Authorization', 'Bearer eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImFkb2Vmb3p5bG93bnRkamt0cGtrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjY5ODcyMzEsImV4cCI6MjA4MjU2MzIzMX0.0XA-sBEUeBtuRNRV_XWAt4QudHYHVnDPGfU4QXnqirc'
          )
        );
      END IF;
    EXCEPTION WHEN OTHERS THEN
      -- Don't block commission crediting if SMS fails
      RAISE WARNING 'Failed to send commission SMS via edge function: %', SQLERRM;
    END;
  END IF;

  RETURN NEW;
END;
$function$;
