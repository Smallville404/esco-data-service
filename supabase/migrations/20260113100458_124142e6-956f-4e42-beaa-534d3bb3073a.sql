-- Create a security definer function to get admin vendor portal info (publicly accessible)
CREATE OR REPLACE FUNCTION public.get_vendor_portal_info(slug text)
RETURNS TABLE (
  id uuid,
  business_name text,
  business_slug text,
  business_logo_url text,
  business_favicon_url text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    p.id,
    p.business_name,
    p.business_slug,
    p.business_logo_url,
    p.business_favicon_url
  FROM profiles p
  WHERE p.business_slug = lower(slug)
    AND p.role = 'admin'::app_role
  LIMIT 1;
END;
$$;

-- Grant execute to anon and authenticated roles
GRANT EXECUTE ON FUNCTION public.get_vendor_portal_info(text) TO anon;
GRANT EXECUTE ON FUNCTION public.get_vendor_portal_info(text) TO authenticated;