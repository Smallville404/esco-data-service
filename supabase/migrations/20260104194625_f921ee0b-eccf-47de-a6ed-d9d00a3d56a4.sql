-- Drop all existing INSERT policies and create a simpler one
DROP POLICY IF EXISTS "Anyone can create storefront orders" ON public.storefront_orders;
DROP POLICY IF EXISTS "Anyone can create storefront orders (customers)" ON public.storefront_orders;

-- Create a new permissive INSERT policy for ALL roles
DROP POLICY IF EXISTS "Public storefront order insert" ON public.storefront_orders;

CREATE POLICY "Public storefront order insert"
ON public.storefront_orders
FOR INSERT
TO public
WITH CHECK (true);

-- Also allow updates for public orders (to update payment reference after insert)
DROP POLICY IF EXISTS "Agents can update their storefront orders" ON public.storefront_orders;

DROP POLICY IF EXISTS "Allow update storefront orders" ON public.storefront_orders;

CREATE POLICY "Allow update storefront orders"
ON public.storefront_orders
FOR UPDATE
TO public
USING (true)
WITH CHECK (true);