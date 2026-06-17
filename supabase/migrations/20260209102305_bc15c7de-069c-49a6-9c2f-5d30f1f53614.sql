-- Update RLS policy to include manual_topup_momo in the whitelist
DROP POLICY IF EXISTS "Allow authenticated users to read whitelisted settings" ON platform_settings;
CREATE POLICY "Allow authenticated users to read whitelisted settings" 
ON platform_settings 
FOR SELECT 
USING (key = ANY (ARRAY[
  'agent_dashboard_welcome_message'::text, 
  'maintenance_mode'::text, 
  'maintenance_message'::text, 
  'support_name'::text, 
  'support_avatar_url'::text, 
  'whatsapp_group_link'::text, 
  'default_support_phone'::text, 
  'storefront_payment_gateway'::text, 
  'paystack_fee_percentage'::text,
  'manual_topup_momo'::text
]));