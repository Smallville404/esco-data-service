-- Add RLS policy to allow authenticated users to check username availability
-- This is needed for the real-time username validation in store settings

DROP POLICY IF EXISTS "Allow username availability check" ON public.profiles;

CREATE POLICY "Allow username availability check"
ON public.profiles
FOR SELECT
TO authenticated
USING (
  store_username IS NOT NULL
);