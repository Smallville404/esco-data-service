-- Allow agents to view their parent admin's profile for branding purposes
DROP POLICY IF EXISTS "Agents can view their parent admin profile" ON public.profiles;

CREATE POLICY "Agents can view their parent admin profile"
ON public.profiles
FOR SELECT
USING (
  -- Agent can read their parent admin's profile
  get_user_role(auth.uid()) = 'agent'::app_role
  AND id = (SELECT parent_id FROM public.profiles WHERE profiles.id = auth.uid())
);