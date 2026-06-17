-- =============================================
-- CRITICAL SECURITY FIXES - Production Readiness
-- =============================================

-- 1. FIX PROFILES RLS - Remove phone lookup policy exposing PII
DROP POLICY IF EXISTS "Allow phone lookup for login" ON public.profiles;
DROP POLICY IF EXISTS "Public can view store profiles" ON public.profiles;
DROP POLICY IF EXISTS "Anyone can view public store info" ON public.profiles;

-- Ensure only safe profile access policies exist
DROP POLICY IF EXISTS "Users can view own profile" ON public.profiles;
CREATE POLICY "Users can view own profile"
  ON public.profiles FOR SELECT
  USING (auth.uid() = id);

DROP POLICY IF EXISTS "Admins can view their agents profiles" ON public.profiles;
CREATE POLICY "Admins can view their agents profiles"
  ON public.profiles FOR SELECT
  USING (
    get_user_role(auth.uid()) = 'admin'::app_role 
    AND parent_id = auth.uid()
  );

DROP POLICY IF EXISTS "Super admins can view all profiles" ON public.profiles;
CREATE POLICY "Super admins can view all profiles"
  ON public.profiles FOR SELECT
  USING (get_user_role(auth.uid()) = 'super_admin'::app_role);

-- 2. FIX STOREFRONT_ORDERS RLS - Require authentication for SELECT
DROP POLICY IF EXISTS "Storefront orders viewable by session" ON public.storefront_orders;
DROP POLICY IF EXISTS "Anyone can view storefront orders" ON public.storefront_orders;

-- Agents can view their own storefront orders
DROP POLICY IF EXISTS "Agents can view their storefront orders" ON public.storefront_orders;
CREATE POLICY "Agents can view their storefront orders"
  ON public.storefront_orders FOR SELECT
  USING (agent_id = auth.uid());

-- Admins can view their agents' storefront orders
DROP POLICY IF EXISTS "Admins can view agents storefront orders" ON public.storefront_orders;
CREATE POLICY "Admins can view agents storefront orders"
  ON public.storefront_orders FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM profiles
      WHERE profiles.id = storefront_orders.agent_id
      AND profiles.parent_id = auth.uid()
    )
  );

-- Super admins can view all storefront orders
DROP POLICY IF EXISTS "Super admins can view all storefront orders" ON public.storefront_orders;
CREATE POLICY "Super admins can view all storefront orders"
  ON public.storefront_orders FOR SELECT
  USING (get_user_role(auth.uid()) = 'super_admin'::app_role);

-- 3. FIX ADMIN_API_KEYS - Agents should NOT see API key hashes
DROP POLICY IF EXISTS "Users can manage their own or assigned API keys" ON public.admin_api_keys;

-- Admins can only see/manage their own API keys
CREATE POLICY "Admins can manage their own API keys"
  ON public.admin_api_keys FOR ALL
  USING (admin_id = auth.uid() OR created_by_admin_id = auth.uid())
  WITH CHECK (admin_id = auth.uid() OR created_by_admin_id = auth.uid());

-- Super admins can view/update all API keys (already exists, but ensure it's there)
DROP POLICY IF EXISTS "Super admins can view all API keys" ON public.admin_api_keys;
CREATE POLICY "Super admins can view all API keys"
  ON public.admin_api_keys FOR SELECT
  USING (get_user_role(auth.uid()) = 'super_admin'::app_role);

DROP POLICY IF EXISTS "Super admins can update any API keys" ON public.admin_api_keys;
CREATE POLICY "Super admins can update any API keys"
  ON public.admin_api_keys FOR UPDATE
  USING (get_user_role(auth.uid()) = 'super_admin'::app_role);

-- 4. ADD RLS POLICIES TO OTP_CODES TABLE
-- OTP codes should only be accessible via service role (edge functions)
ALTER TABLE public.otp_codes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No direct access to OTP codes" ON public.otp_codes;
CREATE POLICY "No direct access to OTP codes"
  ON public.otp_codes FOR ALL
  USING (false);

-- 5. Create secure function for phone-based profile lookup (for login only)
CREATE OR REPLACE FUNCTION public.get_profile_by_phone(p_phone text)
RETURNS TABLE (
  id uuid,
  email text,
  full_name text
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Only return minimal info needed for login, not full PII
  RETURN QUERY
  SELECT 
    profiles.id,
    profiles.email,
    profiles.full_name
  FROM profiles
  WHERE profiles.phone_number = p_phone
  LIMIT 1;
END;
$$;