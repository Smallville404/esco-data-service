-- Update the RLS policy to allow authenticated users to read the support phone setting
DROP POLICY IF EXISTS "Authenticated users can read public settings" ON platform_settings;

CREATE POLICY "Authenticated users can read public settings"
ON platform_settings
FOR SELECT
USING (
  auth.uid() IS NOT NULL 
  AND key = ANY (ARRAY[
    'agent_dashboard_welcome_message',
    'maintenance_mode',
    'maintenance_message',
    'support_name',
    'support_avatar_url',
    'whatsapp_group_link',
    'default_support_phone'
  ])
);