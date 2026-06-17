-- Create audit_logs table for tracking sensitive actions
CREATE TABLE public.audit_logs (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id UUID,
    old_data JSONB,
    new_data JSONB,
    ip_address TEXT,
    user_agent TEXT,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Create policies for audit logs
DROP POLICY IF EXISTS "Super admins can view all audit logs" ON public.audit_logs;

CREATE POLICY "Super admins can view all audit logs"
ON public.audit_logs
FOR SELECT
USING (get_user_role(auth.uid()) = 'super_admin'::app_role);

DROP POLICY IF EXISTS "Admins can view their own and agents audit logs" ON public.audit_logs;

CREATE POLICY "Admins can view their own and agents audit logs"
ON public.audit_logs
FOR SELECT
USING (
    user_id = auth.uid() OR
    EXISTS (
        SELECT 1 FROM profiles 
        WHERE profiles.id = audit_logs.user_id 
        AND profiles.parent_id = auth.uid()
    )
);

-- Create admin_api_keys table for Order Processing API
CREATE TABLE public.admin_api_keys (
    id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
    admin_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    api_key TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL DEFAULT 'Default API Key',
    is_active BOOLEAN DEFAULT true,
    last_used_at TIMESTAMP WITH TIME ZONE,
    created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
    updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.admin_api_keys ENABLE ROW LEVEL SECURITY;

-- Policies for API keys
DROP POLICY IF EXISTS "Admins can manage their own API keys" ON public.admin_api_keys;

CREATE POLICY "Admins can manage their own API keys"
ON public.admin_api_keys
FOR ALL
USING (admin_id = auth.uid())
WITH CHECK (admin_id = auth.uid());

DROP POLICY IF EXISTS "Super admins can view all API keys" ON public.admin_api_keys;

CREATE POLICY "Super admins can view all API keys"
ON public.admin_api_keys
FOR SELECT
USING (get_user_role(auth.uid()) = 'super_admin'::app_role);

-- Enable realtime for wallets
ALTER PUBLICATION supabase_realtime ADD TABLE public.wallets;

-- Create function to log audit events
CREATE OR REPLACE FUNCTION public.log_audit_event(
    _user_id UUID,
    _action TEXT,
    _entity_type TEXT,
    _entity_id UUID DEFAULT NULL,
    _old_data JSONB DEFAULT NULL,
    _new_data JSONB DEFAULT NULL
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    _log_id UUID;
BEGIN
    INSERT INTO public.audit_logs (user_id, action, entity_type, entity_id, old_data, new_data)
    VALUES (_user_id, _action, _entity_type, _entity_id, _old_data, _new_data)
    RETURNING id INTO _log_id;
    
    RETURN _log_id;
END;
$$;

-- Update timestamp trigger for api_keys
CREATE TRIGGER update_admin_api_keys_updated_at
    BEFORE UPDATE ON public.admin_api_keys
    FOR EACH ROW
    EXECUTE FUNCTION public.update_updated_at_column();