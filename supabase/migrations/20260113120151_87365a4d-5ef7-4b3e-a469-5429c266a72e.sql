-- Remove the foreign key constraint on action_rate_limits to allow anonymous code validation
ALTER TABLE public.action_rate_limits 
DROP CONSTRAINT IF EXISTS action_rate_limits_user_id_fkey;