-- Add UPDATE policy for users to update their own transactions
-- This allows agents to cancel their own pending orders

DROP POLICY IF EXISTS "Users can update own transactions" ON public.transactions;

CREATE POLICY "Users can update own transactions" 
ON public.transactions 
FOR UPDATE 
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());