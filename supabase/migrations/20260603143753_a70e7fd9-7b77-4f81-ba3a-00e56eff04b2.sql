DROP POLICY IF EXISTS "Buyers can create their purchases" ON public.result_checker_sales;
CREATE POLICY "Buyers can create their purchases"
ON public.result_checker_sales
FOR INSERT
TO authenticated
WITH CHECK (agent_id = auth.uid());