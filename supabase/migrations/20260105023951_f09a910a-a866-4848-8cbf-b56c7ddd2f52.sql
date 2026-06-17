-- Fix 1: Prevent deleting PINs that have sales (admin should only delete available PINs)
-- The delete already checks status = 'available' in the code, but let's add RLS protection

-- Drop and recreate admin policy to be more specific
DROP POLICY IF EXISTS "Admins can manage their own PIN stock" ON public.result_checker_pins;

-- Admins can SELECT all their PINs
DROP POLICY IF EXISTS "Admins can view their own PINs" ON public.result_checker_pins;

CREATE POLICY "Admins can view their own PINs"
ON public.result_checker_pins
FOR SELECT
USING (admin_id = auth.uid());

-- Admins can INSERT PINs
DROP POLICY IF EXISTS "Admins can add PINs" ON public.result_checker_pins;

CREATE POLICY "Admins can add PINs"
ON public.result_checker_pins
FOR INSERT
WITH CHECK (admin_id = auth.uid());

-- Admins can UPDATE their own PINs (for editing before sold)
DROP POLICY IF EXISTS "Admins can update their own PINs" ON public.result_checker_pins;

CREATE POLICY "Admins can update their own PINs"
ON public.result_checker_pins
FOR UPDATE
USING (admin_id = auth.uid() AND status = 'available')
WITH CHECK (admin_id = auth.uid());

-- Admins can DELETE only available PINs (not sold ones)
DROP POLICY IF EXISTS "Admins can delete available PINs" ON public.result_checker_pins;

CREATE POLICY "Admins can delete available PINs"
ON public.result_checker_pins
FOR DELETE
USING (admin_id = auth.uid() AND status = 'available');