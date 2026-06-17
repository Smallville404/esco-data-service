
-- Update create_admin_commission to cascade commissions up the hierarchy
-- When a sub-agent makes a purchase:
--   1. Parent agent gets: sub-agent price - agent's tier cost (already handled)
--   2. Grandparent admin gets: agent's tier cost - admin's tier cost (NEW)

CREATE OR REPLACE FUNCTION public.create_admin_commission()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  parent_user_id uuid;
  parent_role app_role;
  grandparent_id uuid;
  grandparent_tier text;
  commission_amount numeric;
  admin_margin numeric;
  grandparent_cost numeric;
  parent_tier_cost numeric;
  commission_ref text;
  admin_commission_ref text;
  agent_name text;
  parent_name text;
  plan_size numeric;
  network_name text;
  commission_message text;
  admin_commission_message text;
  reference_text text;
  admin_reference_text text;
  admin_profile RECORD;
  grandparent_profile RECORD;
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

  -- Get parent info including their role
  SELECT p.parent_id, p.full_name, ur.role 
  INTO parent_user_id, parent_name, parent_role
  FROM profiles p
  LEFT JOIN user_roles ur ON ur.user_id = p.id
  WHERE p.id = NEW.user_id;

  -- Actually we need the PARENT's info, not the purchaser's
  -- parent_user_id is the purchaser's parent
  SELECT p.parent_id INTO parent_user_id FROM profiles p WHERE p.id = NEW.user_id;
  IF parent_user_id IS NULL THEN
    RETURN NEW;
  END IF;

  -- Get parent's role to determine if we need to cascade
  SELECT ur.role INTO parent_role FROM user_roles ur WHERE ur.user_id = parent_user_id;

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

  -- Enhanced duplicate check for direct parent commission
  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = parent_user_id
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
    -- Already credited parent, but still check grandparent below
    NULL;
  ELSE
    -- Credit the direct parent (agent or admin)
    PERFORM public.credit_wallet_commission(parent_user_id, commission_amount, reference_text);

    -- Send notification and SMS to direct parent
    SELECT full_name, phone_number INTO admin_profile
    FROM profiles
    WHERE id = parent_user_id;

    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (
      parent_user_id,
      'commission_earned',
      'Commission Earned',
      'You earned GHS ' || trim(to_char(commission_amount, 'FM999999990.00')) || ' commission from ' || agent_name || '''s sale.',
      jsonb_build_object(
        'amount', commission_amount,
        'agent_name', agent_name,
        'phone_number', COALESCE(admin_profile.phone_number, ''),
        'details', commission_message
      )
    );

    IF admin_profile.phone_number IS NOT NULL THEN
      v_sms_message := 'Commission Alert: You earned GHS ' || 
        trim(to_char(commission_amount, 'FM999999990.00')) || 
        ' from ' || agent_name || '''s ' ||
        CASE WHEN plan_size IS NOT NULL AND network_name IS NOT NULL 
          THEN trim(to_char(plan_size, 'FM999999990.##')) || 'GB ' || network_name || ' '
          ELSE ''
        END || 'purchase.';

      BEGIN
        v_supabase_url := current_setting('app.settings.supabase_url', true);
        v_service_role_key := current_setting('app.settings.service_role_key', true);
        
        IF v_supabase_url IS NULL OR v_supabase_url = '' THEN
          v_supabase_url := 'https://adoefozylowntdjktpkk.supabase.co';
        END IF;

        IF v_service_role_key IS NOT NULL AND v_service_role_key <> '' THEN
          PERFORM net.http_post(
            url := v_supabase_url || '/functions/v1/send-sms',
            headers := jsonb_build_object(
              'Content-Type', 'application/json',
              'Authorization', 'Bearer ' || v_service_role_key
            ),
            body := jsonb_build_object(
              'recipient', admin_profile.phone_number,
              'message', v_sms_message
            )
          );
        END IF;
      EXCEPTION WHEN OTHERS THEN
        NULL; -- SMS failure should not block commission
      END;
    END IF;
  END IF;

  -- CASCADING: If parent is an agent, also credit the grandparent admin
  IF parent_role = 'agent' THEN
    -- Get grandparent (the admin above the agent)
    SELECT p.parent_id INTO grandparent_id FROM profiles p WHERE p.id = parent_user_id;
    
    IF grandparent_id IS NOT NULL THEN
      -- Get grandparent's tier
      SELECT pricing_tier INTO grandparent_tier FROM profiles WHERE id = grandparent_id;
      grandparent_tier := COALESCE(grandparent_tier, 'customer');
      
      -- Get grandparent's cost for this plan
      SELECT price INTO grandparent_cost
      FROM data_plan_tier_pricing
      WHERE plan_id = NEW.plan_id AND pricing_tier = grandparent_tier;
      grandparent_cost := COALESCE(grandparent_cost, (SELECT base_price FROM data_plans WHERE id = NEW.plan_id));
      
      -- Get parent agent's tier cost (what the agent pays)
      DECLARE
        v_parent_pricing_tier text;
      BEGIN
        SELECT pricing_tier INTO v_parent_pricing_tier FROM profiles WHERE id = parent_user_id;
        v_parent_pricing_tier := COALESCE(v_parent_pricing_tier, 'customer');
        
        -- Check agent_pricing first (admin-set agent pricing)
        SELECT agent_price INTO parent_tier_cost
        FROM agent_pricing
        WHERE plan_id = NEW.plan_id AND admin_id = grandparent_id AND pricing_tier = v_parent_pricing_tier;
        
        -- Fallback to tier pricing
        IF parent_tier_cost IS NULL THEN
          SELECT price INTO parent_tier_cost
          FROM data_plan_tier_pricing
          WHERE plan_id = NEW.plan_id AND pricing_tier = v_parent_pricing_tier;
        END IF;
        
        parent_tier_cost := COALESCE(parent_tier_cost, (SELECT base_price FROM data_plans WHERE id = NEW.plan_id));
      END;
      
      -- Admin margin = what agent pays - what admin pays
      admin_margin := parent_tier_cost - grandparent_cost;
      
      IF admin_margin > 0 THEN
        -- Get parent agent's name for the commission message
        SELECT COALESCE(full_name, email, 'Agent') INTO parent_name
        FROM profiles WHERE id = parent_user_id;
        
        admin_commission_ref := 'COMM_CASCADE_' || NEW.id;
        
        IF plan_size IS NOT NULL AND network_name IS NOT NULL THEN
          admin_commission_message :=
            'Commission from ' || parent_name || '''s sub-agent ' || agent_name ||
            ' sale of ' || trim(to_char(plan_size, 'FM999999990.##')) ||
            'GB ' || network_name;
        ELSE
          admin_commission_message := 'Commission from ' || parent_name || '''s sub-agent ' || agent_name || ' sale';
        END IF;
        
        admin_reference_text := admin_commission_ref || ' - ' || admin_commission_message;
        
        -- Check for duplicate
        IF NOT EXISTS (
          SELECT 1 FROM transactions
          WHERE user_id = grandparent_id
            AND type IN ('commission', 'credit')
            AND reference LIKE 'COMM_CASCADE_' || NEW.id::text || '%'
        ) THEN
          PERFORM public.credit_wallet_commission(grandparent_id, admin_margin, admin_reference_text);
          
          -- Notify grandparent admin
          SELECT full_name, phone_number INTO grandparent_profile
          FROM profiles WHERE id = grandparent_id;
          
          INSERT INTO notifications (user_id, type, title, message, data)
          VALUES (
            grandparent_id,
            'commission_earned',
            'Sub-Agent Commission',
            'You earned GHS ' || trim(to_char(admin_margin, 'FM999999990.00')) || ' from ' || parent_name || '''s sub-agent sale.',
            jsonb_build_object(
              'amount', admin_margin,
              'agent_name', parent_name,
              'sub_agent_name', agent_name,
              'details', admin_commission_message
            )
          );
          
          -- Send SMS to grandparent admin
          IF grandparent_profile.phone_number IS NOT NULL THEN
            BEGIN
              v_supabase_url := COALESCE(
                current_setting('app.settings.supabase_url', true),
                'https://adoefozylowntdjktpkk.supabase.co'
              );
              v_service_role_key := current_setting('app.settings.service_role_key', true);
              
              IF v_service_role_key IS NOT NULL AND v_service_role_key <> '' THEN
                PERFORM net.http_post(
                  url := v_supabase_url || '/functions/v1/send-sms',
                  headers := jsonb_build_object(
                    'Content-Type', 'application/json',
                    'Authorization', 'Bearer ' || v_service_role_key
                  ),
                  body := jsonb_build_object(
                    'recipient', grandparent_profile.phone_number,
                    'message', 'Sub-Agent Commission: GHS ' || trim(to_char(admin_margin, 'FM999999990.00')) || 
                      ' from ' || parent_name || '''s sub-agent ' || agent_name || '''s purchase.'
                  )
                );
              END IF;
            EXCEPTION WHEN OTHERS THEN
              NULL;
            END;
          END IF;
        END IF;
      END IF;
    END IF;
  END IF;

  RETURN NEW;
END;
$function$;
