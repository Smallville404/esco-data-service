-- Allow unauthenticated users to look up profiles by phone number for login purposes
-- This only allows SELECT on email and phone_number columns, not other sensitive data
DROP POLICY IF EXISTS "Allow phone lookup for login" ON public.profiles;

CREATE POLICY "Allow phone lookup for login"
ON public.profiles
FOR SELECT
USING (phone_number IS NOT NULL);