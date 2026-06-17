-- Seed recommended platform settings and whitelist them for authenticated reads.

INSERT INTO public.platform_settings (key, value, description)
VALUES
  ('minimum_topup_amount', '50', 'Minimum GHS amount for manual wallet top-ups'),
  ('default_platform_name', '"Rexamart"', 'Default platform display name when admin has no business name'),
  ('super_admin_support_name', '"Rexamart GH"', 'Support chat display name for platform support'),
  ('super_admin_support_avatar', '""', 'Support chat avatar URL (empty = logo)')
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

-- Public storefront / payment pages (anon) — payment gateway + branding suffix only
DROP POLICY IF EXISTS "Anon can read public storefront platform settings" ON public.platform_settings;

CREATE POLICY "Anon can read public storefront platform settings"
ON public.platform_settings
FOR SELECT
TO anon
USING (
  key IN (
    'storefront_payment_gateway',
    'paystack_fee_percentage',
    'default_platform_name',
    'default_support_phone'
  )
);
