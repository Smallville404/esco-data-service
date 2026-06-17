-- Drop the problematic policy
DROP POLICY IF EXISTS "Agents can view their parent admin profile" ON public.profiles;

-- Create a SECURITY DEFINER function to get parent_id without triggering RLS
CREATE OR REPLACE FUNCTION public.get_user_parent_id(_user_id uuid)
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT parent_id FROM public.profiles WHERE id = _user_id
$$;

-- Recreate the policy using the function to avoid recursion
CREATE POLICY "Agents can view their parent admin profile"
ON public.profiles
FOR SELECT
USING (
  public.get_user_role(auth.uid()) = 'agent'::app_role
  AND id = public.get_user_parent_id(auth.uid())
);