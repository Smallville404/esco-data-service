-- Drop the existing policy and recreate with proper conditions
DROP POLICY IF EXISTS "Agents can purchase available PINs from their admin" ON public.result_checker_pins;

-- Recreate with proper WITH CHECK that allows sold_at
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
  AND sold_at IS NOT NULL
);