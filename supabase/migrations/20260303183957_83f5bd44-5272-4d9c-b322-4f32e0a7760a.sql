
CREATE OR REPLACE FUNCTION public.super_admin_adjust_commission(
  _target_user_id UUID,
  _amount NUMERIC,
  _action TEXT,
  _reason_code TEXT DEFAULT 'manual_adjustment',
  _note TEXT DEFAULT ''
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _caller_id UUID;
  _current_balance NUMERIC;
  _new_balance NUMERIC;
BEGIN
  _caller_id := auth.uid();
  IF _caller_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Not authenticated');
  END IF;

  IF NOT EXISTS (SELECT 1 FROM profiles WHERE id = _caller_id AND role = 'super_admin') THEN
    RETURN json_build_object('success', false, 'error', 'Insufficient privileges');
  END IF;

  IF _action NOT IN ('credit', 'debit') THEN
    RETURN json_build_object('success', false, 'error', 'Invalid action');
  END IF;

  IF _amount <= 0 THEN
    RETURN json_build_object('success', false, 'error', 'Amount must be positive');
  END IF;

  SELECT commission_balance INTO _current_balance
  FROM wallets WHERE user_id = _target_user_id FOR UPDATE;

  IF _current_balance IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Wallet not found');
  END IF;

  IF _action = 'debit' AND _current_balance < _amount THEN
    RETURN json_build_object('success', false, 'error', 'Insufficient commission balance');
  END IF;

  IF _action = 'credit' THEN
    _new_balance := _current_balance + _amount;
  ELSE
    _new_balance := _current_balance - _amount;
  END IF;

  UPDATE wallets SET commission_balance = _new_balance, updated_at = now()
  WHERE user_id = _target_user_id;

  INSERT INTO transactions (user_id, type, amount, reference, description, source, balance_before, balance_after, initiated_by)
  VALUES (
    _target_user_id,
    (CASE WHEN _action = 'credit' THEN 'credit' ELSE 'debit' END)::transaction_type,
    _amount,
    'COMM_ADJ_' || _reason_code || '_' || extract(epoch from now())::bigint,
    'Commission ' || _action || ': ' || _reason_code || CASE WHEN _note != '' THEN ' - ' || _note ELSE '' END,
    'commission_adjustment',
    _current_balance,
    _new_balance,
    _caller_id
  );

  INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_data, new_data)
  VALUES (
    _caller_id,
    'commission_' || _action,
    'wallet',
    _target_user_id,
    jsonb_build_object('commission_balance', _current_balance),
    jsonb_build_object('commission_balance', _new_balance, 'amount', _amount, 'reason', _reason_code, 'note', _note)
  );

  RETURN json_build_object('success', true, 'balance_before', _current_balance, 'balance_after', _new_balance);
END;
$$;
