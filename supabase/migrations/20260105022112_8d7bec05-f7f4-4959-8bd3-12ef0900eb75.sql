-- Allow agents to update a PIN to mark it as sold during purchase
-- Only allow updating status to 'sold' and setting sold_to to their own user id
DROP POLICY IF EXISTS "Agents can purchase available PINs from their admin" ON public.result_checker_pins;

CREATE POLICY "Agents can purchase available PINs from their admin"
ON public.result_checker_pins
FOR UPDATE
USING (
  status = 'available' 
  AND admin_id = (SELECT parent_id FROM public.profiles WHERE id = auth.uid())
)
WITH CHECK (
  status = 'sold' 
  AND sold_to = auth.uid()
);