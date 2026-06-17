-- Allow agents with sub-agent access to view their sub-agents' profiles
DROP POLICY IF EXISTS "Agents can view their sub-agents" ON public.profiles;

CREATE POLICY "Agents can view their sub-agents"
ON public.profiles
FOR SELECT
USING (
  get_user_role(auth.uid()) = 'agent'::app_role
  AND parent_id = auth.uid()
);

-- Allow agents with sub-agent access to update their sub-agents' profiles (e.g. tier, approval)
DROP POLICY IF EXISTS "Agents can update their sub-agents" ON public.profiles;

CREATE POLICY "Agents can update their sub-agents"
ON public.profiles
FOR UPDATE
USING (
  get_user_role(auth.uid()) = 'agent'::app_role
  AND parent_id = auth.uid()
)
WITH CHECK (
  get_user_role(auth.uid()) = 'agent'::app_role
  AND parent_id = auth.uid()
);