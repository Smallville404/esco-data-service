
-- Fix Security Definer View issue
-- Recreate view with SECURITY INVOKER (the safe default)
DROP VIEW IF EXISTS public.public_storefronts;

CREATE VIEW public.public_storefronts 
WITH (security_invoker = true)
AS
SELECT 
  id,
  store_name,
  store_username,
  store_logo_url,
  store_banner_url,
  store_description,
  store_primary_color,
  store_accent_color,
  store_theme_preset,
  store_support_whatsapp,
  store_is_active,
  business_name
FROM public.profiles
WHERE store_is_active = true 
  AND store_username IS NOT NULL 
  AND role = 'agent';

-- Re-grant access
GRANT SELECT ON public.public_storefronts TO anon;
GRANT SELECT ON public.public_storefronts TO authenticated;
