-- ============================================================
-- SECURITY HARDENING MIGRATION
-- Fixes critical RLS vulnerabilities identified in audit
-- ============================================================

-- 1. FIX: agent_afa_pricing - restrict to authenticated users
DROP POLICY IF EXISTS "Public can view agent AFA pricing" ON public.agent_afa_pricing;
DROP POLICY IF EXISTS "Anyone can view agent AFA pricing" ON public.agent_afa_pricing;

DROP POLICY IF EXISTS "Agents can view their own AFA pricing" ON public.agent_afa_pricing;

CREATE POLICY "Agents can view their own AFA pricing"
ON public.agent_afa_pricing
FOR SELECT
USING (agent_id = auth.uid());

DROP POLICY IF EXISTS "Admins can view their agents AFA pricing" ON public.agent_afa_pricing;

CREATE POLICY "Admins can view their agents AFA pricing"
ON public.agent_afa_pricing
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = agent_afa_pricing.agent_id
        AND p.parent_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Super admins can view all AFA pricing" ON public.agent_afa_pricing;

CREATE POLICY "Super admins can view all AFA pricing"
ON public.agent_afa_pricing
FOR SELECT
USING (has_role(auth.uid(), 'super_admin'));

-- 2. FIX: agent_store_pricing - restrict to authenticated users
DROP POLICY IF EXISTS "Public can view agent store pricing" ON public.agent_store_pricing;
DROP POLICY IF EXISTS "Anyone can view agent store pricing" ON public.agent_store_pricing;
DROP POLICY IF EXISTS "Public read access for storefront" ON public.agent_store_pricing;

DROP POLICY IF EXISTS "Agents can view their own store pricing" ON public.agent_store_pricing;

CREATE POLICY "Agents can view their own store pricing"
ON public.agent_store_pricing
FOR SELECT
USING (agent_id = auth.uid());

DROP POLICY IF EXISTS "Admins can view their agents store pricing" ON public.agent_store_pricing;

CREATE POLICY "Admins can view their agents store pricing"
ON public.agent_store_pricing
FOR SELECT
USING (
    EXISTS (
        SELECT 1 FROM public.profiles p
        WHERE p.id = agent_store_pricing.agent_id
        AND p.parent_id = auth.uid()
    )
);

DROP POLICY IF EXISTS "Super admins can view all store pricing" ON public.agent_store_pricing;

CREATE POLICY "Super admins can view all store pricing"
ON public.agent_store_pricing
FOR SELECT
USING (has_role(auth.uid(), 'super_admin'));

-- Note: Storefront public access will use agent_store_pricing via RPC function instead

-- 3. FIX: storefront_payment_intents - restrict access
DROP POLICY IF EXISTS "Limited public payment lookup by reference" ON public.storefront_payment_intents;
DROP POLICY IF EXISTS "Public can read payment intents by reference" ON public.storefront_payment_intents;

-- Agents can only view their own payment intents
DROP POLICY IF EXISTS "Agents can view their payment intents" ON public.storefront_payment_intents;

CREATE POLICY "Agents can view their payment intents"
ON public.storefront_payment_intents
FOR SELECT
USING (agent_id = auth.uid());

-- Super admins can view all
DROP POLICY IF EXISTS "Super admins can view all payment intents" ON public.storefront_payment_intents;

CREATE POLICY "Super admins can view all payment intents"
ON public.storefront_payment_intents
FOR SELECT
USING (has_role(auth.uid(), 'super_admin'));

-- Public can only lookup by exact session_id + agent_id (for payment status checks)
-- This is done via RPC function, not direct table access

-- 4. Create secure RPC for storefront payment status lookup
CREATE OR REPLACE FUNCTION public.get_storefront_payment_status(
    p_payment_reference TEXT,
    p_agent_id UUID
)
RETURNS TABLE (
    payment_status TEXT,
    created_at TIMESTAMPTZ
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        spi.payment_status::TEXT,
        spi.created_at
    FROM public.storefront_payment_intents spi
    WHERE spi.payment_reference = p_payment_reference
    AND spi.agent_id = p_agent_id
    LIMIT 1;
END;
$$;

-- 5. Create secure RPC for storefront pricing lookup (public storefronts need this)
CREATE OR REPLACE FUNCTION public.get_storefront_product_pricing(
    p_agent_id UUID,
    p_plan_id UUID
)
RETURNS TABLE (
    price NUMERIC,
    is_active BOOLEAN
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    SELECT 
        asp.price,
        asp.is_active
    FROM public.agent_store_pricing asp
    WHERE asp.agent_id = p_agent_id
    AND asp.plan_id = p_plan_id
    AND asp.is_active = true
    LIMIT 1;
END;
$$;

-- Grant execute to anon for public storefront access
GRANT EXECUTE ON FUNCTION public.get_storefront_payment_status TO anon;
GRANT EXECUTE ON FUNCTION public.get_storefront_product_pricing TO anon;