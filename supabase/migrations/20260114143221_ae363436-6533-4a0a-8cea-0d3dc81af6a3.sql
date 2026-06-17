CREATE OR REPLACE FUNCTION public.super_admin_adjust_wallet(
  _target_user_id uuid,
  _amount numeric,
  _action text,
  _reason_code text DEFAULT NULL,
  _note text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor_role app_role;
  _wallet_balance numeric;
  _new_balance numeric;
  _tx_id uuid;
  _ok boolean;
  _tx_type transaction_type;
BEGIN
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  IF _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  PERFORM public.require_recent_2fa(auth.uid(), 300);

  IF _action = 'debit' THEN
    _ok := public.check_action_rate_limit(auth.uid(), 'wallet_debit', 3, 3600);
    IF _ok IS NOT TRUE THEN
      RAISE EXCEPTION 'Rate limit exceeded';
    END IF;
  END IF;

  SELECT balance INTO _wallet_balance FROM public.wallets WHERE user_id = _target_user_id FOR UPDATE;
  IF _wallet_balance IS NULL THEN
    RAISE EXCEPTION 'Wallet not found';
  END IF;

  IF _amount <= 0 THEN
    RAISE EXCEPTION 'Invalid amount';
  END IF;

  _new_balance := CASE WHEN _action = 'fund' THEN _wallet_balance + _amount ELSE _wallet_balance - _amount END;
  IF _new_balance < 0 THEN
    RAISE EXCEPTION 'Insufficient balance';
  END IF;

  UPDATE public.wallets SET balance = _new_balance WHERE user_id = _target_user_id;

  -- Cast to the enum type properly
  _tx_type := CASE WHEN _action = 'fund' THEN 'credit'::transaction_type ELSE 'debit'::transaction_type END;

  INSERT INTO public.transactions (user_id, amount, type, status, reference)
  VALUES (
    _target_user_id,
    _amount,
    _tx_type,
    'completed',
    concat(upper(_action), '_BY_SUPER_ADMIN_', auth.uid())
  )
  RETURNING id INTO _tx_id;

  PERFORM public.log_audit_event(
    auth.uid(),
    'wallet_' || _action,
    'wallets',
    _target_user_id,
    jsonb_build_object('previous_balance', _wallet_balance),
    jsonb_build_object(
      'new_balance', _new_balance,
      'amount', _amount,
      'reason_code', _reason_code,
      'note', _note,
      'transaction_id', _tx_id
    )
  );

  RETURN jsonb_build_object('balance', _new_balance, 'transaction_id', _tx_id);
END;
$$;