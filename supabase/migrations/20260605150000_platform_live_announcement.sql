-- Dedicated live dashboard announcement (separate from user update modal)

INSERT INTO public.platform_settings (key, value, description)
VALUES (
  'platform_live_announcement',
  '{
    "enabled": false,
    "title": "",
    "message": "",
    "audience": "all_users"
  }'::jsonb,
  'Scrolling live announcement bar on dashboards'
)
ON CONFLICT (key) DO NOTHING;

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
    WHERE profiles.id = auth.uid() AND profiles.role = 'super_admin'
  )
);
