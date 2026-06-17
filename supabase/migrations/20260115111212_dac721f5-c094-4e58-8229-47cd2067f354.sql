-- Update the get_public_storefront_profile function to allow both agents AND admins to have storefronts
CREATE OR REPLACE FUNCTION public.get_public_storefront_profile(p_username text)
RETURNS TABLE(
  id uuid,
  store_name text,
  store_username text,
  store_description text,
  store_logo_url text,
  store_banner_url text,
  store_primary_color text,
  store_accent_color text,
  store_theme_preset text,
  store_support_whatsapp text,
  store_is_active boolean,
  business_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    p.id,
    p.store_name,
    p.store_username,
    p.store_description,
    p.store_logo_url,
    p.store_banner_url,
    p.store_primary_color,
    p.store_accent_color,
    p.store_theme_preset,
    p.store_support_whatsapp,
    p.store_is_active,
    p.business_name
  FROM profiles p
  WHERE p.store_username = p_username
    AND p.store_is_active = true
    AND p.role IN ('agent', 'admin')
  LIMIT 1;
END;
$$;