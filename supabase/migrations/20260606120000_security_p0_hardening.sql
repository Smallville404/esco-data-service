-- P0 security hardening: wallet RPC auth, signup role fix, profile protection

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.is_service_role_context()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(current_setting('request.jwt.claim.role', true), '') = 'service_role';
$$;

CREATE OR REPLACE FUNCTION public.assert_wallet_self_or_elevated(
  p_target_user_id uuid,
  p_reference text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller uuid;
  v_role app_role;
BEGIN
  IF public.is_service_role_context() THEN
    RETURN;
  END IF;

  v_caller := auth.uid();
  IF v_caller IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  IF v_caller = p_target_user_id THEN
    RETURN;
  END IF;

  v_role := get_user_role(v_caller);

  IF v_role = 'super_admin'::app_role THEN
    RETURN;
  END IF;

  -- Agent crediting parent admin commission (AFA / storefront manual paths)
  IF v_role = 'agent'::app_role
     AND p_reference IS NOT NULL
     AND EXISTS (
       SELECT 1 FROM profiles
       WHERE id = v_caller AND parent_id = p_target_user_id
     )
     AND (
       p_reference ILIKE 'AFA%'
       OR p_reference ILIKE 'SF_COMM%'
     )
  THEN
    RETURN;
  END IF;

  -- Agent crediting super admin after checker PIN sale
  IF v_role = 'agent'::app_role
     AND p_reference IS NOT NULL
     AND p_reference ILIKE 'Result Checker Sale:%'
     AND EXISTS (
       SELECT 1 FROM profiles
       WHERE id = p_target_user_id AND role = 'super_admin'::app_role
     )
  THEN
    RETURN;
  END IF;

  RAISE EXCEPTION 'Not authorized to modify this wallet';
END;
$$;

REVOKE ALL ON FUNCTION public.is_service_role_context() FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assert_wallet_self_or_elevated(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.assert_wallet_self_or_elevated(uuid, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Revoke internal-only financial RPCs from client roles
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.transfer_funds(uuid, uuid, numeric, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.lock_withdrawal_funds(uuid, numeric, numeric, text, text) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.complete_withdrawal(uuid, boolean, text, jsonb) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- secure_purchase: caller must match wallet owner
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.secure_purchase(
  p_user_id uuid, p_plan_id uuid, p_phone_number text,
  p_reference text DEFAULT NULL::text, p_description text DEFAULT NULL::text,
  p_source text DEFAULT 'web'::text, p_initiated_by uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_correct_price numeric;
  v_current_balance numeric;
  v_new_balance numeric;
  v_tx_id uuid;
  v_plan_size numeric;
  v_plan_network_name text;
  v_user_role app_role;
  v_parent_id uuid;
  v_parent_tier text;
  v_admin_cost numeric;
  v_commission numeric := 0;
  v_final_description text;
  v_recent_duplicate uuid;
BEGIN
  IF NOT public.is_service_role_context() THEN
    IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
      RAISE EXCEPTION 'Not authorized';
    END IF;
  END IF;

  SELECT id INTO v_recent_duplicate
  FROM transactions
  WHERE user_id = p_user_id
    AND phone_number = p_phone_number
    AND plan_id = p_plan_id
    AND type = 'purchase'
    AND created_at > now() - interval '30 seconds'
  LIMIT 1;

  IF v_recent_duplicate IS NOT NULL THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Duplicate order detected. An identical order was placed moments ago.',
      'duplicate_transaction_id', v_recent_duplicate
    );
  END IF;

  v_correct_price := get_user_plan_price(p_user_id, p_plan_id);

  SELECT dp.size_gb, n.name INTO v_plan_size, v_plan_network_name
  FROM data_plans dp
  JOIN networks n ON dp.network_id = n.id
  WHERE dp.id = p_plan_id;

  SELECT role, parent_id INTO v_user_role, v_parent_id
  FROM profiles WHERE id = p_user_id;

  IF v_user_role = 'agent' AND v_parent_id IS NOT NULL THEN
    SELECT pricing_tier INTO v_parent_tier
    FROM profiles WHERE id = v_parent_id;
    v_parent_tier := COALESCE(v_parent_tier, 'customer');

    SELECT price INTO v_admin_cost
    FROM data_plan_tier_pricing
    WHERE plan_id = p_plan_id AND pricing_tier = v_parent_tier;

    v_admin_cost := COALESCE(v_admin_cost, (SELECT base_price FROM data_plans WHERE id = p_plan_id));

    IF v_correct_price > v_admin_cost THEN
      v_commission := v_correct_price - v_admin_cost;
    END IF;
  END IF;

  SELECT balance INTO v_current_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;

  IF v_current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  IF v_current_balance < v_correct_price THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient balance',
      'available', v_current_balance,
      'required', v_correct_price
    );
  END IF;

  v_new_balance := v_current_balance - v_correct_price;

  v_final_description := COALESCE(
    p_description,
    v_plan_size || 'GB data bundle purchase'
  );

  UPDATE wallets SET balance = v_new_balance, updated_at = now() WHERE user_id = p_user_id;

  INSERT INTO transactions (
    user_id, amount, type, status, phone_number, plan_id, reference,
    commission_earned_by_parent, description, balance_before, balance_after,
    source, initiated_by
  )
  VALUES (
    p_user_id, v_correct_price, 'purchase', 'pending', p_phone_number, p_plan_id,
    COALESCE(p_reference, 'Purchase-' || extract(epoch from now())::bigint::text),
    v_commission, v_final_description, v_current_balance, v_new_balance,
    p_source, COALESCE(p_initiated_by, p_user_id)
  )
  RETURNING id INTO v_tx_id;

  RETURN jsonb_build_object(
    'success', true,
    'new_balance', v_new_balance,
    'transaction_id', v_tx_id,
    'amount_charged', v_correct_price
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.secure_purchase(uuid, uuid, text, text, text, text, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- credit_wallet (jsonb overload used by frontend + edge functions)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.credit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_reference text,
  p_idempotency_key text DEFAULT NULL::text,
  p_description text DEFAULT NULL::text,
  p_initiated_by uuid DEFAULT NULL::uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_transaction_id uuid;
  v_existing_id uuid;
  v_new_balance numeric;
BEGIN
  PERFORM public.assert_wallet_self_or_elevated(
    p_user_id,
    COALESCE(p_idempotency_key, p_reference)
  );

  SELECT balance INTO v_new_balance
  FROM wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_existing_id
    FROM transactions
    WHERE idempotency_key = p_idempotency_key
    LIMIT 1;

    IF v_existing_id IS NOT NULL THEN
      RETURN jsonb_build_object(
        'success', true,
        'already_processed', true,
        'transaction_id', v_existing_id,
        'new_balance', v_new_balance
      );
    END IF;
  END IF;

  UPDATE wallets
  SET balance = balance + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO transactions (
    user_id, type, amount, reference, status, description, idempotency_key, initiated_by
  )
  VALUES (
    p_user_id, 'credit', p_amount, p_reference, 'completed',
    COALESCE(p_description, 'Wallet credit'), p_idempotency_key,
    COALESCE(p_initiated_by, p_user_id)
  )
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_transaction_id;

  IF v_transaction_id IS NULL AND p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_transaction_id
    FROM transactions
    WHERE idempotency_key = p_idempotency_key;

    UPDATE wallets
    SET balance = balance - p_amount,
        updated_at = now()
    WHERE user_id = p_user_id
    RETURNING balance INTO v_new_balance;

    RETURN jsonb_build_object(
      'success', true,
      'already_processed', true,
      'transaction_id', v_transaction_id,
      'new_balance', v_new_balance
    );
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'transaction_id', v_transaction_id,
    'new_balance', v_new_balance
  );
END;
$function$;

GRANT EXECUTE ON FUNCTION public.credit_wallet(uuid, numeric, text, text, text, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- debit_wallet (jsonb overload for purchases / AFA / checker)
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.debit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_phone_number text DEFAULT NULL,
  p_plan_id uuid DEFAULT NULL,
  p_reference text DEFAULT NULL,
  p_commission numeric DEFAULT NULL,
  p_description text DEFAULT NULL,
  p_source text DEFAULT 'web',
  p_initiated_by uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_balance numeric;
  new_balance numeric;
  tx_id uuid;
  final_description text;
BEGIN
  PERFORM public.assert_wallet_self_or_elevated(p_user_id, p_reference);

  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;

  IF current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  IF current_balance < p_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient balance', 'available', current_balance);
  END IF;

  new_balance := current_balance - p_amount;

  final_description := COALESCE(
    p_description,
    CASE
      WHEN p_phone_number IS NOT NULL THEN 'Data bundle purchase for ' || p_phone_number
      WHEN p_reference ILIKE '%Result Checker%' THEN p_reference
      WHEN p_reference ILIKE '%AFA%' THEN 'AFA Registration purchase'
      ELSE 'Wallet debit - ' || COALESCE(p_reference, 'Purchase')
    END
  );

  UPDATE wallets SET balance = new_balance, updated_at = now() WHERE user_id = p_user_id;

  INSERT INTO transactions (
    user_id, amount, type, status, phone_number, plan_id, reference,
    commission_earned_by_parent, description, balance_before, balance_after, source, initiated_by
  )
  VALUES (
    p_user_id, p_amount, 'purchase', 'pending', p_phone_number, p_plan_id, p_reference,
    p_commission, final_description, current_balance, new_balance, p_source,
    COALESCE(p_initiated_by, p_user_id)
  )
  RETURNING id INTO tx_id;

  RETURN jsonb_build_object(
    'success', true,
    'new_balance', new_balance,
    'transaction_id', tx_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.debit_wallet(uuid, numeric, text, uuid, text, numeric, text, text, uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- debit_wallet (uuid overload — revoke client access; service role only)
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.debit_wallet(uuid, numeric, text, text, text, uuid) FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- credit_wallet_commission
-- ---------------------------------------------------------------------------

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
  PERFORM public.assert_wallet_self_or_elevated(p_user_id, p_reference);

  IF p_reference IS NOT NULL THEN
    v_order_id := regexp_replace(p_reference, '^SF_(ADMIN_)?COMM_(AFA_)?', '');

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
      RETURN jsonb_build_object('success', true, 'already_processed', true);
    END IF;
  END IF;

  UPDATE wallets
  SET commission_balance = COALESCE(commission_balance, 0) + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id;

  INSERT INTO transactions (user_id, amount, type, status, reference, description, source)
  VALUES (
    p_user_id, p_amount, 'credit', 'completed', p_reference,
    'Commission earned', 'storefront'
  )
  RETURNING id INTO v_transaction_id;

  RETURN jsonb_build_object('success', true, 'transaction_id', v_transaction_id);
END;
$function$;

GRANT EXECUTE ON FUNCTION public.credit_wallet_commission(uuid, numeric, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- use_promotion_code: authenticated user must match p_user_id
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.use_promotion_code(
  p_code TEXT,
  p_user_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
SET row_security = off
AS $$
DECLARE
  v_promo_record RECORD;
  v_referral_record RECORD;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> p_user_id THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT * INTO v_referral_record
  FROM admin_referral_codes
  WHERE code = UPPER(p_code) AND is_active = true
  LIMIT 1;

  IF v_referral_record IS NOT NULL THEN
    UPDATE admin_referral_codes
    SET uses_count = uses_count + 1, updated_at = NOW()
    WHERE id = v_referral_record.id;

    RETURN json_build_object('success', true, 'type', 'admin_referral');
  END IF;

  SELECT * INTO v_promo_record
  FROM admin_promotion_codes
  WHERE code = UPPER(p_code)
    AND is_active = true
    AND (expires_at IS NULL OR expires_at > NOW())
    AND uses_count < max_uses
  LIMIT 1;

  IF v_promo_record IS NOT NULL THEN
    UPDATE admin_promotion_codes
    SET uses_count = uses_count + 1, updated_at = NOW()
    WHERE id = v_promo_record.id;

    RETURN json_build_object('success', true, 'type', 'promotion');
  END IF;

  RETURN json_build_object('success', false, 'error', 'Invalid or expired code.');
END;
$$;

REVOKE ALL ON FUNCTION public.use_promotion_code(TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.use_promotion_code(TEXT, UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- handle_new_user: never trust client-supplied role
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, role, parent_id, is_approved, pricing_tier)
  VALUES (
    NEW.id,
    NEW.email,
    COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.email),
    'admin'::app_role,
    (NEW.raw_user_meta_data->>'parent_id')::uuid,
    NULL,
    'customer'
  );

  INSERT INTO public.user_roles (user_id, role)
  VALUES (NEW.id, 'admin'::app_role);

  INSERT INTO public.wallets (user_id, balance)
  VALUES (NEW.id, 0);

  RETURN NEW;
END;
$$;

-- ---------------------------------------------------------------------------
-- get_referral_analytics: scope to self unless super_admin
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.get_referral_analytics(
  p_user_id UUID DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_result JSON;
  v_stats RECORD;
BEGIN
  IF NOT public.is_service_role_context() THEN
    IF auth.uid() IS NULL THEN
      RETURN json_build_object('success', false, 'error', 'Authentication required');
    END IF;

    IF p_user_id IS NOT NULL AND p_user_id <> auth.uid()
       AND get_user_role(auth.uid()) <> 'super_admin'::app_role THEN
      RETURN json_build_object('success', false, 'error', 'Not authorized');
    END IF;
  END IF;

  v_user_id := COALESCE(p_user_id, auth.uid());

  IF v_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Authentication required');
  END IF;

  SELECT
    COUNT(*) as total_referrals,
    COUNT(*) FILTER (WHERE status = 'active') as active_referrals,
    COUNT(*) FILTER (WHERE status = 'pending') as pending_referrals,
    COALESCE(SUM(total_transactions), 0) as total_transactions,
    COALESCE(SUM(total_volume), 0) as total_volume,
    COUNT(*) FILTER (WHERE first_transaction_at IS NOT NULL) as converted_referrals
  INTO v_stats
  FROM referral_conversions
  WHERE referrer_id = v_user_id;

  SELECT json_agg(row_to_json(r.*))
  INTO v_result
  FROM (
    SELECT
      rc.id,
      rc.referred_id,
      p.full_name as referred_name,
      p.email as referred_email,
      rc.referral_type,
      rc.status,
      rc.first_transaction_at,
      rc.total_transactions,
      rc.total_volume,
      rc.created_at
    FROM referral_conversions rc
    JOIN profiles p ON p.id = rc.referred_id
    WHERE rc.referrer_id = v_user_id
    ORDER BY rc.created_at DESC
    LIMIT 50
  ) r;

  RETURN json_build_object(
    'success', true,
    'stats', json_build_object(
      'total_referrals', v_stats.total_referrals,
      'active_referrals', v_stats.active_referrals,
      'pending_referrals', v_stats.pending_referrals,
      'converted_referrals', v_stats.converted_referrals,
      'total_transactions', v_stats.total_transactions,
      'total_volume', v_stats.total_volume,
      'conversion_rate', CASE WHEN v_stats.total_referrals > 0
        THEN ROUND((v_stats.converted_referrals::numeric / v_stats.total_referrals) * 100, 1)
        ELSE 0 END
    ),
    'referrals', COALESCE(v_result, '[]'::json)
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- Profile immutability for privileged columns
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.protect_profile_privileged_columns()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP <> 'UPDATE' THEN
    RETURN NEW;
  END IF;

  IF public.is_service_role_context() THEN
    RETURN NEW;
  END IF;

  IF get_user_role(auth.uid()) = 'super_admin'::app_role THEN
    RETURN NEW;
  END IF;

  IF NEW.role IS DISTINCT FROM OLD.role THEN
    RAISE EXCEPTION 'Cannot change role';
  END IF;
  IF NEW.is_approved IS DISTINCT FROM OLD.is_approved THEN
    RAISE EXCEPTION 'Cannot change approval status';
  END IF;
  IF NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
    RAISE EXCEPTION 'Cannot change parent';
  END IF;
  IF NEW.pricing_tier IS DISTINCT FROM OLD.pricing_tier THEN
    RAISE EXCEPTION 'Cannot change pricing tier';
  END IF;
  IF NEW.session_revoked_at IS DISTINCT FROM OLD.session_revoked_at THEN
    RAISE EXCEPTION 'Cannot change session revocation';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_profile_privileged_columns ON public.profiles;
CREATE TRIGGER trg_protect_profile_privileged_columns
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_profile_privileged_columns();
