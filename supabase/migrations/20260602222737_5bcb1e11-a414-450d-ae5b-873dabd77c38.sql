-- Allow all authenticated users to view the Super Admin's Result Checker settings (so merchants can see cost) and available pin counts.
DROP POLICY IF EXISTS "Anyone authenticated can view super admin checker settings" ON public.admin_result_checker_settings;
CREATE POLICY "Anyone authenticated can view super admin checker settings"
ON public.admin_result_checker_settings
FOR SELECT
TO authenticated
USING (public.has_role(admin_id, 'super_admin'::public.app_role));

DROP POLICY IF EXISTS "Anyone authenticated can view super admin available pins" ON public.result_checker_pins;
CREATE POLICY "Anyone authenticated can view super admin available pins"
ON public.result_checker_pins
FOR SELECT
TO authenticated
USING (status = 'available' AND public.has_role(admin_id, 'super_admin'::public.app_role));