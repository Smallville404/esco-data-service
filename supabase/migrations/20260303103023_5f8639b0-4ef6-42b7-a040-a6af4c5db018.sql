
-- RPC to adjust a user's commission balance (credit or debit) - super admin only
CREATE OR REPLACE FUNCTION public.super_admin_adjust_commission(
  _target_user_id UUID,
  _amount NUMERIC,
  _action TEXT, -- 'credit' or 'debit'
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
  _caller_role TEXT;
  _current_commission NUMERIC;
  _new_commission NUMERIC;
  _ref TEXT;
BEGIN
  _caller_id := auth.uid();
  
  -- Check caller is super_admin
  SELECT role INTO _caller_role FROM user_roles WHERE user_id = _caller_id;
  IF _caller_role IS DISTINCT FROM 'super_admin' THEN
    RETURN json_build_object('success', false, 'error', 'Only super admins can adjust commission balances');
  END IF;

  IF _amount <= 0 THEN
    RETURN json_build_object('success', false, 'error', 'Amount must be positive');
  END IF;

  -- Lock the wallet row
  SELECT commission_balance INTO _current_commission
  FROM wallets WHERE user_id = _target_user_id FOR UPDATE;

  IF _current_commission IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Wallet not found for user');
  END IF;

  _ref := 'SA_COMM_ADJ_' || gen_random_uuid()::TEXT;

  IF _action = 'credit' THEN
    _new_commission := _current_commission + _amount;
    UPDATE wallets SET commission_balance = _new_commission WHERE user_id = _target_user_id;
    
    INSERT INTO transactions (user_id, type, amount, reference, description, source, balance_before, balance_after, initiated_by)
    VALUES (_target_user_id, 'credit', _amount, _ref, 
            'Commission adjustment: ' || COALESCE(_reason_code, '') || ' - ' || COALESCE(_note, ''),
            'commission_adjustment', _current_commission, _new_commission, _caller_id);
  ELSIF _action = 'debit' THEN
    IF _current_commission < _amount THEN
      RETURN json_build_object('success', false, 'error', 'Insufficient commission balance');
    END IF;
    _new_commission := _current_commission - _amount;
    UPDATE wallets SET commission_balance = _new_commission WHERE user_id = _target_user_id;
    
    INSERT INTO transactions (user_id, type, amount, reference, description, source, balance_before, balance_after, initiated_by)
    VALUES (_target_user_id, 'debit', _amount, _ref,
            'Commission adjustment: ' || COALESCE(_reason_code, '') || ' - ' || COALESCE(_note, ''),
            'commission_adjustment', _current_commission, _new_commission, _caller_id);
  ELSE
    RETURN json_build_object('success', false, 'error', 'Invalid action. Use credit or debit');
  END IF;

  -- Audit log
  INSERT INTO audit_logs (user_id, action, entity_type, entity_id, new_data)
  VALUES (_caller_id, 'adjust_commission', 'wallet', _target_user_id::TEXT,
          json_build_object('action', _action, 'amount', _amount, 'reason', _reason_code, 'note', _note,
                            'balance_before', _current_commission, 'balance_after', _new_commission)::JSONB);

  RETURN json_build_object('success', true, 'balance_before', _current_commission, 'balance_after', _new_commission);
END;
$$;
