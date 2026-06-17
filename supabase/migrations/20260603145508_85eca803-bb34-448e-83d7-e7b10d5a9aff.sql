DROP POLICY IF EXISTS "Agents can purchase available PINs from their admin" ON public.result_checker_pins;
DROP POLICY IF EXISTS "Authenticated users can purchase super admin available PINs" ON public.result_checker_pins;

CREATE POLICY "Authenticated users can purchase super admin available PINs"
ON public.result_checker_pins
FOR UPDATE
TO authenticated
USING (
  status = 'available'
  AND public.has_role(admin_id, 'super_admin'::public.app_role)
)
WITH CHECK (
  status = 'sold'
  AND sold_to = auth.uid()
  AND sold_at IS NOT NULL
  AND public.has_role(admin_id, 'super_admin'::public.app_role)
);