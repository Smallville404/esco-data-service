-- Allow agents to view available PINs from their admin (for stock checking)
DROP POLICY IF EXISTS "Agents can view available PINs from their admin" ON public.result_checker_pins;

CREATE POLICY "Agents can view available PINs from their admin"
ON public.result_checker_pins
FOR SELECT
USING (
  status = 'available' 
  AND admin_id = (SELECT parent_id FROM public.profiles WHERE id = auth.uid())
);