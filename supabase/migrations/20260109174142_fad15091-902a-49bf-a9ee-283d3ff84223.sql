-- Create operation_gates table for granular feature toggles
CREATE TABLE public.operation_gates (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  gate_key TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  description TEXT,
  is_enabled BOOLEAN NOT NULL DEFAULT true,
  disabled_reason TEXT,
  disabled_by UUID REFERENCES public.profiles(id),
  disabled_at TIMESTAMPTZ,
  scheduled_resume_at TIMESTAMPTZ,
  requires_2fa BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.operation_gates ENABLE ROW LEVEL SECURITY;

-- RLS policies - super_admins can manage, all authenticated can read
CREATE POLICY "Anyone can view gates" ON public.operation_gates
  FOR SELECT USING (true);

CREATE POLICY "Super admins can manage gates" ON public.operation_gates
  FOR ALL USING (public.get_user_role(auth.uid()) = 'super_admin');

-- Insert default gates
INSERT INTO public.operation_gates (gate_key, display_name, description, requires_2fa) VALUES
  ('new_registrations', 'New Registrations', 'Allow new agent/admin registrations', true),
  ('order_processing', 'Order Processing', 'Allow new data purchase orders', true),
  ('wallet_deposits', 'Wallet Deposits', 'Allow wallet top-ups and deposits', true),
  ('wallet_withdrawals', 'Wallet Withdrawals', 'Allow wallet withdrawals and payouts', true),
  ('storefront_orders', 'Storefront Orders', 'Allow public storefront purchases', false),
  ('afa_registrations', 'AFA Registrations', 'Allow AFA registration orders', false),
  ('streaming_subscriptions', 'Streaming Subscriptions', 'Allow streaming service subscriptions', false);

-- Insert maintenance mode setting if not exists
INSERT INTO public.platform_settings (key, value, description)
VALUES (
  'maintenance_mode',
  '{"enabled": false, "message": "System is under maintenance. Please check back soon.", "scheduled_end": null, "enabled_by": null, "enabled_at": null}'::jsonb,
  'Global maintenance mode configuration'
) ON CONFLICT (key) DO NOTHING;

-- Create function to toggle gate with audit logging
CREATE OR REPLACE FUNCTION public.toggle_operation_gate(
  _gate_key TEXT,
  _is_enabled BOOLEAN,
  _reason TEXT DEFAULT NULL,
  _scheduled_resume TIMESTAMPTZ DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _actor_role app_role;
  _gate RECORD;
  _old_data jsonb;
  _new_data jsonb;
BEGIN
  -- Check authorization
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  IF _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  -- Get gate info
  SELECT * INTO _gate FROM public.operation_gates WHERE gate_key = _gate_key;
  IF _gate IS NULL THEN
    RAISE EXCEPTION 'Gate not found: %', _gate_key;
  END IF;

  -- Require 2FA for sensitive gates
  IF _gate.requires_2fa THEN
    PERFORM public.require_recent_2fa(auth.uid(), 300);
  END IF;

  -- Store old data for audit
  SELECT to_jsonb(g) INTO _old_data FROM public.operation_gates g WHERE gate_key = _gate_key;

  -- Update gate
  UPDATE public.operation_gates
  SET 
    is_enabled = _is_enabled,
    disabled_reason = CASE WHEN _is_enabled THEN NULL ELSE _reason END,
    disabled_by = CASE WHEN _is_enabled THEN NULL ELSE auth.uid() END,
    disabled_at = CASE WHEN _is_enabled THEN NULL ELSE now() END,
    scheduled_resume_at = CASE WHEN _is_enabled THEN NULL ELSE _scheduled_resume END,
    updated_at = now()
  WHERE gate_key = _gate_key;

  -- Get new data for audit
  SELECT to_jsonb(g) INTO _new_data FROM public.operation_gates g WHERE gate_key = _gate_key;

  -- Log audit event
  PERFORM public.log_audit_event(
    auth.uid(),
    CASE WHEN _is_enabled THEN 'gate_enabled' ELSE 'gate_disabled' END,
    'operation_gates',
    _gate.id,
    _old_data,
    _new_data
  );

  RETURN jsonb_build_object(
    'success', true,
    'gate_key', _gate_key,
    'is_enabled', _is_enabled
  );
END;
$$;

-- Create function to toggle maintenance mode
CREATE OR REPLACE FUNCTION public.toggle_maintenance_mode(
  _enabled BOOLEAN,
  _message TEXT DEFAULT 'System is under maintenance. Please check back soon.',
  _scheduled_end TIMESTAMPTZ DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  _actor_role app_role;
  _old_value jsonb;
  _new_value jsonb;
BEGIN
  -- Check authorization
  SELECT get_user_role(auth.uid()) INTO _actor_role;
  IF _actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;

  -- Require 2FA for maintenance mode
  PERFORM public.require_recent_2fa(auth.uid(), 300);

  -- Get old value
  SELECT value INTO _old_value FROM public.platform_settings WHERE key = 'maintenance_mode';

  -- Build new value
  _new_value := jsonb_build_object(
    'enabled', _enabled,
    'message', _message,
    'scheduled_end', _scheduled_end,
    'enabled_by', CASE WHEN _enabled THEN auth.uid() ELSE NULL END,
    'enabled_at', CASE WHEN _enabled THEN now() ELSE NULL END
  );

  -- Update setting
  UPDATE public.platform_settings
  SET value = _new_value, updated_at = now()
  WHERE key = 'maintenance_mode';

  -- Log audit event
  PERFORM public.log_audit_event(
    auth.uid(),
    CASE WHEN _enabled THEN 'maintenance_enabled' ELSE 'maintenance_disabled' END,
    'platform_settings',
    NULL,
    jsonb_build_object('value', _old_value),
    jsonb_build_object('value', _new_value)
  );

  RETURN jsonb_build_object(
    'success', true,
    'enabled', _enabled
  );
END;
$$;

-- Create function to check if a gate is open
CREATE OR REPLACE FUNCTION public.is_gate_open(_gate_key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (SELECT is_enabled FROM public.operation_gates WHERE gate_key = _gate_key),
    true
  )
$$;

-- Create function to check maintenance mode
CREATE OR REPLACE FUNCTION public.is_maintenance_mode()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO 'public'
AS $$
  SELECT COALESCE(
    (SELECT (value->>'enabled')::boolean FROM public.platform_settings WHERE key = 'maintenance_mode'),
    false
  )
$$;

-- Create trigger for updated_at
CREATE TRIGGER update_operation_gates_updated_at
  BEFORE UPDATE ON public.operation_gates
  FOR EACH ROW
  EXECUTE FUNCTION public.update_updated_at_column();

-- Enable realtime for gates
ALTER PUBLICATION supabase_realtime ADD TABLE public.operation_gates;