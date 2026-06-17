-- COMPREHENSIVE FIX: Prevent ALL double-crediting vulnerabilities in storefront commissions

-- 1. Update credit_wallet_commission RPC to have STRONGER idempotency
-- Now checks for ANY existing credit that could match this order
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text);

CREATE OR REPLACE FUNCTION public.credit_wallet_commission(
  p_user_id uuid, 
  p_amount numeric, 
  p_reference text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_transaction_id uuid;
  v_existing_ref boolean := false;
  v_order_id text;
BEGIN
  -- Check for existing commission with same reference (idempotency check)
  IF p_reference IS NOT NULL THEN
    -- Extract order ID from reference for broader matching
    -- Handles: SF_COMM_{uuid}, SF_COMM_AFA_{uuid}, SF_ADMIN_COMM_{uuid}
    v_order_id := regexp_replace(p_reference, '^SF_(ADMIN_)?COMM_(AFA_)?', '');
    
    -- Check for EXACT reference match OR any reference containing the order ID
    SELECT EXISTS(
      SELECT 1 FROM transactions 
      WHERE user_id = p_user_id
        AND type = 'credit'
        AND source = 'storefront'
        AND (
          reference = p_reference 
          OR (v_order_id IS NOT NULL AND v_order_id <> '' AND reference ILIKE '%' || v_order_id || '%')
        )
    ) INTO v_existing_ref;
    
    IF v_existing_ref THEN
      -- Already processed, return early
      RETURN jsonb_build_object('success', true, 'already_processed', true);
    END IF;
  END IF;

  -- Update wallet commission_balance (NOT regular balance)
  UPDATE wallets 
  SET commission_balance = COALESCE(commission_balance, 0) + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id;
  
  -- If no wallet exists, create one with commission_balance
  IF NOT FOUND THEN
    INSERT INTO wallets (user_id, balance, commission_balance)
    VALUES (p_user_id, 0, p_amount);
  END IF;
  
  -- Create a transaction record for audit trail (with idempotency key)
  v_transaction_id := gen_random_uuid();
  
  IF p_reference IS NOT NULL THEN
    INSERT INTO transactions (
      id, user_id, amount, type, status, reference, description, source
    ) VALUES (
      v_transaction_id,
      p_user_id,
      p_amount,
      'credit',
      'completed',
      p_reference,
      'Storefront commission credited',
      'storefront'
    ) ON CONFLICT DO NOTHING;
    
    -- Check if insert actually happened (could fail due to unique constraint)
    IF NOT FOUND THEN
      -- Rollback balance update since transaction wasn't created
      UPDATE wallets 
      SET commission_balance = commission_balance - p_amount,
          updated_at = now()
      WHERE user_id = p_user_id;
      RETURN jsonb_build_object('success', true, 'already_processed', true);
    END IF;
  END IF;
  
  RETURN jsonb_build_object('success', true, 'transaction_id', v_transaction_id);
END;
$function$;

-- 2. Harden create_admin_commission trigger to skip ALL storefront-related patterns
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
  -- This catches cases where source wasn't properly set - COMPREHENSIVE PATTERN MATCHING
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

  -- CRITICAL FIX #3: Enhanced duplicate check covering ALL possible reference patterns
  -- Includes check for SF_COMM_ and SF_ADMIN_COMM_ references that may exist
  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = parent_admin_id
      AND type IN ('commission', 'credit')
      AND (
        reference LIKE commission_ref || '%' 
        OR reference LIKE 'SF_ADMIN_COMM_%' || NEW.id::text || '%'
        OR reference LIKE 'SF_ADMIN_COMM_%' || COALESCE(NEW.reference, '') || '%'
        OR reference LIKE 'COMM_%' || NEW.id::text || '%'
        -- Also check if ANY storefront commission exists for same user/amount combo recently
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

-- 3. Add unique constraint on transactions for idempotency (if not exists)
-- This is a partial index for storefront credit transactions only
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes 
    WHERE indexname = 'idx_transactions_storefront_reference_unique'
  ) THEN
    CREATE UNIQUE INDEX idx_transactions_storefront_reference_unique 
    ON transactions (user_id, reference) 
    WHERE type = 'credit' AND source = 'storefront' AND reference IS NOT NULL;
  END IF;
END $$;

-- 4. Add index to speed up commission duplicate checks (if not exists)
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes 
    WHERE indexname = 'idx_transactions_commission_lookup'
  ) THEN
    CREATE INDEX idx_transactions_commission_lookup 
    ON transactions (user_id, type, reference) 
    WHERE type IN ('credit', 'commission');
  END IF;
END $$;