-- Add new columns to admin_api_keys for enhanced security and features
ALTER TABLE public.admin_api_keys 
ADD COLUMN IF NOT EXISTS allowed_ips text[] DEFAULT NULL,
ADD COLUMN IF NOT EXISTS webhook_url text DEFAULT NULL,
ADD COLUMN IF NOT EXISTS test_mode boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS request_count bigint DEFAULT 0,
ADD COLUMN IF NOT EXISTS last_error text DEFAULT NULL,
ADD COLUMN IF NOT EXISTS last_error_at timestamptz DEFAULT NULL;

-- Create API usage metrics table for analytics
CREATE TABLE public.api_usage_metrics (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  api_key_id uuid NOT NULL REFERENCES public.admin_api_keys(id) ON DELETE CASCADE,
  admin_id uuid NOT NULL,
  endpoint text NOT NULL DEFAULT 'process-order',
  method text NOT NULL DEFAULT 'POST',
  status_code integer NOT NULL,
  response_time_ms integer,
  request_size_bytes integer,
  error_message text,
  ip_address text,
  idempotency_key text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Create index for efficient querying
CREATE INDEX idx_api_usage_metrics_api_key_id ON public.api_usage_metrics(api_key_id);
CREATE INDEX idx_api_usage_metrics_admin_id ON public.api_usage_metrics(admin_id);
CREATE INDEX idx_api_usage_metrics_created_at ON public.api_usage_metrics(created_at DESC);
CREATE INDEX idx_api_usage_metrics_idempotency ON public.api_usage_metrics(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Create idempotency tracking table
CREATE TABLE public.api_idempotency_keys (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  idempotency_key text NOT NULL,
  admin_id uuid NOT NULL,
  request_hash text NOT NULL,
  response_body jsonb NOT NULL,
  status_code integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '24 hours'),
  UNIQUE(idempotency_key, admin_id)
);

-- Create index for quick lookups and cleanup
CREATE INDEX idx_api_idempotency_expires ON public.api_idempotency_keys(expires_at);

-- Enable RLS
ALTER TABLE public.api_usage_metrics ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.api_idempotency_keys ENABLE ROW LEVEL SECURITY;

-- RLS policies for api_usage_metrics
DROP POLICY IF EXISTS "Admins can view their own API usage" ON public.api_usage_metrics;

CREATE POLICY "Admins can view their own API usage"
ON public.api_usage_metrics
FOR SELECT
USING (admin_id = auth.uid());

DROP POLICY IF EXISTS "Super admins can view all API usage" ON public.api_usage_metrics;

CREATE POLICY "Super admins can view all API usage"
ON public.api_usage_metrics
FOR SELECT
USING (public.get_user_role(auth.uid()) = 'super_admin'::app_role);

-- RLS policies for api_idempotency_keys (only system access via service role)
DROP POLICY IF EXISTS "No direct access to idempotency keys" ON public.api_idempotency_keys;

CREATE POLICY "No direct access to idempotency keys"
ON public.api_idempotency_keys
FOR ALL
USING (false);

-- Function to cleanup expired idempotency keys
CREATE OR REPLACE FUNCTION public.cleanup_expired_idempotency_keys()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  DELETE FROM public.api_idempotency_keys WHERE expires_at < now();
END;
$function$;

-- Function to get or create idempotency response
CREATE OR REPLACE FUNCTION public.get_or_create_idempotency_response(
  p_idempotency_key text,
  p_admin_id uuid,
  p_request_hash text,
  p_response_body jsonb DEFAULT NULL,
  p_status_code integer DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_existing record;
  v_result jsonb;
BEGIN
  -- Check for existing response
  SELECT * INTO v_existing
  FROM public.api_idempotency_keys
  WHERE idempotency_key = p_idempotency_key 
    AND admin_id = p_admin_id
    AND expires_at > now();
  
  IF v_existing IS NOT NULL THEN
    -- Verify request hash matches (same request)
    IF v_existing.request_hash != p_request_hash THEN
      RETURN jsonb_build_object(
        'error', true,
        'message', 'Idempotency key already used for different request',
        'status_code', 409
      );
    END IF;
    
    -- Return cached response
    RETURN jsonb_build_object(
      'cached', true,
      'response_body', v_existing.response_body,
      'status_code', v_existing.status_code
    );
  END IF;
  
  -- If response provided, store it
  IF p_response_body IS NOT NULL AND p_status_code IS NOT NULL THEN
    INSERT INTO public.api_idempotency_keys 
      (idempotency_key, admin_id, request_hash, response_body, status_code)
    VALUES 
      (p_idempotency_key, p_admin_id, p_request_hash, p_response_body, p_status_code)
    ON CONFLICT (idempotency_key, admin_id) DO NOTHING;
  END IF;
  
  RETURN jsonb_build_object('cached', false);
END;
$function$;

-- Function to log API usage
CREATE OR REPLACE FUNCTION public.log_api_usage(
  p_api_key_id uuid,
  p_admin_id uuid,
  p_endpoint text,
  p_method text,
  p_status_code integer,
  p_response_time_ms integer,
  p_request_size_bytes integer DEFAULT NULL,
  p_error_message text DEFAULT NULL,
  p_ip_address text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
BEGIN
  -- Insert usage metric
  INSERT INTO public.api_usage_metrics (
    api_key_id, admin_id, endpoint, method, status_code, 
    response_time_ms, request_size_bytes, error_message, 
    ip_address, idempotency_key
  ) VALUES (
    p_api_key_id, p_admin_id, p_endpoint, p_method, p_status_code,
    p_response_time_ms, p_request_size_bytes, p_error_message,
    p_ip_address, p_idempotency_key
  );
  
  -- Update request count on API key
  UPDATE public.admin_api_keys 
  SET request_count = request_count + 1,
      last_used_at = now(),
      last_error = CASE WHEN p_status_code >= 400 THEN p_error_message ELSE last_error END,
      last_error_at = CASE WHEN p_status_code >= 400 THEN now() ELSE last_error_at END
  WHERE id = p_api_key_id;
END;
$function$;

-- Function to update API key settings
CREATE OR REPLACE FUNCTION public.update_admin_api_key_settings(
  p_key_id uuid,
  p_allowed_ips text[] DEFAULT NULL,
  p_webhook_url text DEFAULT NULL,
  p_test_mode boolean DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_admin_id uuid;
  v_actor_role app_role;
BEGIN
  -- Get key owner
  SELECT admin_id INTO v_admin_id FROM public.admin_api_keys WHERE id = p_key_id;
  
  IF v_admin_id IS NULL THEN
    RAISE EXCEPTION 'API key not found';
  END IF;
  
  -- Check authorization
  SELECT get_user_role(auth.uid()) INTO v_actor_role;
  IF auth.uid() <> v_admin_id AND v_actor_role <> 'super_admin'::app_role THEN
    RAISE EXCEPTION 'Not authorized';
  END IF;
  
  -- Update settings
  UPDATE public.admin_api_keys
  SET 
    allowed_ips = COALESCE(p_allowed_ips, allowed_ips),
    webhook_url = COALESCE(p_webhook_url, webhook_url),
    test_mode = COALESCE(p_test_mode, test_mode),
    updated_at = now()
  WHERE id = p_key_id;
END;
$function$;

-- Enable realtime for api_usage_metrics for live dashboards
ALTER PUBLICATION supabase_realtime ADD TABLE public.api_usage_metrics;