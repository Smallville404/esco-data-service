
-- Update RLS policy to allow sub-agents to read their grandparent admin's pricing
DROP POLICY IF EXISTS "Agents can view their admin's pricing" ON public.agent_pricing;

DROP POLICY IF EXISTS "Agents can view their pricing chain" ON public.agent_pricing;

CREATE POLICY "Agents can view their pricing chain"
ON public.agent_pricing
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM profiles p
    WHERE p.id = auth.uid()
    AND (
      -- Direct parent's pricing
      p.parent_id = agent_pricing.admin_id
      OR
      -- Grandparent's pricing (for sub-agents)
      EXISTS (
        SELECT 1 FROM profiles parent
        WHERE parent.id = p.parent_id
        AND parent.parent_id = agent_pricing.admin_id
      )
    )
  )
);
