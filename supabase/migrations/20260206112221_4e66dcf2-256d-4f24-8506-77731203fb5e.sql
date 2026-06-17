-- Allow authenticated users to read specific platform settings needed for UI
DROP POLICY IF EXISTS "Authenticated users can read public settings" ON public.platform_settings;

CREATE POLICY "Authenticated users can read public settings"
ON public.platform_settings
FOR SELECT
USING (
  auth.uid() IS NOT NULL 
  AND key IN (
    'agent_dashboard_welcome_message',
    'maintenance_mode',
    'maintenance_message',
    'support_name',
    'support_avatar_url'
  )
);