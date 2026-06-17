-- Add RLS policy for super admins to view all pending manual topups
DROP POLICY IF EXISTS "Super admins can view all pending topups" ON public.pending_manual_topups;

CREATE POLICY "Super admins can view all pending topups"
ON public.pending_manual_topups
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role = 'super_admin'
  )
);