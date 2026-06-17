-- Fix the audit log insert policy to be more restrictive
DROP POLICY IF EXISTS "System can insert audit logs" ON public.api_key_audit_logs;

-- Allow authenticated users to insert audit logs for their own API keys
DROP POLICY IF EXISTS "Users can insert audit logs for their keys" ON public.api_key_audit_logs;

CREATE POLICY "Users can insert audit logs for their keys" 
ON public.api_key_audit_logs 
FOR INSERT 
WITH CHECK (
  performed_by = auth.uid()
  OR EXISTS (
    SELECT 1 FROM public.profiles 
    WHERE id = auth.uid() AND role = 'super_admin'
  )
);