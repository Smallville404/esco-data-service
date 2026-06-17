-- Add RLS policy to allow public (anonymous) access to agent storefront profiles
-- This is required for the public storefront page to work without authentication

DROP POLICY IF EXISTS "Public can view active storefronts" ON public.profiles;

CREATE POLICY "Public can view active storefronts"
ON public.profiles
FOR SELECT
TO anon, authenticated
USING (
  store_is_active = true 
  AND store_username IS NOT NULL 
  AND role = 'agent'::app_role
);