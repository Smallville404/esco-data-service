
-- =====================================================
-- REMOVE OVERLY PERMISSIVE PROFILE POLICIES
-- We now use secure RPCs for public access
-- =====================================================

-- Drop the overly permissive policies
DROP POLICY IF EXISTS "Allow username availability check" ON public.profiles;
DROP POLICY IF EXISTS "Public can view active storefronts" ON public.profiles;

-- Verify remaining policies require authentication
DO $$
DECLARE
  policy_record RECORD;
BEGIN
  FOR policy_record IN 
    SELECT policyname, cmd, qual FROM pg_policies 
    WHERE tablename = 'profiles' 
    AND schemaname = 'public'
    AND cmd = 'SELECT'
  LOOP
    -- Check if policy doesn't require auth.uid()
    IF policy_record.qual NOT LIKE '%auth.uid()%' AND policy_record.qual NOT LIKE '%get_user_role%' AND policy_record.qual NOT LIKE '%get_user_parent_id%' THEN
      RAISE WARNING 'Profile policy % may be overly permissive: %', policy_record.policyname, policy_record.qual;
    END IF;
  END LOOP;
END $$;
