-- Create a function to send SMS notifications via edge function
-- This will be called by triggers to send SMS for various events

CREATE OR REPLACE FUNCTION public.check_low_balance_and_notify()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  alert_record RECORD;
  user_profile RECORD;
  hours_since_last_notify numeric;
BEGIN
  -- Only trigger on balance decrease
  IF NEW.balance >= OLD.balance THEN
    RETURN NEW;
  END IF;

  -- Check if user has low balance alert enabled
  SELECT * INTO alert_record
  FROM low_balance_alerts
  WHERE user_id = NEW.user_id
    AND is_enabled = true;

  IF NOT FOUND THEN
    RETURN NEW;
  END IF;

  -- Check if balance dropped below threshold
  IF NEW.balance >= alert_record.threshold THEN
    RETURN NEW;
  END IF;

  -- Rate limit: don't notify more than once per 24 hours
  IF alert_record.last_notified_at IS NOT NULL THEN
    hours_since_last_notify := EXTRACT(EPOCH FROM (now() - alert_record.last_notified_at)) / 3600;
    IF hours_since_last_notify < 24 THEN
      RETURN NEW;
    END IF;
  END IF;

  -- Get user profile for phone number
  SELECT full_name, phone_number INTO user_profile
  FROM profiles
  WHERE id = NEW.user_id;

  -- Only proceed if user has a phone number
  IF user_profile.phone_number IS NULL THEN
    RETURN NEW;
  END IF;

  -- Update last notified timestamp
  UPDATE low_balance_alerts
  SET last_notified_at = now()
  WHERE user_id = NEW.user_id;

  -- Insert a notification to trigger the edge function via realtime or webhook
  INSERT INTO notifications (user_id, type, title, message, data)
  VALUES (
    NEW.user_id,
    'low_balance_sms',
    'Low Balance Alert',
    'Your wallet balance (GHS ' || trim(to_char(NEW.balance, 'FM999999990.00')) || ') is below your threshold of GHS ' || trim(to_char(alert_record.threshold, 'FM999999990.00')) || '. Please top up to continue transacting.',
    jsonb_build_object(
      'balance', NEW.balance,
      'threshold', alert_record.threshold,
      'phone_number', user_profile.phone_number,
      'user_name', COALESCE(user_profile.full_name, 'User')
    )
  );

  RETURN NEW;
END;
$$;

-- Create trigger for low balance alerts
DROP TRIGGER IF EXISTS trg_check_low_balance ON wallets;
CREATE TRIGGER trg_check_low_balance
  AFTER UPDATE ON wallets
  FOR EACH ROW
  EXECUTE FUNCTION check_low_balance_and_notify();

-- Update the create_admin_commission function to also create an SMS notification
CREATE OR REPLACE FUNCTION public.create_admin_commission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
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
BEGIN
  IF NEW.type <> 'purchase' THEN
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

  -- Prevent duplicate commission credits
  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = parent_admin_id
      AND type = 'commission'
      AND reference LIKE commission_ref || '%'
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM public.credit_wallet_commission(parent_admin_id, commission_amount, reference_text);

  -- Get admin profile for SMS notification
  SELECT full_name, phone_number INTO admin_profile
  FROM profiles
  WHERE id = parent_admin_id;

  -- Create notification for SMS (only if admin has phone)
  IF admin_profile.phone_number IS NOT NULL THEN
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (
      parent_admin_id,
      'commission_sms',
      'Commission Earned',
      'You earned GHS ' || trim(to_char(commission_amount, 'FM999999990.00')) || ' commission from ' || agent_name || '''s sale.',
      jsonb_build_object(
        'amount', commission_amount,
        'agent_name', agent_name,
        'phone_number', admin_profile.phone_number,
        'details', commission_message
      )
    );
  END IF;

  RETURN NEW;
END;
$$;