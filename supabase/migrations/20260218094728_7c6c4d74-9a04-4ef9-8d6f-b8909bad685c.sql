
-- Allow super_admin to view all tier upgrade payments
DROP POLICY IF EXISTS "Super admins can view all upgrade payments" ON public.tier_upgrade_payments;

CREATE POLICY "Super admins can view all upgrade payments"
ON public.tier_upgrade_payments
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_roles.user_id = auth.uid()
    AND user_roles.role = 'super_admin'
  )
);
