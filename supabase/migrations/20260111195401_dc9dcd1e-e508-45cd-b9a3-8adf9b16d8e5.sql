-- Fix admin_announcements RLS policies to allow DELETE and UPDATE
DROP POLICY IF EXISTS "Admins can create announcements" ON public.admin_announcements;
DROP POLICY IF EXISTS "Users can view announcements targeting them" ON public.admin_announcements;

-- Policy for admins/super_admins to manage their own announcements
DROP POLICY IF EXISTS "Admins can manage their announcements" ON public.admin_announcements;

CREATE POLICY "Admins can manage their announcements"
ON public.admin_announcements
FOR ALL
USING (
  sender_id = auth.uid() 
  AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))
)
WITH CHECK (
  sender_id = auth.uid() 
  AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))
);

-- Super admins can manage ALL announcements (for bulk operations)
DROP POLICY IF EXISTS "Super admins can manage all announcements" ON public.admin_announcements;

CREATE POLICY "Super admins can manage all announcements"
ON public.admin_announcements
FOR ALL
USING (has_role(auth.uid(), 'super_admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

-- Users can still view announcements targeting them
DROP POLICY IF EXISTS "Users can view targeted announcements" ON public.admin_announcements;

CREATE POLICY "Users can view targeted announcements"
ON public.admin_announcements
FOR SELECT
USING (
  (auth.uid() = ANY (target_user_ids))
  OR ((target_role = 'agent'::text) AND has_role(auth.uid(), 'agent'::app_role))
  OR ((target_role = 'admin'::text) AND has_role(auth.uid(), 'admin'::app_role))
);