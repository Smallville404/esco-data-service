-- Allow platform users to list chat admins without exposing all profiles via RLS.

CREATE OR REPLACE FUNCTION public.list_platform_chat_admins()
RETURNS TABLE (
  id uuid,
  full_name text,
  email text,
  avatar_url text
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT p.id, p.full_name, p.email, p.avatar_url
  FROM public.profiles p
  WHERE p.role = 'super_admin'::app_role
     OR EXISTS (
       SELECT 1
       FROM public.user_roles ur
       WHERE ur.user_id = p.id
         AND ur.role = 'super_admin'::app_role
     )
  ORDER BY p.full_name NULLS LAST, p.email;
$$;

REVOKE ALL ON FUNCTION public.list_platform_chat_admins() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_platform_chat_admins() TO authenticated;
