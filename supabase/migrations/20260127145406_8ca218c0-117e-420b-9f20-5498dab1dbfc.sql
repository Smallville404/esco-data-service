-- COMPREHENSIVE FIX: Prevent all double-crediting vulnerabilities

-- 1. Harden create_admin_commission trigger to skip ANY storefront-related transaction
-- This includes NULL source values that match storefront reference patterns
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
BEGIN
  -- Only process purchase transactions
  IF NEW.type <> 'purchase' THEN
    RETURN NEW;
  END IF;

  -- CRITICAL FIX #1: Skip storefront transactions by source field
  IF NEW.source = 'storefront' THEN
    RETURN NEW;
  END IF;

  -- CRITICAL FIX #2: Skip storefront transactions even if source is NULL but reference matches patterns
  -- This catches cases where source wasn't properly set
  IF NEW.reference IS NOT NULL AND (
    NEW.reference LIKE 'order_STOREFRONT_%' OR
    NEW.reference LIKE 'SF_%' OR
    NEW.reference LIKE '%STOREFRONT%'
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

  -- CRITICAL FIX #3: Enhanced duplicate check covering ALL possible reference patterns
  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = parent_admin_id
      AND type IN ('commission', 'credit')
      AND (
        reference LIKE commission_ref || '%' 
        OR reference LIKE 'SF_ADMIN_COMM_%' || NEW.id::text || '%'
        OR reference LIKE 'SF_ADMIN_COMM_%' || COALESCE(NEW.reference, '') || '%'
        OR reference LIKE 'COMM_%' || NEW.id::text || '%'
      )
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
$function$;

-- 2. Create a dedicated function for safe admin commission crediting with idempotency
CREATE OR REPLACE FUNCTION public.credit_admin_commission_safe(
  p_admin_id uuid,
  p_amount numeric,
  p_order_id text,
  p_source text DEFAULT 'storefront'
) RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_reference text;
  v_existing_id uuid;
BEGIN
  -- Generate unique reference for this order
  v_reference := 'SF_ADMIN_COMM_' || p_order_id;
  
  -- Check for existing commission credit with this reference
  SELECT id INTO v_existing_id
  FROM transactions
  WHERE user_id = p_admin_id
    AND type IN ('credit', 'commission')
    AND (
      reference LIKE v_reference || '%'
      OR reference LIKE 'COMM_%' || p_order_id || '%'
    )
  LIMIT 1;
  
  IF v_existing_id IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', true,
      'already_processed', true,
      'existing_transaction_id', v_existing_id
    );
  END IF;
  
  -- Credit via the commission-specific RPC (which has its own idempotency)
  PERFORM public.credit_wallet_commission(p_admin_id, p_amount, v_reference);
  
  RETURN jsonb_build_object(
    'success', true,
    'already_processed', false,
    'reference', v_reference
  );
END;
$function$;

-- 3. Add index to speed up commission duplicate checks
CREATE INDEX IF NOT EXISTS idx_transactions_commission_lookup 
ON transactions (user_id, type, reference) 
WHERE type IN ('credit', 'commission');