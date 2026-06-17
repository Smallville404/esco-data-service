-- Allow agents (with sub-agents) to manage their own announcements
DROP POLICY IF EXISTS "Agents can manage their announcements" ON public.admin_announcements;

CREATE POLICY "Agents can manage their announcements"
ON public.admin_announcements
FOR ALL
USING (
  sender_id = auth.uid() 
  AND has_role(auth.uid(), 'agent'::app_role)
)
WITH CHECK (
  sender_id = auth.uid() 
  AND has_role(auth.uid(), 'agent'::app_role)
);