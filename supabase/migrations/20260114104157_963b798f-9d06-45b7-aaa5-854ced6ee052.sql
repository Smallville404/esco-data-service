-- Update RLS policies to use has_role function instead of profiles.role direct check
-- This is more secure as it uses the user_roles table

-- external_api_providers
DROP POLICY IF EXISTS "Super admins can create API providers" ON public.external_api_providers;
DROP POLICY IF EXISTS "Super admins can delete API providers" ON public.external_api_providers;
DROP POLICY IF EXISTS "Super admins can update API providers" ON public.external_api_providers;
DROP POLICY IF EXISTS "Super admins can view all API providers" ON public.external_api_providers;

DROP POLICY IF EXISTS "Super admins can manage API providers" ON public.external_api_providers;

CREATE POLICY "Super admins can manage API providers"
ON public.external_api_providers FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

-- external_api_logs
DROP POLICY IF EXISTS "Super admins can create API logs" ON public.external_api_logs;
DROP POLICY IF EXISTS "Super admins can view all API logs" ON public.external_api_logs;

DROP POLICY IF EXISTS "Super admins can manage API logs" ON public.external_api_logs;

CREATE POLICY "Super admins can manage API logs"
ON public.external_api_logs FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

-- api_key_audit_logs - fix to use has_role
DROP POLICY IF EXISTS "Users can insert audit logs for their keys" ON public.api_key_audit_logs;
DROP POLICY IF EXISTS "Users can view audit logs for their keys" ON public.api_key_audit_logs;

CREATE POLICY "Users can insert audit logs for their keys"
ON public.api_key_audit_logs FOR INSERT
TO authenticated
WITH CHECK (
  performed_by = auth.uid() 
  OR public.has_role(auth.uid(), 'super_admin')
);

CREATE POLICY "Users can view audit logs for their keys"
ON public.api_key_audit_logs FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM admin_api_keys ak
    WHERE ak.id = api_key_audit_logs.api_key_id 
    AND (ak.admin_id = auth.uid() OR ak.created_by_admin_id = auth.uid() OR ak.created_for_agent_id = auth.uid())
  )
  OR public.has_role(auth.uid(), 'super_admin')
);

-- order_notes - fix to use has_role
DROP POLICY IF EXISTS "Super admins can delete order notes" ON public.order_notes;

CREATE POLICY "Super admins can delete order notes"
ON public.order_notes FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'));