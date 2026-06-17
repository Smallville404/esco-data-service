
-- Create a SECURITY DEFINER function to check store username availability
-- This bypasses RLS so any user can check if a username is taken
CREATE OR REPLACE FUNCTION public.check_store_username_available(p_username text, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT NOT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE store_username = lower(p_username)
      AND id != p_user_id
  );
$$;
