
-- Drop the existing policy and recreate using the project's get_user_role function for consistency
DROP POLICY IF EXISTS "Super admins can view all upgrade payments" ON public.tier_upgrade_payments;

CREATE POLICY "Super admins can view all upgrade payments"
ON public.tier_upgrade_payments
FOR SELECT
USING (get_user_role(auth.uid()) = 'super_admin'::app_role);
