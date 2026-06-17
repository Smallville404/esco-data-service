
-- Insert default platform settings for global announcement popup
INSERT INTO public.platform_settings (key, value, description)
VALUES 
  ('global_popup_enabled', 'false', 'Enable/disable the global announcement popup for all users'),
  ('global_popup_title', '"System Announcement"', 'Title of the global announcement popup'),
  ('global_popup_message', '""', 'Message content of the global announcement popup')
ON CONFLICT (key) DO NOTHING;

-- Update the RLS SELECT policy to whitelist the new keys
DROP POLICY IF EXISTS "Authenticated users can read non-sensitive settings" ON public.platform_settings;

CREATE POLICY "Authenticated users can read non-sensitive settings"
ON public.platform_settings
FOR SELECT
TO authenticated
USING (
  key IN (
    'agent_dashboard_welcome_message',
    'maintenance_mode',
    'maintenance_message',
    'support_name',
    'support_avatar_url',
    'whatsapp_group_link',
    'default_support_phone',
    'storefront_payment_gateway',
    'paystack_fee_percentage',
    'manual_topup_momo',
    'global_popup_enabled',
    'global_popup_title',
    'global_popup_message'
  )
  OR EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid() AND profiles.role = 'super_admin'
  )
);
