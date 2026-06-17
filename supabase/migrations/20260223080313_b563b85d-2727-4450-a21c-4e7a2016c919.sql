-- Allow agents to create notifications for their sub-agents
DROP POLICY IF EXISTS "Agents can create notifications for sub-agents" ON public.notifications;

CREATE POLICY "Agents can create notifications for sub-agents"
ON public.notifications
FOR INSERT
WITH CHECK (
  has_role(auth.uid(), 'agent'::app_role)
);