-- Drop the overly permissive policy
DROP POLICY IF EXISTS "Service role can manage AI usage" ON public.ai_usage_tracking;

-- The edge function uses service_role key which bypasses RLS anyway
-- So we only need proper user-facing policies