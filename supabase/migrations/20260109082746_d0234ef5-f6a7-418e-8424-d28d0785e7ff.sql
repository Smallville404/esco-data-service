-- Security + audit hardening

CREATE EXTENSION IF NOT EXISTS pgcrypto;


-- API keys: store hash + prefix, remove plaintext
ALTER TABLE public.admin_api_keys
  ADD COLUMN IF NOT EXISTS api_key_hash text,
  ADD COLUMN IF NOT EXISTS api_key_prefix text;


DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'admin_api_keys' AND column_name = 'api_key'
  ) THEN
    UPDATE public.admin_api_keys
    SET
      api_key_hash = encode(extensions.digest(api_key, 'sha256'), 'hex'),
      api_key_prefix = left(api_key, 8)
    WHERE api_key IS NOT NULL
      AND (api_key_hash IS NULL OR api_key_prefix IS NULL);
  END IF;
END $$;


ALTER TABLE public.admin_api_keys
  ALTER COLUMN api_key_hash SET NOT NULL,
  ALTER COLUMN api_key_prefix SET NOT NULL;


CREATE UNIQUE INDEX IF NOT EXISTS idx_admin_api_keys_hash ON public.admin_api_keys (api_key_hash);


ALTER TABLE public.admin_api_keys
  DROP COLUMN IF EXISTS api_key;


-- 2FA verification timestamps
ALTER TABLE public.user_2fa_settings
  ADD COLUMN IF NOT EXISTS last_verified_at timestamp with time zone;


-- Only allow users to update 2FA settings without changing last_verified_at
DROP POLICY IF EXISTS "Users can update own 2fa settings" ON public.user_2fa_settings;
CREATE POLICY "Users can update own 2fa settings"
ON public.user_2fa_settings
FOR UPDATE
USING (user_id = auth.uid())
WITH CHECK (
  user_id = auth.uid()
  AND (
    last_verified_at IS NULL
    OR last_verified_at = (
      SELECT s.last_verified_at
      FROM public.user_2fa_settings s
      WHERE s.user_id = auth.uid()
    )
  )
);


-- Session revocation
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS session_revoked_at timestamp with time zone;


-- Action rate limits
CREATE TABLE IF NOT EXISTS public.action_rate_limits (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action text NOT NULL,
  window_ends_at timestamp with time zone NOT NULL,
  count integer NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, action)
);


ALTER TABLE public.action_rate_limits ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "Users can manage own rate limits" ON public.action_rate_limits;
CREATE POLICY "Users can manage own rate limits"
ON public.action_rate_limits
FOR ALL
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());


-- Check/record rate limits
CREATE OR REPLACE FUNCTION public.check_action_rate_limit(
  _user_id uuid,
  _action text,
  _max_count integer,
  _window_seconds integer
)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _now timestamptz := now();
  _row public.action_rate_limits;
  _window_end timestamptz := _now + make_interval(secs => _window_seconds);
  _actor_role app_role;
BEGIN
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  IF _user_id <> auth.uid() AND _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  SELECT * INTO _row
  FROM public.action_rate_limits
  WHERE user_id = _user_id AND action = _action
  FOR UPDATE;

  IF _row.user_id IS NULL OR _row.window_ends_at < _now THEN
    INSERT INTO public.action_rate_limits (user_id, action, window_ends_at, count)
    VALUES (_user_id, _action, _window_end, 1)
    ON CONFLICT (user_id, action)
    DO UPDATE SET window_ends_at = excluded.window_ends_at, count = 1;
    RETURN true;
  END IF;

  IF _row.count >= _max_count THEN
    RETURN false;
  END IF;

  UPDATE public.action_rate_limits
  SET count = count + 1
  WHERE user_id = _user_id AND action = _action;

  RETURN true;
END;
$$;


-- Require recent 2FA for sensitive actions
CREATE OR REPLACE FUNCTION public.require_recent_2fa(
  _user_id uuid,
  _max_age_seconds integer DEFAULT 300
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _enabled boolean;
  _last_verified timestamptz;
BEGIN
  SELECT is_enabled, last_verified_at
  INTO _enabled, _last_verified
  FROM public.user_2fa_settings
  WHERE user_id = _user_id;

  IF _enabled IS DISTINCT FROM true THEN
    RETURN;
  END IF;

  IF _last_verified IS NULL OR _last_verified < now() - make_interval(secs => _max_age_seconds) THEN
    RAISE EXCEPTION '2FA verification required';
  END IF;
END;
$$;


-- Mark 2FA verified (used by server-side verification)
CREATE OR REPLACE FUNCTION public.mark_2fa_verified(_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF auth.uid() IS NULL OR auth.uid() <> _user_id THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  UPDATE public.user_2fa_settings
  SET last_verified_at = now()
  WHERE user_id = _user_id;
END;
$$;


-- Create hashed API keys with one-time reveal
CREATE OR REPLACE FUNCTION public.create_admin_api_key(
  _admin_id uuid,
  _name text DEFAULT 'Default API Key'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor_role app_role;
  _api_key text;
  _hash text;
  _prefix text;
  _key_id uuid;
BEGIN
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Not authenticated';
  END IF;
  IF auth.uid() <> _admin_id AND _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  PERFORM public.require_recent_2fa(auth.uid(), 300);

  _api_key := 'dlk_' || encode(extensions.gen_random_bytes(32), 'hex');
  _hash := encode(extensions.digest(_api_key, 'sha256'), 'hex');
  _prefix := left(_api_key, 8);

  INSERT INTO public.admin_api_keys (admin_id, api_key_hash, api_key_prefix, name, is_active)
  VALUES (_admin_id, _hash, _prefix, coalesce(_name, 'Default API Key'), true)
  RETURNING id INTO _key_id;

  PERFORM public.log_audit_event(
    auth.uid(),
    'api_key_created',
    'admin_api_keys',
    _key_id,
    NULL,
    jsonb_build_object('admin_id', _admin_id, 'name', coalesce(_name, 'Default API Key'), 'prefix', _prefix)
  );

  RETURN jsonb_build_object('api_key', _api_key, 'prefix', _prefix, 'id', _key_id);
END;
$$;


CREATE OR REPLACE FUNCTION public.revoke_admin_api_key(_key_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor_role app_role;
  _admin_id uuid;
BEGIN
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  SELECT admin_id INTO _admin_id FROM public.admin_api_keys WHERE id = _key_id;

  IF _admin_id IS NULL THEN
    RAISE EXCEPTION 'API key not found';
  END IF;
  IF auth.uid() <> _admin_id AND _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  PERFORM public.require_recent_2fa(auth.uid(), 300);

  DELETE FROM public.admin_api_keys WHERE id = _key_id;

  PERFORM public.log_audit_event(
    auth.uid(),
    'api_key_deleted',
    'admin_api_keys',
    _key_id,
    NULL,
    jsonb_build_object('admin_id', _admin_id)
  );
END;
$$;


-- Wallet adjust for super admins with audit + rate limit
CREATE OR REPLACE FUNCTION public.super_admin_adjust_wallet(
  _target_user_id uuid,
  _amount numeric,
  _action text,
  _reason_code text,
  _note text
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

  INSERT INTO public.transactions (user_id, amount, type, status, reference)
  VALUES (
    _target_user_id,
    _amount,
    CASE WHEN _action = 'fund' THEN 'credit' ELSE 'debit' END,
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


-- Super admin user status updates
CREATE OR REPLACE FUNCTION public.super_admin_set_user_status(
  _target_user_id uuid,
  _is_approved boolean
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor_role app_role;
  _old_data jsonb;
  _new_data jsonb;
BEGIN
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  IF _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  PERFORM public.require_recent_2fa(auth.uid(), 300);

  SELECT to_jsonb(p) INTO _old_data FROM public.profiles p WHERE p.id = _target_user_id;

  UPDATE public.profiles
  SET is_approved = _is_approved,
      session_revoked_at = CASE WHEN _is_approved IS TRUE THEN session_revoked_at ELSE now() END
  WHERE id = _target_user_id;

  SELECT to_jsonb(p) INTO _new_data FROM public.profiles p WHERE p.id = _target_user_id;

  PERFORM public.log_audit_event(
    auth.uid(),
    CASE WHEN _is_approved THEN 'user_approved' ELSE 'user_suspended' END,
    'profiles',
    _target_user_id,
    _old_data,
    _new_data
  );
END;
$$;


-- Super admin promotion
CREATE OR REPLACE FUNCTION public.super_admin_promote_user(_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor_role app_role;
  _old_data jsonb;
  _new_data jsonb;
BEGIN
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  IF _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  PERFORM public.require_recent_2fa(auth.uid(), 300);

  SELECT to_jsonb(p) INTO _old_data FROM public.profiles p WHERE p.id = _target_user_id;

  UPDATE public.profiles
  SET role = 'super_admin',
      is_approved = true,
      session_revoked_at = now()
  WHERE id = _target_user_id;

  UPDATE public.user_roles SET role = 'super_admin' WHERE user_id = _target_user_id;

  SELECT to_jsonb(p) INTO _new_data FROM public.profiles p WHERE p.id = _target_user_id;

  PERFORM public.log_audit_event(
    auth.uid(),
    'user_promoted_super_admin',
    'profiles',
    _target_user_id,
    _old_data,
    _new_data
  );
END;
$$;


-- Mark password reset and force logout
CREATE OR REPLACE FUNCTION public.super_admin_mark_password_reset(_target_user_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  _actor_role app_role;
BEGIN
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  IF _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  UPDATE public.profiles
  SET session_revoked_at = now()
  WHERE id = _target_user_id;

  PERFORM public.log_audit_event(
    auth.uid(),
    'password_reset_sent',
    'profiles',
    _target_user_id,
    NULL,
    NULL
  );
END;
$$;