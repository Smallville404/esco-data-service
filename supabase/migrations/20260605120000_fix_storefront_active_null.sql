-- NULL store_is_active should behave like the app default (active).
-- Agents with a username but NULL active flag were hidden from public storefront RPCs.

UPDATE public.profiles
SET store_is_active = true
WHERE store_is_active IS NULL
  AND store_username IS NOT NULL
  AND role IN ('agent', 'admin', 'super_admin');

DROP FUNCTION IF EXISTS public.get_public_storefront_profile(text);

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
   whatsapp_community_link text,
   store_is_active boolean,
   business_name text
 )
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
    p.whatsapp_community_link,
    p.store_is_active,
    p.business_name
  FROM profiles p
  WHERE LOWER(p.store_username) = LOWER(p_username)
    AND COALESCE(p.store_is_active, true) = true
    AND p.role IN ('agent', 'admin', 'super_admin')
  LIMIT 1;
END;
$function$;

GRANT EXECUTE ON FUNCTION public.get_public_storefront_profile(text) TO anon, authenticated;
