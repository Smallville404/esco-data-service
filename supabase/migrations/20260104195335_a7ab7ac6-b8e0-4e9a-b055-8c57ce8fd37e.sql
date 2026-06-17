-- Drop existing policies that we need to fix
DROP POLICY IF EXISTS "Public storefront order insert" ON public.storefront_orders;
DROP POLICY IF EXISTS "Allow update storefront orders" ON public.storefront_orders;

-- Create INSERT policy specifically for anonymous users
DROP POLICY IF EXISTS "Anon storefront order insert" ON public.storefront_orders;

CREATE POLICY "Anon storefront order insert"
ON public.storefront_orders
FOR INSERT
TO anon
WITH CHECK (true);

-- Create UPDATE policy specifically for anonymous users
DROP POLICY IF EXISTS "Anon storefront order update" ON public.storefront_orders;

CREATE POLICY "Anon storefront order update"
ON public.storefront_orders
FOR UPDATE
TO anon
USING (true)
WITH CHECK (true);

-- Also add for authenticated users (when testing logged in)
DROP POLICY IF EXISTS "Authenticated storefront order insert" ON public.storefront_orders;

CREATE POLICY "Authenticated storefront order insert"
ON public.storefront_orders
FOR INSERT
TO authenticated
WITH CHECK (true);

DROP POLICY IF EXISTS "Authenticated storefront order update" ON public.storefront_orders;

CREATE POLICY "Authenticated storefront order update"
ON public.storefront_orders
FOR UPDATE
TO authenticated
USING (true)
WITH CHECK (true);