-- Add policy for super admins to insert transactions for any user
DROP POLICY IF EXISTS "Super admins can insert transactions for any user" ON public.transactions;

CREATE POLICY "Super admins can insert transactions for any user"
ON public.transactions
FOR INSERT
WITH CHECK (get_user_role(auth.uid()) = 'super_admin'::app_role);

-- Add policy for admins to insert transactions for their agents
DROP POLICY IF EXISTS "Admins can insert transactions for their agents" ON public.transactions;

CREATE POLICY "Admins can insert transactions for their agents"
ON public.transactions
FOR INSERT
WITH CHECK (
  get_user_role(auth.uid()) = 'admin'::app_role 
  AND EXISTS (
    SELECT 1 FROM profiles 
    WHERE profiles.id = user_id 
    AND profiles.parent_id = auth.uid()
  )
);

-- Add policy for super admins to update wallets
DROP POLICY IF EXISTS "Super admins can update all wallets" ON public.wallets;

CREATE POLICY "Super admins can update all wallets"
ON public.wallets
FOR UPDATE
USING (get_user_role(auth.uid()) = 'super_admin'::app_role);

-- Add policy for admins to update their own wallet (for debiting when crediting agents)
DROP POLICY IF EXISTS "Users can update own wallet" ON public.wallets;

CREATE POLICY "Users can update own wallet"
ON public.wallets
FOR UPDATE
USING (user_id = auth.uid());