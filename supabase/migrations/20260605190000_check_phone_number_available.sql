-- Allow authenticated users to check phone uniqueness before profile updates (bypasses RLS safely).
CREATE OR REPLACE FUNCTION public.check_phone_number_available(p_phone text, p_user_id uuid)
RETURNS boolean
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
STABLE
AS $$
  SELECT NOT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE phone_number = p_phone
      AND id IS DISTINCT FROM p_user_id
      AND phone_number IS NOT NULL
  );
$$;

GRANT EXECUTE ON FUNCTION public.check_phone_number_available(text, uuid) TO authenticated;
