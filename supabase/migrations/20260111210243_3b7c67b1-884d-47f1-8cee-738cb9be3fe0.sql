-- 1. Create a function to auto-cleanup notifications older than 48 hours
CREATE OR REPLACE FUNCTION public.cleanup_old_notifications()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Delete notifications older than 48 hours for non-super_admin users
  DELETE FROM public.notifications
  WHERE created_at < (NOW() - INTERVAL '48 hours')
    AND user_id IN (
      SELECT id FROM public.profiles 
      WHERE role IN ('admin', 'agent')
    );
END;
$$;

-- 2. Add DELETE policy for transactions - only super_admins can delete trashed orders
DROP POLICY IF EXISTS "Super admins can delete trashed transactions" ON public.transactions;

CREATE POLICY "Super admins can delete trashed transactions"
ON public.transactions
FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role = 'super_admin'
  )
  AND trashed_at IS NOT NULL
);

-- 3. Add DELETE policy for order_notes when deleting transactions
DROP POLICY IF EXISTS "Super admins can delete order notes" ON public.order_notes;

CREATE POLICY "Super admins can delete order notes"
ON public.order_notes
FOR DELETE
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role = 'super_admin'
  )
);