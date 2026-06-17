-- Add policy to allow admins to update their agents' profiles (including pricing_tier)
DROP POLICY IF EXISTS "Admins can update their agents profiles" ON public.profiles;

CREATE POLICY "Admins can update their agents profiles"
ON public.profiles
FOR UPDATE
USING (
  (get_user_role(auth.uid()) = 'admin'::app_role) 
  AND (parent_id = auth.uid())
)
WITH CHECK (
  (get_user_role(auth.uid()) = 'admin'::app_role) 
  AND (parent_id = auth.uid())
);