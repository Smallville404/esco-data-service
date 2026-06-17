
-- Fix remaining RLS issues (some policies already exist)

-- Drop existing policies first
DROP POLICY IF EXISTS "Super admins can manage sales" ON public.result_checker_sales;
DROP POLICY IF EXISTS "Admins can view their sales" ON public.result_checker_sales;
DROP POLICY IF EXISTS "Agents can view their sales" ON public.result_checker_sales;

-- Recreate result_checker_sales policies
CREATE POLICY "Super admins can manage sales"
ON public.result_checker_sales FOR ALL
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

CREATE POLICY "Admins can view their sales"
ON public.result_checker_sales FOR SELECT
USING (
  public.has_role(auth.uid(), 'admin') AND admin_id = auth.uid()
);

CREATE POLICY "Agents can view their sales"
ON public.result_checker_sales FOR SELECT
USING (
  public.has_role(auth.uid(), 'agent') AND agent_id = auth.uid()
);
