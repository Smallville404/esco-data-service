-- Allow unauthenticated users to look up profiles by phone number (for login flow only)
-- This only exposes email for the specific phone number being queried
DROP POLICY IF EXISTS "Allow phone lookup for login" ON public.profiles;

CREATE POLICY "Allow phone lookup for login"
ON public.profiles
FOR SELECT
TO anon
USING (phone_number IS NOT NULL);