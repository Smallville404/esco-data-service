-- Ensure registration_code_required exists and is readable by anon (sign-up page) + authenticated users.

INSERT INTO public.platform_settings (key, value, description)
VALUES (
  'registration_code_required',
  'true'::jsonb,
  'When enabled, new users must enter a valid registration code before signing up'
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
    'registration_code_required',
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

DROP POLICY IF EXISTS "Anon can read public storefront platform settings" ON public.platform_settings;

CREATE POLICY "Anon can read public storefront platform settings"
ON public.platform_settings
FOR SELECT
TO anon
USING (
  key IN (
    'registration_code_required',
    'storefront_payment_gateway',
    'paystack_fee_percentage',
    'default_platform_name',
    'default_support_phone'
  )
);
