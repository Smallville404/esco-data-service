-- Fix platform settings writes for super admins (profiles.role) + minimum commission payout.

INSERT INTO public.platform_settings (key, value, description)
VALUES
  ('minimum_commission_payout', '20', 'Minimum GHS amount agents/admins can withdraw from commission balance')
ON CONFLICT (key) DO NOTHING;

DROP POLICY IF EXISTS "Super admins can modify settings" ON public.platform_settings;

CREATE POLICY "Super admins can modify settings"
ON public.platform_settings
FOR ALL
TO authenticated
USING (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role = 'super_admin'::public.app_role
  )
)
WITH CHECK (
  public.has_role(auth.uid(), 'super_admin'::public.app_role)
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role = 'super_admin'::public.app_role
  )
);

DROP POLICY IF EXISTS "Authenticated users can read non-sensitive settings" ON public.platform_settings;

CREATE POLICY "Authenticated users can read non-sensitive settings"
ON public.platform_settings
FOR SELECT
TO authenticated
USING (
  key IN (
    'admin_approval_required',
    'storefront_payment_gateway',
    'paystack_fee_percentage',
    'manual_topup_momo',
    'minimum_topup_amount',
    'minimum_commission_payout',
    'global_popup_enabled',
    'global_popup_title',
    'global_popup_message',
    'platform_user_update',
    'platform_live_announcement',
    'super_admin_support_name',
    'super_admin_support_avatar',
    'whatsapp_group_link',
    'default_platform_name',
    'default_support_phone',
    'maintenance_mode',
    'maintenance_message'
  )
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role = 'super_admin'::public.app_role
  )
  OR public.has_role(auth.uid(), 'super_admin'::public.app_role)
);

-- Customer order lookup: normalize "paid" → processing for display
CREATE OR REPLACE FUNCTION public.get_storefront_order_by_phone(p_phone text, p_order_id uuid DEFAULT NULL::uuid)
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
    WHEN read_only_sql_transaction THEN
      NULL;
    WHEN OTHERS THEN
      RAISE NOTICE 'Rate limiting error: %', SQLERRM;
  END;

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
      CASE
        WHEN so.order_type IN ('afa', 'afa_registration') THEN 'MTN'
        ELSE 'MTN'
      END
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
  ORDER BY so.created_at DESC
  LIMIT 20;
END;
$function$;
