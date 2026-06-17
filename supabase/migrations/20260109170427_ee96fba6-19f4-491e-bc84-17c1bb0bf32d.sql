
-- ============================================
-- COMPREHENSIVE RLS FIX - BATCH 2
-- ============================================

-- 1. Fix customer_carts RLS
DROP POLICY IF EXISTS "Anyone can manage their cart by session" ON public.customer_carts;
DROP POLICY IF EXISTS "Anyone can delete carts by session" ON public.customer_carts;
DROP POLICY IF EXISTS "Anyone can insert carts" ON public.customer_carts;
DROP POLICY IF EXISTS "Anyone can update carts by session" ON public.customer_carts;
DROP POLICY IF EXISTS "Users can select own carts" ON public.customer_carts;
DROP POLICY IF EXISTS "Users can insert carts with session" ON public.customer_carts;
DROP POLICY IF EXISTS "Users can update own carts by session" ON public.customer_carts;
DROP POLICY IF EXISTS "Users can delete own carts by session" ON public.customer_carts;

-- Recreate with validation
DROP POLICY IF EXISTS "Cart select by session" ON public.customer_carts;

CREATE POLICY "Cart select by session"
ON public.customer_carts FOR SELECT
USING (session_id IS NOT NULL AND session_id != '');

DROP POLICY IF EXISTS "Cart insert with valid session" ON public.customer_carts;

CREATE POLICY "Cart insert with valid session"
ON public.customer_carts FOR INSERT
WITH CHECK (session_id IS NOT NULL AND session_id != '');

DROP POLICY IF EXISTS "Cart update by session" ON public.customer_carts;

CREATE POLICY "Cart update by session"
ON public.customer_carts FOR UPDATE
USING (session_id IS NOT NULL AND session_id != '');

DROP POLICY IF EXISTS "Cart delete by session" ON public.customer_carts;

CREATE POLICY "Cart delete by session"
ON public.customer_carts FOR DELETE
USING (session_id IS NOT NULL AND session_id != '');

-- 2. Fix sms_delivery_logs RLS
DROP POLICY IF EXISTS "Service can insert SMS logs" ON public.sms_delivery_logs;
DROP POLICY IF EXISTS "Super admins can view SMS logs" ON public.sms_delivery_logs;
DROP POLICY IF EXISTS "Admins can view related SMS logs" ON public.sms_delivery_logs;
DROP POLICY IF EXISTS "Users can view own SMS logs" ON public.sms_delivery_logs;

-- SMS logs should only be inserted via security definer function (already created)
-- and viewable by appropriate roles
DROP POLICY IF EXISTS "Super admins view all SMS logs" ON public.sms_delivery_logs;

CREATE POLICY "Super admins view all SMS logs"
ON public.sms_delivery_logs FOR SELECT
USING (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Users view own SMS logs" ON public.sms_delivery_logs;

CREATE POLICY "Users view own SMS logs"
ON public.sms_delivery_logs FOR SELECT
USING (user_id = auth.uid());

-- 3. Fix storefront_orders RLS
DROP POLICY IF EXISTS "Anon storefront order insert" ON public.storefront_orders;
DROP POLICY IF EXISTS "Authenticated storefront order insert" ON public.storefront_orders;
DROP POLICY IF EXISTS "Anon storefront order update" ON public.storefront_orders;
DROP POLICY IF EXISTS "Authenticated storefront order update" ON public.storefront_orders;
DROP POLICY IF EXISTS "Storefront order insert with validation" ON public.storefront_orders;
DROP POLICY IF EXISTS "Storefront order update with validation" ON public.storefront_orders;

-- Recreate with proper validation (must have valid phone & agent)
DROP POLICY IF EXISTS "Storefront insert validated" ON public.storefront_orders;

CREATE POLICY "Storefront insert validated"
ON public.storefront_orders FOR INSERT
WITH CHECK (
  customer_phone IS NOT NULL 
  AND customer_phone != ''
  AND agent_id IS NOT NULL
  AND amount > 0
);

DROP POLICY IF EXISTS "Storefront update pending only" ON public.storefront_orders;

CREATE POLICY "Storefront update pending only"
ON public.storefront_orders FOR UPDATE
USING (status = 'pending');

-- 4. Fix result_checker_sales - remove old permissive policy
DROP POLICY IF EXISTS "Service can insert sales" ON public.result_checker_sales;
