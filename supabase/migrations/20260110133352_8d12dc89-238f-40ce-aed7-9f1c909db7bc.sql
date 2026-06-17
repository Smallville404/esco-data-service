-- Update RLS policy for admin_api_keys to allow both admins and agents
DROP POLICY IF EXISTS "Admins can manage their own API keys" ON public.admin_api_keys;

DROP POLICY IF EXISTS "Users can manage their own API keys" ON public.admin_api_keys;

CREATE POLICY "Users can manage their own API keys" 
ON public.admin_api_keys 
FOR ALL 
USING (admin_id = auth.uid())
WITH CHECK (admin_id = auth.uid());

-- Update RLS policy for api_usage_metrics to allow both admins and agents
DROP POLICY IF EXISTS "Admins can view their own API usage" ON public.api_usage_metrics;

DROP POLICY IF EXISTS "Users can view their own API usage" ON public.api_usage_metrics;

CREATE POLICY "Users can view their own API usage" 
ON public.api_usage_metrics 
FOR SELECT 
USING (admin_id = auth.uid());

-- Also need to allow insert for api_usage_metrics for the edge functions
DROP POLICY IF EXISTS "Users can insert their own API usage" ON public.api_usage_metrics;

CREATE POLICY "Users can insert their own API usage" 
ON public.api_usage_metrics 
FOR INSERT 
WITH CHECK (admin_id = auth.uid());