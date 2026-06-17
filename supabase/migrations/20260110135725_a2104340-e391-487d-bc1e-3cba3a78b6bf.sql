-- Drop existing policies first to avoid conflicts
DROP POLICY IF EXISTS "Super admins can view all API keys" ON public.admin_api_keys;
DROP POLICY IF EXISTS "Super admins can update any API keys" ON public.admin_api_keys;
DROP POLICY IF EXISTS "Users can manage their own API keys" ON public.admin_api_keys;
DROP POLICY IF EXISTS "Users can manage their own or assigned API keys" ON public.admin_api_keys;

-- Add columns for agent key management, blacklisting, expiration, and rate limits
ALTER TABLE public.admin_api_keys
ADD COLUMN IF NOT EXISTS created_for_agent_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE,
ADD COLUMN IF NOT EXISTS created_by_admin_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS is_blacklisted BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS blacklisted_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS blacklisted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS blacklisted_reason TEXT,
ADD COLUMN IF NOT EXISTS is_suspended BOOLEAN DEFAULT false,
ADD COLUMN IF NOT EXISTS suspended_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS suspended_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS suspended_reason TEXT,
ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
ADD COLUMN IF NOT EXISTS rate_limit_per_minute INTEGER DEFAULT 60,
ADD COLUMN IF NOT EXISTS daily_quota INTEGER,
ADD COLUMN IF NOT EXISTS monthly_quota INTEGER,
ADD COLUMN IF NOT EXISTS geo_restrictions TEXT[],
ADD COLUMN IF NOT EXISTS time_restrictions JSONB;

-- Create index for faster lookups
CREATE INDEX IF NOT EXISTS idx_admin_api_keys_created_for_agent ON public.admin_api_keys(created_for_agent_id);
CREATE INDEX IF NOT EXISTS idx_admin_api_keys_created_by_admin ON public.admin_api_keys(created_by_admin_id);

-- Users can manage their own keys OR keys created for them by their admin
CREATE POLICY "Users can manage their own or assigned API keys" 
ON public.admin_api_keys 
FOR ALL 
USING (
  admin_id = auth.uid() 
  OR created_for_agent_id = auth.uid()
  OR created_by_admin_id = auth.uid()
)
WITH CHECK (
  admin_id = auth.uid() 
  OR created_by_admin_id = auth.uid()
);

-- Super admins can view all API keys
CREATE POLICY "Super admins can view all API keys" 
ON public.admin_api_keys 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM public.profiles 
    WHERE id = auth.uid() AND role = 'super_admin'
  )
);

-- Super admins can update any API key (for suspension/blacklisting)
CREATE POLICY "Super admins can update any API keys" 
ON public.admin_api_keys 
FOR UPDATE 
USING (
  EXISTS (
    SELECT 1 FROM public.profiles 
    WHERE id = auth.uid() AND role = 'super_admin'
  )
);

-- Create a table for API key audit logs
CREATE TABLE IF NOT EXISTS public.api_key_audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  api_key_id UUID REFERENCES public.admin_api_keys(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  old_values JSONB,
  new_values JSONB,
  ip_address TEXT,
  user_agent TEXT,
  created_at TIMESTAMPTZ DEFAULT now()
);

-- Enable RLS on audit logs
ALTER TABLE public.api_key_audit_logs ENABLE ROW LEVEL SECURITY;

-- Drop existing policies if they exist
DROP POLICY IF EXISTS "Users can view audit logs for their keys" ON public.api_key_audit_logs;
DROP POLICY IF EXISTS "System can insert audit logs" ON public.api_key_audit_logs;

-- Policy for viewing audit logs
CREATE POLICY "Users can view audit logs for their keys" 
ON public.api_key_audit_logs 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM public.admin_api_keys ak 
    WHERE ak.id = api_key_id 
    AND (ak.admin_id = auth.uid() OR ak.created_by_admin_id = auth.uid() OR ak.created_for_agent_id = auth.uid())
  )
  OR EXISTS (
    SELECT 1 FROM public.profiles 
    WHERE id = auth.uid() AND role = 'super_admin'
  )
);

-- Policy for inserting audit logs
CREATE POLICY "System can insert audit logs" 
ON public.api_key_audit_logs 
FOR INSERT 
WITH CHECK (true);