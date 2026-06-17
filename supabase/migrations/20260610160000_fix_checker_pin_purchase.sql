-- Fix checker PIN purchase for admin-role merchants: allow crediting super-admin wallet
-- and perform the purchase atomically in one RPC (debit + claim + credit + sale).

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

  IF v_role IN ('agent'::app_role, 'admin'::app_role)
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

  IF v_role IN ('agent'::app_role, 'admin'::app_role)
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

CREATE OR REPLACE FUNCTION public.purchase_result_checker_pin(p_exam_type text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_buyer_id uuid := auth.uid();
  v_super_admin_id uuid;
  v_price numeric := 0;
  v_is_active boolean := false;
  v_pin record;
  v_balance numeric;
  v_new_balance numeric;
  v_admin_balance numeric;
  v_admin_new_balance numeric;
  v_debit_tx_id uuid;
  v_credit_tx_id uuid;
  v_sale_id uuid;
BEGIN
  IF v_buyer_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Authentication required');
  END IF;

  IF p_exam_type NOT IN ('WASSCE', 'BECE') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Invalid exam type');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM profiles
    WHERE id = v_buyer_id
      AND role IN ('agent', 'admin', 'super_admin')
  ) THEN
    RETURN jsonb_build_object('success', false, 'error', 'You are not allowed to purchase checker PINs');
  END IF;

  v_super_admin_id := public.get_platform_super_admin_id();
  IF v_super_admin_id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Result Checker service is currently unavailable');
  END IF;

  IF p_exam_type = 'WASSCE' THEN
    SELECT COALESCE(wassce_price, 0), COALESCE(is_wassce_active, false)
      INTO v_price, v_is_active
    FROM admin_result_checker_settings
    WHERE admin_id = v_super_admin_id;
  ELSE
    SELECT COALESCE(bece_price, 0), COALESCE(is_bece_active, false)
      INTO v_price, v_is_active
    FROM admin_result_checker_settings
    WHERE admin_id = v_super_admin_id;
  END IF;

  IF NOT v_is_active OR v_price <= 0 THEN
    RETURN jsonb_build_object('success', false, 'error', p_exam_type || ' checker is not available right now');
  END IF;

  SELECT *
    INTO v_pin
  FROM result_checker_pins
  WHERE admin_id = v_super_admin_id
    AND exam_type = p_exam_type
    AND status = 'available'
  ORDER BY created_at
  LIMIT 1
  FOR UPDATE SKIP LOCKED;

  IF v_pin.id IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'No PINs available for this exam type');
  END IF;

  SELECT balance INTO v_balance
  FROM wallets
  WHERE user_id = v_buyer_id
  FOR UPDATE;

  IF v_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  IF v_balance < v_price THEN
    RETURN jsonb_build_object(
      'success', false,
      'error', 'Insufficient wallet balance',
      'available', v_balance
    );
  END IF;

  v_new_balance := v_balance - v_price;
  UPDATE wallets
  SET balance = v_new_balance, updated_at = now()
  WHERE user_id = v_buyer_id;

  INSERT INTO transactions (
    user_id, amount, type, status, reference, description,
    balance_before, balance_after, source, initiated_by
  )
  VALUES (
    v_buyer_id, v_price, 'purchase', 'completed',
    'Result Checker: ' || p_exam_type,
    'Result Checker purchase: ' || p_exam_type,
    v_balance, v_new_balance, 'result_checker', v_buyer_id
  )
  RETURNING id INTO v_debit_tx_id;

  UPDATE result_checker_pins
  SET
    status = 'sold',
    sold_to = v_buyer_id,
    sold_at = now(),
    updated_at = now()
  WHERE id = v_pin.id
    AND status = 'available';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'PIN was claimed by another purchase, please try again';
  END IF;

  SELECT balance INTO v_admin_balance
  FROM wallets
  WHERE user_id = v_super_admin_id
  FOR UPDATE;

  IF v_admin_balance IS NULL THEN
    RAISE EXCEPTION 'Platform wallet not found';
  END IF;

  v_admin_new_balance := v_admin_balance + v_price;
  UPDATE wallets
  SET balance = v_admin_new_balance, updated_at = now()
  WHERE user_id = v_super_admin_id;

  INSERT INTO transactions (
    user_id, amount, type, status, reference, description,
    balance_before, balance_after, initiated_by
  )
  VALUES (
    v_super_admin_id, v_price, 'credit', 'completed',
    'Result Checker Sale: ' || p_exam_type,
    'Result Checker sale: ' || p_exam_type,
    v_admin_balance, v_admin_new_balance, v_buyer_id
  )
  RETURNING id INTO v_credit_tx_id;

  INSERT INTO result_checker_sales (
    pin_id, agent_id, admin_id, exam_type, amount,
    agent_wallet_transaction_id, admin_wallet_transaction_id
  )
  VALUES (
    v_pin.id, v_buyer_id, v_super_admin_id, p_exam_type, v_price,
    v_debit_tx_id, v_credit_tx_id
  )
  RETURNING id INTO v_sale_id;

  RETURN jsonb_build_object(
    'success', true,
    'pin_id', v_pin.id,
    'exam_type', v_pin.exam_type,
    'pin', v_pin.pin,
    'serial_number', v_pin.serial_number,
    'price', v_price,
    'sale_id', v_sale_id
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.purchase_result_checker_pin(text) TO authenticated;
