-- Fix #1: Remove WhatsApp from public_storefronts view (can still be scraped in bulk)
-- The get_public_storefront_profile RPC will still provide it for individual stores
DROP VIEW IF EXISTS public.public_storefronts;

CREATE VIEW public.public_storefronts
WITH (security_invoker = on) AS
  SELECT 
    id,
    store_name,
    store_username,
    store_logo_url,
    store_banner_url,
    store_description,
    store_primary_color,
    store_accent_color,
    store_theme_preset,
    store_is_active,
    business_name
    -- REMOVED: store_support_whatsapp (prevents bulk scraping)
  FROM profiles
  WHERE store_is_active = true 
    AND store_username IS NOT NULL 
    AND role = 'agent';

-- Add comment explaining the security decision
COMMENT ON VIEW public.public_storefronts IS 'Public storefront data without sensitive contact info. WhatsApp only available via get_public_storefront_profile RPC for individual store access.';

-- Fix #2: Remove overly permissive INSERT policies on storefront_orders
-- The storefront-payment edge function uses service role and bypasses RLS
-- Anonymous users should NOT be able to directly insert orders

DROP POLICY IF EXISTS "Secure storefront order insert" ON public.storefront_orders;
DROP POLICY IF EXISTS "Storefront insert validated" ON public.storefront_orders;

-- Create a more restrictive insert policy - only authenticated agents can insert their own orders
-- (The edge function with service role handles anonymous storefront purchases)
DROP POLICY IF EXISTS "Agents can create their own storefront orders" ON public.storefront_orders;

CREATE POLICY "Agents can create their own storefront orders"
ON public.storefront_orders
FOR INSERT
TO authenticated
WITH CHECK (
  auth.uid() = agent_id
  AND customer_phone IS NOT NULL 
  AND length(customer_phone) >= 10 
  AND amount > 0
  AND order_type IS NOT NULL
);

-- Also tighten the update policy to prevent status manipulation
DROP POLICY IF EXISTS "Storefront update pending only" ON public.storefront_orders;

-- Only allow updates by agents (for their own orders) or through service role
DROP POLICY IF EXISTS "Agents can update their own pending orders" ON public.storefront_orders;

CREATE POLICY "Agents can update their own pending orders"
ON public.storefront_orders
FOR UPDATE
TO authenticated
USING (auth.uid() = agent_id AND status = 'pending')
WITH CHECK (auth.uid() = agent_id);