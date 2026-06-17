
-- Fix: Admins can't see their own storefront orders
DROP POLICY IF EXISTS "Admins can view their own storefront orders" ON public.storefront_orders;

CREATE POLICY "Admins can view their own storefront orders"
ON public.storefront_orders FOR SELECT
TO authenticated
USING (
  auth.uid() = agent_id 
  AND get_user_role(auth.uid()) = 'admin'::app_role
);

-- Fix: Admins can't see their own or agents' payment intents
DROP POLICY IF EXISTS "Admins can view their own payment intents" ON public.storefront_payment_intents;

CREATE POLICY "Admins can view their own payment intents"
ON public.storefront_payment_intents FOR SELECT
TO authenticated
USING (
  agent_id = auth.uid()
  AND get_user_role(auth.uid()) = 'admin'::app_role
);

DROP POLICY IF EXISTS "Admins can view agents payment intents" ON public.storefront_payment_intents;

CREATE POLICY "Admins can view agents payment intents"
ON public.storefront_payment_intents FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles
    WHERE profiles.id = storefront_payment_intents.agent_id
    AND profiles.parent_id = auth.uid()
  )
);
