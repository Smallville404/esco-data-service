
-- Fix: Send SMS directly from create_admin_commission trigger using pg_net
-- This ensures ALL admin commissions (including from agent wallet purchases) trigger SMS alerts
-- Previously, commission_sms notifications were created but the sms-webhook was never configured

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
  v_sms_api_key text;
  v_sms_sender_id text;
  v_sms_body jsonb;
BEGIN
  -- Only process purchase transactions
  IF NEW.type <> 'purchase' THEN
    RETURN NEW;
  END IF;

  -- CRITICAL: Skip storefront transactions by source field
  IF NEW.source = 'storefront' THEN
    RETURN NEW;
  END IF;

  -- CRITICAL: Skip storefront transactions even if source is NULL but reference matches patterns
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

  -- Send SMS directly via pg_net (instead of relying on unconfigured webhook)
  IF admin_profile.phone_number IS NOT NULL THEN
    -- Still create notification for in-app display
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

    -- Send SMS via Moolre API using pg_net
    BEGIN
      v_sms_api_key := current_setting('app.settings.moolre_sms_api_key', true);
      
      -- Fallback: read from vault or secrets
      IF v_sms_api_key IS NULL OR v_sms_api_key = '' THEN
        SELECT decrypted_secret INTO v_sms_api_key
        FROM vault.decrypted_secrets
        WHERE name = 'MOOLRE_SMS_API_KEY'
        LIMIT 1;
      END IF;

      v_sms_sender_id := COALESCE(
        current_setting('app.settings.moolre_sms_sender_id', true),
        'Rexamart GH'
      );

      IF v_sms_sender_id IS NULL OR v_sms_sender_id = '' THEN
        SELECT decrypted_secret INTO v_sms_sender_id
        FROM vault.decrypted_secrets
        WHERE name = 'MOOLRE_SMS_SENDER_ID'
        LIMIT 1;
      END IF;

      v_sms_sender_id := COALESCE(v_sms_sender_id, 'Rexamart GH');

      IF v_sms_api_key IS NOT NULL AND v_sms_api_key <> '' THEN
        v_sms_body := jsonb_build_object(
          'type', 1,
          'senderid', v_sms_sender_id,
          'messages', jsonb_build_array(
            jsonb_build_object(
              'recipient', admin_profile.phone_number,
              'message', 'Commission Alert: You earned GHS ' || 
                trim(to_char(commission_amount, 'FM999999990.00')) || 
                ' from ' || agent_name || '''s ' ||
                CASE WHEN plan_size IS NOT NULL AND network_name IS NOT NULL 
                  THEN trim(to_char(plan_size, 'FM999999990.##')) || 'GB ' || network_name || ' '
                  ELSE ''
                END || 'purchase.',
              'ref', 'comm-sms-' || gen_random_uuid()::text
            )
          )
        );

        PERFORM net.http_post(
          url := 'https://api.moolre.com/open/sms/send',
          body := v_sms_body,
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'X-API-VASKEY', v_sms_api_key
          )
        );
      END IF;
    EXCEPTION WHEN OTHERS THEN
      -- Don't block commission crediting if SMS fails
      RAISE WARNING 'Failed to send commission SMS: %', SQLERRM;
    END;
  END IF;

  RETURN NEW;
END;
$function$;
