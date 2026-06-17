-- Add paystack_fee_percentage to the platform_settings RLS whitelist
-- Drop and recreate the SELECT policy with the new key included
DROP POLICY IF EXISTS "Allow authenticated users to read whitelisted settings" ON platform_settings;

CREATE POLICY "Allow authenticated users to read whitelisted settings"
  ON platform_settings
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
      'paystack_fee_percentage'
    )
  );