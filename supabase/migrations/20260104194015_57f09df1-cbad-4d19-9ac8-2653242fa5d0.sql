-- Drop the existing restrictive INSERT policy
DROP POLICY IF EXISTS "Anyone can create storefront orders (customers)" ON public.storefront_orders;

-- Create a PERMISSIVE INSERT policy that allows anyone (including unauthenticated users) to create orders
DROP POLICY IF EXISTS "Anyone can create storefront orders" ON public.storefront_orders;

CREATE POLICY "Anyone can create storefront orders"
ON public.storefront_orders
FOR INSERT
TO anon, authenticated
WITH CHECK (true);