-- Drop the slow RLS policy
DROP POLICY "Agents can view their pricing chain" ON public.agent_pricing;

-- Create optimized policy that pre-computes allowed admin IDs instead of nested EXISTS per row
CREATE POLICY "Agents can view their pricing chain" ON public.agent_pricing
FOR SELECT USING (
  admin_id IN (
    SELECT p.parent_id FROM profiles p WHERE p.id = auth.uid()
    UNION ALL
    SELECT gp.parent_id FROM profiles p 
    JOIN profiles gp ON gp.id = p.parent_id 
    WHERE p.id = auth.uid() AND gp.parent_id IS NOT NULL
  )
);