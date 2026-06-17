-- Phase 1: Critical payment & wallet security hardening
-- Blocks self-credit, fixes admin top-up auth, hardens commission crediting, tightens RLS.

-- ---------------------------------------------------------------------------
-- Authorization helpers
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.assert_wallet_credit_authorized(p_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_role app_role;
BEGIN
  IF public.is_service_role_context() THEN
    RETURN;
  END IF;

  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  v_role := get_user_role(auth.uid());
  IF v_role = 'super_admin'::app_role THEN
    RETURN;
  END IF;

  RAISE EXCEPTION 'Not authorized to credit this wallet';
END;
$$;

CREATE OR REPLACE FUNCTION public.assert_wallet_debit_authorized(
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

  RAISE EXCEPTION 'Not authorized to debit this wallet';
END;
$$;

REVOKE ALL ON FUNCTION public.assert_wallet_credit_authorized(uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.assert_wallet_debit_authorized(uuid, text) FROM PUBLIC;

-- ---------------------------------------------------------------------------
-- credit_wallet: no self-credit; validate amount against pending top-up row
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
  v_pending_amount numeric;
  v_credit_amount numeric;
BEGIN
  PERFORM public.assert_wallet_credit_authorized(p_user_id);

  v_credit_amount := p_amount;

  IF p_idempotency_key IS NOT NULL THEN
    SELECT t.amount INTO v_pending_amount
    FROM transactions t
    WHERE t.user_id = p_user_id
      AND t.type = 'credit'
      AND t.status = 'pending'
      AND (
        t.idempotency_key = p_idempotency_key
        OR t.reference = p_idempotency_key
        OR t.reference = p_reference
      )
    ORDER BY t.created_at DESC
    LIMIT 1;

    IF v_pending_amount IS NOT NULL THEN
      IF ABS(p_amount - v_pending_amount) > 0.05 THEN
        RETURN jsonb_build_object(
          'success', false,
          'error', 'Payment amount mismatch',
          'expected', v_pending_amount,
          'received', p_amount
        );
      END IF;
      v_credit_amount := v_pending_amount;
    END IF;
  END IF;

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
  SET balance = balance + v_credit_amount,
      updated_at = now()
  WHERE user_id = p_user_id
  RETURNING balance INTO v_new_balance;

  INSERT INTO transactions (
    user_id, type, amount, reference, status, description, idempotency_key, initiated_by
  )
  VALUES (
    p_user_id, 'credit', v_credit_amount, p_reference, 'completed',
    COALESCE(p_description, 'Wallet credit'), p_idempotency_key,
    COALESCE(p_initiated_by, auth.uid())
  )
  ON CONFLICT (idempotency_key) WHERE idempotency_key IS NOT NULL
  DO NOTHING
  RETURNING id INTO v_transaction_id;

  IF v_transaction_id IS NULL AND p_idempotency_key IS NOT NULL THEN
    SELECT id INTO v_transaction_id
    FROM transactions
    WHERE idempotency_key = p_idempotency_key;

    UPDATE wallets
    SET balance = balance - v_credit_amount,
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

  UPDATE transactions
  SET status = 'completed',
      balance_after = v_new_balance,
      updated_at = now()
  WHERE user_id = p_user_id
    AND status = 'pending'
    AND type = 'credit'
    AND (
      (p_idempotency_key IS NOT NULL AND idempotency_key = p_idempotency_key)
      OR reference = p_reference
    );

  RETURN jsonb_build_object(
    'success', true,
    'transaction_id', v_transaction_id,
    'new_balance', v_new_balance,
    'amount_credited', v_credit_amount
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.credit_wallet(uuid, numeric, text, text, text, uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet(uuid, numeric, text, text, text, uuid) TO service_role;

-- Super-admin refund path (replaces direct client credit_wallet calls)
CREATE OR REPLACE FUNCTION public.super_admin_credit_wallet_refund(
  p_user_id uuid,
  p_amount numeric,
  p_reference text,
  p_idempotency_key text DEFAULT NULL,
  p_description text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF get_user_role(auth.uid()) IS DISTINCT FROM 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Super admin role required';
  END IF;

  RETURN credit_wallet(
    p_user_id,
    p_amount,
    p_reference,
    p_idempotency_key,
    p_description,
    auth.uid()
  );
END;
$$;

REVOKE ALL ON FUNCTION public.super_admin_credit_wallet_refund(uuid, numeric, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_credit_wallet_refund(uuid, numeric, text, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- debit_wallet: self-debit allowed for purchases; no commission agent bypass on credit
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
  PERFORM public.assert_wallet_debit_authorized(p_user_id, p_reference);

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
    COALESCE(p_initiated_by, auth.uid())
  )
  RETURNING id INTO tx_id;

  RETURN jsonb_build_object(
    'success', true,
    'new_balance', new_balance,
    'transaction_id', tx_id
  );
END;
$$;

-- ---------------------------------------------------------------------------
-- credit_wallet_commission: atomic; service_role + super_admin reconciliation only
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public._credit_wallet_commission_atomic(
  p_user_id uuid,
  p_amount numeric,
  p_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_transaction_id uuid;
  v_order_id text;
BEGIN
  IF p_amount IS NULL OR p_amount <= 0 THEN
    RETURN jsonb_build_object('success', true, 'already_processed', true);
  END IF;

  IF p_reference IS NULL OR btrim(p_reference) = '' THEN
    RAISE EXCEPTION 'Commission reference is required';
  END IF;

  v_order_id := regexp_replace(p_reference, '^SF_(ADMIN_)?COMM_(AFA_)?', '');

  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = p_user_id
      AND type = 'credit'
      AND source = 'storefront'
      AND (
        reference = p_reference
        OR (v_order_id <> '' AND reference ILIKE '%' || v_order_id || '%')
      )
  ) THEN
    RETURN jsonb_build_object('success', true, 'already_processed', true);
  END IF;

  PERFORM 1 FROM wallets WHERE user_id = p_user_id FOR UPDATE;

  INSERT INTO transactions (
    user_id, amount, type, status, reference, description, source
  )
  VALUES (
    p_user_id, p_amount, 'credit', 'completed', p_reference,
    'Commission earned', 'storefront'
  )
  ON CONFLICT DO NOTHING
  RETURNING id INTO v_transaction_id;

  IF v_transaction_id IS NULL THEN
    RETURN jsonb_build_object('success', true, 'already_processed', true);
  END IF;

  UPDATE wallets
  SET commission_balance = COALESCE(commission_balance, 0) + p_amount,
      updated_at = now()
  WHERE user_id = p_user_id;

  IF NOT FOUND THEN
    INSERT INTO wallets (user_id, balance, commission_balance)
    VALUES (p_user_id, 0, p_amount);
  END IF;

  RETURN jsonb_build_object('success', true, 'transaction_id', v_transaction_id);
END;
$function$;

REVOKE ALL ON FUNCTION public._credit_wallet_commission_atomic(uuid, numeric, text) FROM PUBLIC, anon, authenticated, service_role;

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
  v_role app_role;
BEGIN
  IF NOT public.is_service_role_context() THEN
    IF auth.uid() IS NULL THEN
      RAISE EXCEPTION 'Authentication required';
    END IF;
    v_role := get_user_role(auth.uid());
    IF v_role IS DISTINCT FROM 'super_admin'::app_role THEN
      RAISE EXCEPTION 'Not authorized to credit commission';
    END IF;
  END IF;

  RETURN public._credit_wallet_commission_atomic(p_user_id, p_amount, p_reference);
END;
$function$;

REVOKE ALL ON FUNCTION public.credit_wallet_commission(uuid, numeric, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.credit_wallet_commission(uuid, numeric, text) TO service_role;

-- Super-admin commission reconciliation (CommissionReconciliation page)
CREATE OR REPLACE FUNCTION public.super_admin_credit_wallet_commission(
  p_user_id uuid,
  p_amount numeric,
  p_reference text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF get_user_role(auth.uid()) IS DISTINCT FROM 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Super admin role required';
  END IF;
  RETURN credit_wallet_commission(p_user_id, p_amount, p_reference);
END;
$$;

REVOKE ALL ON FUNCTION public.super_admin_credit_wallet_commission(uuid, numeric, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_credit_wallet_commission(uuid, numeric, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Top-up completion: bind to auth.uid(), not client-supplied admin id
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.super_admin_complete_instant_topup(uuid, uuid);
DROP FUNCTION IF EXISTS public.super_admin_complete_manual_topup(uuid, uuid);
DROP FUNCTION IF EXISTS public.super_admin_complete_instant_topup(uuid);
DROP FUNCTION IF EXISTS public.super_admin_complete_manual_topup(uuid);

CREATE OR REPLACE FUNCTION public.super_admin_complete_instant_topup(p_transaction_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  tx_record record;
  current_balance numeric;
  new_balance numeric;
  v_admin_id uuid;
BEGIN
  v_admin_id := auth.uid();
  IF get_user_role(v_admin_id) IS DISTINCT FROM 'super_admin'::app_role THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Only super admins can complete topups');
  END IF;

  SELECT * INTO tx_record FROM transactions
  WHERE id = p_transaction_id
  FOR UPDATE;

  IF tx_record IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transaction not found');
  END IF;

  IF tx_record.status = 'completed' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Transaction already completed');
  END IF;

  IF tx_record.type != 'credit' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only credit transactions can be completed');
  END IF;

  SELECT balance INTO current_balance FROM wallets WHERE user_id = tx_record.user_id FOR UPDATE;

  IF current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User wallet not found');
  END IF;

  new_balance := current_balance + tx_record.amount;

  UPDATE wallets
  SET balance = new_balance, updated_at = now()
  WHERE user_id = tx_record.user_id;

  UPDATE transactions
  SET status = 'completed',
      balance_before = current_balance,
      balance_after = new_balance,
      initiated_by = v_admin_id,
      updated_at = now()
  WHERE id = p_transaction_id;

  RETURN jsonb_build_object(
    'success', true,
    'amount_credited', tx_record.amount,
    'new_balance', new_balance,
    'user_id', tx_record.user_id
  );
END;
$function$;

CREATE OR REPLACE FUNCTION public.super_admin_complete_manual_topup(p_topup_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $function$
DECLARE
  topup_record record;
  current_balance numeric;
  new_balance numeric;
  v_admin_id uuid;
  v_credit_result jsonb;
BEGIN
  v_admin_id := auth.uid();
  IF get_user_role(v_admin_id) IS DISTINCT FROM 'super_admin'::app_role THEN
    RETURN jsonb_build_object('success', false, 'error', 'Unauthorized: Only super admins can complete topups');
  END IF;

  SELECT * INTO topup_record FROM pending_manual_topups
  WHERE id = p_topup_id
  FOR UPDATE;

  IF topup_record IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Manual topup request not found');
  END IF;

  IF topup_record.status = 'credited' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Topup already credited');
  END IF;

  IF topup_record.status NOT IN ('pending', 'matched', 'expired') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Cannot complete topup with status: ' || topup_record.status);
  END IF;

  SELECT balance INTO current_balance FROM wallets WHERE user_id = topup_record.user_id FOR UPDATE;

  IF current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'User wallet not found');
  END IF;

  v_credit_result := credit_wallet(
    topup_record.user_id,
    topup_record.amount,
    'manual_topup_' || topup_record.reference_code,
    'manual_topup_' || topup_record.id::text,
    'Manual top-up approved by super admin',
    v_admin_id
  );

  IF NOT COALESCE((v_credit_result->>'success')::boolean, false) THEN
    RETURN v_credit_result;
  END IF;

  UPDATE pending_manual_topups
  SET status = 'credited',
      credited_at = now(),
      updated_at = now()
  WHERE id = p_topup_id;

  INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_data)
  VALUES (
    v_admin_id,
    'complete_manual_topup',
    'pending_manual_topup',
    p_topup_id,
    jsonb_build_object(
      'topup_id', p_topup_id,
      'user_id', topup_record.user_id,
      'amount', topup_record.amount,
      'reference_code', topup_record.reference_code,
      'credit_result', v_credit_result
    )
  );

  RETURN jsonb_build_object(
    'success', true,
    'amount_credited', topup_record.amount,
    'new_balance', v_credit_result->>'new_balance',
    'user_id', topup_record.user_id
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.super_admin_complete_instant_topup(uuid) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.super_admin_complete_manual_topup(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.super_admin_complete_instant_topup(uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.super_admin_complete_manual_topup(uuid) TO authenticated;

-- ---------------------------------------------------------------------------
-- verify_transaction_id: caller must own the top-up
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.verify_transaction_id(
  p_user_id UUID,
  p_topup_id UUID,
  p_transaction_id TEXT
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_pending_topup RECORD;
  v_unmatched_payment RECORD;
BEGIN
  IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'Not authorized');
  END IF;

  SELECT * INTO v_pending_topup
  FROM pending_manual_topups
  WHERE id = p_topup_id
    AND user_id = p_user_id
    AND status = 'pending'
    AND expires_at > now();

  IF NOT FOUND THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'No valid pending topup found for this user'
    );
  END IF;

  IF EXISTS (
    SELECT 1 FROM pending_manual_topups
    WHERE momo_transaction_id = p_transaction_id
      AND status = 'credited'
  ) THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'This transaction ID has already been used'
    );
  END IF;

  SELECT * INTO v_unmatched_payment
  FROM unmatched_momo_payments
  WHERE transaction_id = p_transaction_id
    AND status = 'pending';

  IF FOUND THEN
    IF ABS(v_unmatched_payment.amount - v_pending_topup.amount) > 1 THEN
      RETURN jsonb_build_object(
        'success', false,
        'error', 'Amount mismatch: payment was for GHS ' || v_unmatched_payment.amount || ' but topup is for GHS ' || v_pending_topup.amount
      );
    END IF;

    PERFORM process_manual_topup(
      v_pending_topup.reference_code,
      p_transaction_id,
      COALESCE(v_unmatched_payment.sender_name, 'MTN MoMo')
    );

    UPDATE unmatched_momo_payments
    SET status = 'matched',
        matched_topup_id = p_topup_id,
        matched_at = now()
    WHERE id = v_unmatched_payment.id;

    RETURN jsonb_build_object(
      'success', true,
      'message', 'Payment matched and wallet credited!',
      'amount', v_unmatched_payment.amount,
      'immediate', true
    );
  ELSE
    UPDATE pending_manual_topups
    SET momo_transaction_id = p_transaction_id,
        updated_at = now()
    WHERE id = p_topup_id;

    RETURN jsonb_build_object(
      'success', true,
      'message', 'Transaction ID submitted. Awaiting payment confirmation.',
      'immediate', false
    );
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- debit_commission_balance: caller must own wallet or be service role
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.debit_commission_balance(
  p_user_id uuid,
  p_amount numeric,
  p_reference text DEFAULT NULL::text,
  p_description text DEFAULT NULL::text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  current_commission_balance numeric;
  new_commission_balance numeric;
  final_description text;
BEGIN
  IF NOT public.is_service_role_context() THEN
    IF auth.uid() IS NULL OR auth.uid() IS DISTINCT FROM p_user_id THEN
      RAISE EXCEPTION 'Not authorized';
    END IF;
  END IF;

  SELECT COALESCE(commission_balance, 0) INTO current_commission_balance
  FROM wallets
  WHERE user_id = p_user_id
  FOR UPDATE;

  IF current_commission_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  IF current_commission_balance < p_amount THEN
    RETURN jsonb_build_object('success', false, 'error', 'Insufficient commission balance', 'available', current_commission_balance);
  END IF;

  new_commission_balance := current_commission_balance - p_amount;
  final_description := COALESCE(p_description, 'Commission payout - ' || COALESCE(p_reference, 'Withdrawal'));

  UPDATE wallets SET commission_balance = new_commission_balance, updated_at = now() WHERE user_id = p_user_id;

  INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
  VALUES (p_user_id, p_amount, 'debit', 'pending', p_reference, final_description, current_commission_balance, new_commission_balance);

  RETURN jsonb_build_object('success', true, 'new_balance', new_commission_balance);
END;
$function$;

REVOKE ALL ON FUNCTION public.debit_commission_balance(uuid, numeric, text, text) FROM PUBLIC, anon;

-- ---------------------------------------------------------------------------
-- Order lookup scoped by store username
-- ---------------------------------------------------------------------------

DROP FUNCTION IF EXISTS public.get_storefront_order_by_phone(text, uuid);

CREATE OR REPLACE FUNCTION public.get_storefront_order_by_phone(
  p_phone text,
  p_order_id uuid DEFAULT NULL::uuid,
  p_store_username text DEFAULT NULL::text
)
RETURNS TABLE(
  id uuid,
  agent_id uuid,
  customer_phone text,
  order_type text,
  plan_id uuid,
  amount numeric,
  status text,
  payment_reference text,
  created_at timestamp with time zone,
  agent_name text,
  network_name text,
  plan_size numeric
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_rate_key TEXT;
  v_current_count INT;
  v_window_ends TIMESTAMPTZ;
  v_agent_id uuid;
BEGIN
  v_rate_key := 'order_lookup_' || regexp_replace(p_phone, '[^0-9]', '', 'g');

  BEGIN
    SELECT count, window_ends_at INTO v_current_count, v_window_ends
    FROM action_rate_limits
    WHERE action = v_rate_key
    LIMIT 1;

    IF v_window_ends IS NOT NULL AND v_window_ends > now() THEN
      IF v_current_count >= 10 THEN
        RAISE EXCEPTION 'Rate limit exceeded. Please try again later.';
      END IF;
      UPDATE action_rate_limits SET count = count + 1 WHERE action = v_rate_key;
    ELSE
      DELETE FROM action_rate_limits WHERE action = v_rate_key;
      INSERT INTO action_rate_limits (action, user_id, count, window_ends_at)
      VALUES (v_rate_key, '00000000-0000-0000-0000-000000000000'::uuid, 1, now() + interval '1 minute');
    END IF;
  EXCEPTION
    WHEN read_only_sql_transaction THEN NULL;
    WHEN OTHERS THEN RAISE NOTICE 'Rate limiting error: %', SQLERRM;
  END;

  IF p_store_username IS NOT NULL AND btrim(p_store_username) <> '' THEN
    SELECT pr.id INTO v_agent_id
    FROM profiles pr
    WHERE lower(pr.store_username) = lower(btrim(p_store_username))
    LIMIT 1;

    IF v_agent_id IS NULL THEN
      RETURN;
    END IF;
  END IF;

  RETURN QUERY
  SELECT
    so.id,
    so.agent_id,
    so.customer_phone,
    so.order_type,
    NULLIF(so.product_details->0->'details'->>'planId', '')::uuid AS plan_id,
    so.amount,
    CASE
      WHEN so.status IN ('completed', 'success', 'delivered') THEN 'completed'
      WHEN so.status IN ('failed') THEN 'failed'
      WHEN so.status IN ('cancelled', 'canceled') THEN 'cancelled'
      WHEN so.status IN ('processing', 'paid', 'in_progress', 'initiated') THEN 'processing'
      ELSE 'pending'
    END AS status,
    so.payment_reference,
    so.created_at,
    p.store_name AS agent_name,
    COALESCE(
      so.product_details->0->'details'->>'networkName',
      so.product_details->0->>'network',
      CASE WHEN so.order_type IN ('afa', 'afa_registration') THEN 'MTN' ELSE 'MTN' END
    ) AS network_name,
    COALESCE(
      public.try_parse_numeric(so.product_details->0->'details'->>'sizeGb'),
      public.try_parse_numeric(so.product_details->0->'details'->>'bundle_value'),
      public.try_parse_numeric(so.product_details->0->'details'->>'size_gb')
    ) AS plan_size
  FROM storefront_orders so
  LEFT JOIN profiles p ON so.agent_id = p.id
  WHERE (
    so.customer_phone = p_phone
    OR so.customer_phone = regexp_replace(p_phone, '^0', '233')
    OR so.customer_phone = regexp_replace(p_phone, '^233', '0')
    OR regexp_replace(so.customer_phone, '[^0-9]', '', 'g') = regexp_replace(p_phone, '[^0-9]', '', 'g')
  )
  AND so.payment_status IN ('paid', 'completed')
  AND (p_order_id IS NULL OR so.id = p_order_id)
  AND (v_agent_id IS NULL OR so.agent_id = v_agent_id)
  ORDER BY so.created_at DESC
  LIMIT 20;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_storefront_order_by_phone(text, uuid, text) TO anon, authenticated;

-- ---------------------------------------------------------------------------
-- secure_afa_registration_purchase: server-side price + atomic debit/order/commission
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.secure_afa_registration_purchase(
  p_customer_name text,
  p_customer_phone text,
  p_region text,
  p_occupation text,
  p_card_type text,
  p_card_id text,
  p_farm_produce text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_agent_id uuid;
  v_parent_id uuid;
  v_amount numeric;
  v_admin_cost numeric;
  v_commission numeric;
  v_debit_result jsonb;
  v_order_id uuid;
  v_occupation text;
  v_comm_ref text;
BEGIN
  v_agent_id := auth.uid();
  IF v_agent_id IS NULL THEN
    RAISE EXCEPTION 'Authentication required';
  END IF;

  SELECT parent_id INTO v_parent_id FROM profiles WHERE id = v_agent_id;

  SELECT COALESCE(aap.price, atp.price, ap.base_price, 0) INTO v_amount
  FROM profiles pr
  LEFT JOIN agent_afa_pricing aap ON aap.agent_id = pr.id AND aap.is_active = true
  LEFT JOIN afa_tier_pricing atp ON atp.pricing_tier = pr.pricing_tier AND atp.is_active = true
  LEFT JOIN afa_pricing ap ON true
  WHERE pr.id = v_agent_id
  LIMIT 1;

  IF v_amount IS NULL OR v_amount <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', 'AFA pricing not configured');
  END IF;

  v_commission := 0;
  IF v_parent_id IS NOT NULL THEN
    SELECT COALESCE(aap.price, atp.price, v_amount) INTO v_admin_cost
    FROM profiles pr
    LEFT JOIN agent_afa_pricing aap ON aap.agent_id = pr.id AND aap.is_active = true
    LEFT JOIN afa_tier_pricing atp ON atp.pricing_tier = pr.pricing_tier AND atp.is_active = true
    WHERE pr.id = v_parent_id
    LIMIT 1;

    v_commission := GREATEST(0, v_amount - COALESCE(v_admin_cost, v_amount));
  END IF;

  v_debit_result := debit_wallet(
    v_agent_id,
    v_amount,
    p_customer_phone,
    NULL,
    'AFA-' || p_card_id,
    v_commission,
    'AFA Registration - ' || p_customer_name,
    'web',
    v_agent_id
  );

  IF NOT COALESCE((v_debit_result->>'success')::boolean, false) THEN
    RETURN v_debit_result;
  END IF;

  v_occupation := CASE
    WHEN p_farm_produce IS NOT NULL AND btrim(p_farm_produce) <> '' THEN p_occupation || ' - ' || p_farm_produce
    ELSE p_occupation
  END;

  INSERT INTO afa_orders (
    agent_id, customer_name, customer_phone, region, occupation,
    card_type, card_id, amount, commission_earned, admin_id, status
  )
  VALUES (
    v_agent_id, p_customer_name, p_customer_phone, p_region, v_occupation,
    p_card_type, p_card_id, v_amount, v_commission, v_parent_id, 'pending'
  )
  RETURNING id INTO v_order_id;

  IF v_commission > 0 AND v_parent_id IS NOT NULL THEN
    v_comm_ref := 'AFA_' || v_order_id::text;
    PERFORM public._credit_wallet_commission_atomic(v_parent_id, v_commission, v_comm_ref);
  END IF;

  RETURN jsonb_build_object(
    'success', true,
    'order_id', v_order_id,
    'amount', v_amount,
    'commission', v_commission,
    'new_balance', v_debit_result->>'new_balance'
  );
END;
$$;

REVOKE ALL ON FUNCTION public.secure_afa_registration_purchase(text, text, text, text, text, text, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.secure_afa_registration_purchase(text, text, text, text, text, text, text) TO authenticated;

-- ---------------------------------------------------------------------------
-- Protect storefront order payment fields from client tampering
-- ---------------------------------------------------------------------------

CREATE OR REPLACE FUNCTION public.protect_storefront_order_payment_fields()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.is_service_role_context() THEN
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE' THEN
    IF NEW.payment_status IS DISTINCT FROM OLD.payment_status
       OR NEW.status IS DISTINCT FROM OLD.status
       OR NEW.amount IS DISTINCT FROM OLD.amount
       OR NEW.payment_reference IS DISTINCT FROM OLD.payment_reference
       OR NEW.moolre_transaction_id IS DISTINCT FROM OLD.moolre_transaction_id
    THEN
      RAISE EXCEPTION 'Cannot modify payment fields on storefront orders';
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_protect_storefront_order_payment_fields ON public.storefront_orders;
CREATE TRIGGER trg_protect_storefront_order_payment_fields
  BEFORE UPDATE ON public.storefront_orders
  FOR EACH ROW
  EXECUTE FUNCTION public.protect_storefront_order_payment_fields();

-- ---------------------------------------------------------------------------
-- RLS policy tightening
-- ---------------------------------------------------------------------------

DROP POLICY IF EXISTS "Public can create payment intents with valid data" ON public.storefront_payment_intents;
DROP POLICY IF EXISTS "Admins can insert transactions for their agents" ON public.transactions;

-- ---------------------------------------------------------------------------
-- Reduce enumeration surfaces
-- ---------------------------------------------------------------------------

REVOKE ALL ON FUNCTION public.get_platform_super_admin_id() FROM anon;

-- ---------------------------------------------------------------------------
-- Triggers: use internal atomic commission crediting
-- ---------------------------------------------------------------------------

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
  IF NEW.type <> 'purchase' THEN
    RETURN NEW;
  END IF;

  IF NEW.source = 'storefront' THEN
    RETURN NEW;
  END IF;

  IF NEW.reference IS NOT NULL AND (
    NEW.reference LIKE 'SF_%'
    OR NEW.reference LIKE 'STORE_%'
    OR NEW.reference LIKE 'AFA_%'
    OR NEW.reference LIKE 'COMM_%'
  ) THEN
    RETURN NEW;
  END IF;

  IF COALESCE(NEW.commission_earned_by_parent, 0) <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT parent_id INTO parent_admin_id FROM profiles WHERE id = NEW.user_id;
  IF parent_admin_id IS NULL THEN
    RETURN NEW;
  END IF;

  commission_amount := NEW.commission_earned_by_parent;
  reference_text := 'COMM_' || NEW.id::text;
  commission_ref := reference_text;

  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = parent_admin_id
      AND type = 'credit'
      AND source = 'storefront'
      AND reference = reference_text
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM public._credit_wallet_commission_atomic(parent_admin_id, commission_amount, reference_text);

  SELECT full_name, phone_number INTO admin_profile
  FROM profiles
  WHERE id = parent_admin_id;

  SELECT COALESCE(p.full_name, p.email, 'Agent') INTO agent_name
  FROM profiles p WHERE p.id = NEW.user_id;

  IF admin_profile.phone_number IS NOT NULL THEN
    commission_message := 'Commission from ' || agent_name;
    INSERT INTO notifications (user_id, type, title, message, data)
    VALUES (
      parent_admin_id,
      'commission_sms',
      'Commission Earned',
      'You earned GHS ' || trim(to_char(commission_amount, 'FM999999990.00')) || ' commission.',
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
