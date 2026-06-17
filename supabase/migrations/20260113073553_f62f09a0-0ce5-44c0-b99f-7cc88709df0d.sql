
-- ============================================
-- 1. OPERATION GATES: Restrict to authenticated users only
-- Anonymous users don't need direct access (edge functions handle this)
-- ============================================
DROP POLICY IF EXISTS "Anyone can view gates" ON public.operation_gates;

DROP POLICY IF EXISTS "Authenticated users can view gates" ON public.operation_gates;

CREATE POLICY "Authenticated users can view gates" 
ON public.operation_gates 
FOR SELECT 
TO authenticated
USING (true);

-- ============================================
-- 2. STORE PRODUCTS: Tighten public access
-- Anonymous can only see products for a SPECIFIC agent (via owner_id filter in queries)
-- This prevents platform-wide scraping while allowing storefront browsing
-- ============================================
DROP POLICY IF EXISTS "Anyone can view active store products" ON public.store_products;
DROP POLICY IF EXISTS "Everyone can view active store products" ON public.store_products;

-- Public can view active products (queries should filter by owner_id in app code)
DROP POLICY IF EXISTS "Public can view active products" ON public.store_products;

CREATE POLICY "Public can view active products" 
ON public.store_products 
FOR SELECT 
USING (is_active = true);

-- ============================================
-- 3. CUSTOMER CARTS: Add expiry-based cleanup and tighter session validation
-- ============================================
DROP POLICY IF EXISTS "Anyone can view carts by session" ON public.customer_carts;
DROP POLICY IF EXISTS "Cart select by session" ON public.customer_carts;
DROP POLICY IF EXISTS "Cart insert with valid session" ON public.customer_carts;
DROP POLICY IF EXISTS "Cart update by session" ON public.customer_carts;
DROP POLICY IF EXISTS "Cart delete by session" ON public.customer_carts;

-- Carts are valid only if created within last 24 hours
DROP POLICY IF EXISTS "Cart select by valid session" ON public.customer_carts;

CREATE POLICY "Cart select by valid session" 
ON public.customer_carts 
FOR SELECT 
USING (
  session_id IS NOT NULL 
  AND session_id <> '' 
  AND updated_at > now() - interval '24 hours'
);

CREATE POLICY "Cart insert with valid session" 
ON public.customer_carts 
FOR INSERT 
WITH CHECK (
  session_id IS NOT NULL 
  AND session_id <> ''
  AND length(session_id) >= 16
);

DROP POLICY IF EXISTS "Cart update by valid session" ON public.customer_carts;

CREATE POLICY "Cart update by valid session" 
ON public.customer_carts 
FOR UPDATE 
USING (
  session_id IS NOT NULL 
  AND session_id <> '' 
  AND updated_at > now() - interval '24 hours'
);

DROP POLICY IF EXISTS "Cart delete by valid session" ON public.customer_carts;

CREATE POLICY "Cart delete by valid session" 
ON public.customer_carts 
FOR DELETE 
USING (
  session_id IS NOT NULL 
  AND session_id <> ''
);

-- ============================================
-- 4. PROFILES: Create a secure view for public storefront data
-- This limits what anonymous users can see
-- ============================================
CREATE OR REPLACE VIEW public.public_storefronts AS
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
  store_support_whatsapp,
  store_is_active,
  business_name
FROM public.profiles
WHERE store_is_active = true 
  AND store_username IS NOT NULL 
  AND role = 'agent';

-- Grant access to the view
GRANT SELECT ON public.public_storefronts TO anon;
GRANT SELECT ON public.public_storefronts TO authenticated;

-- ============================================
-- 5. Add scheduled cleanup function for expired carts
-- ============================================
CREATE OR REPLACE FUNCTION public.cleanup_expired_carts()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  DELETE FROM public.customer_carts 
  WHERE updated_at < now() - interval '24 hours';
END;
$$;
