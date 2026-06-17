
-- =====================================================
-- TASK 1: Secure Promotion Code Validation with Rate Limiting
-- =====================================================

-- Create RPC function for secure promo code validation
CREATE OR REPLACE FUNCTION public.validate_promotion_code(
  p_code TEXT
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rate_limit_key TEXT;
  v_rate_count INT;
  v_window_ends_at TIMESTAMPTZ;
  v_promo_record RECORD;
  v_referral_record RECORD;
  v_admin_name TEXT;
BEGIN
  -- Rate limiting: 5 attempts per minute per code
  v_rate_limit_key := 'promo_validate_' || p_code;
  
  SELECT count, window_ends_at INTO v_rate_count, v_window_ends_at
  FROM action_rate_limits
  WHERE action = v_rate_limit_key AND window_ends_at > NOW()
  ORDER BY window_ends_at DESC
  LIMIT 1;
  
  IF v_rate_count >= 5 THEN
    RETURN json_build_object(
      'success', false,
      'error', 'Too many attempts. Please wait and try again.',
      'rate_limited', true
    );
  END IF;
  
  -- Update/insert rate limit counter
  INSERT INTO action_rate_limits (user_id, action, count, window_ends_at)
  VALUES (COALESCE(auth.uid()::text, 'anonymous'), v_rate_limit_key, 1, NOW() + INTERVAL '1 minute')
  ON CONFLICT (user_id, action) 
  DO UPDATE SET 
    count = CASE 
      WHEN action_rate_limits.window_ends_at < NOW() THEN 1
      ELSE action_rate_limits.count + 1
    END,
    window_ends_at = CASE 
      WHEN action_rate_limits.window_ends_at < NOW() THEN NOW() + INTERVAL '1 minute'
      ELSE action_rate_limits.window_ends_at
    END;
  
  -- Check admin referral codes first
  SELECT arc.admin_id, arc.uses_count, p.full_name, p.email
  INTO v_referral_record
  FROM admin_referral_codes arc
  JOIN profiles p ON arc.admin_id = p.id
  WHERE arc.code = UPPER(p_code) AND arc.is_active = true
  LIMIT 1;
  
  IF v_referral_record IS NOT NULL THEN
    v_admin_name := COALESCE(v_referral_record.full_name, v_referral_record.email, 'Unknown Admin');
    RETURN json_build_object(
      'success', true,
      'type', 'admin_referral',
      'admin_id', v_referral_record.admin_id,
      'admin_name', v_admin_name,
      'uses_count', v_referral_record.uses_count
    );
  END IF;
  
  -- Check promotion codes
  SELECT * INTO v_promo_record
  FROM admin_promotion_codes
  WHERE code = UPPER(p_code) AND is_active = true
  LIMIT 1;
  
  IF v_promo_record IS NOT NULL THEN
    -- Check expiry
    IF v_promo_record.expires_at IS NOT NULL AND v_promo_record.expires_at < NOW() THEN
      RETURN json_build_object('success', false, 'error', 'This code has expired.');
    END IF;
    
    -- Check max uses
    IF (v_promo_record.uses_count >= v_promo_record.max_uses) THEN
      RETURN json_build_object('success', false, 'error', 'This code has reached its maximum uses.');
    END IF;
    
    RETURN json_build_object(
      'success', true,
      'type', 'promotion',
      'promo_id', v_promo_record.id,
      'uses_count', v_promo_record.uses_count,
      'max_uses', v_promo_record.max_uses,
      'target_role', CASE WHEN UPPER(p_code) LIKE 'SA_%' THEN 'super_admin' ELSE 'admin' END
    );
  END IF;
  
  -- No valid code found
  RETURN json_build_object('success', false, 'error', 'Invalid code.');
END;
$$;

-- Function to use promotion code (called after registration)
CREATE OR REPLACE FUNCTION public.use_promotion_code(
  p_code TEXT,
  p_user_id UUID
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_promo_record RECORD;
  v_referral_record RECORD;
BEGIN
  -- Try to use referral code first
  SELECT * INTO v_referral_record
  FROM admin_referral_codes
  WHERE code = UPPER(p_code) AND is_active = true
  LIMIT 1;
  
  IF v_referral_record IS NOT NULL THEN
    -- Increment uses count
    UPDATE admin_referral_codes
    SET uses_count = uses_count + 1, updated_at = NOW()
    WHERE id = v_referral_record.id;
    
    RETURN json_build_object('success', true, 'type', 'admin_referral');
  END IF;
  
  -- Try promotion code
  SELECT * INTO v_promo_record
  FROM admin_promotion_codes
  WHERE code = UPPER(p_code) 
    AND is_active = true 
    AND (expires_at IS NULL OR expires_at > NOW())
    AND uses_count < max_uses
  LIMIT 1;
  
  IF v_promo_record IS NOT NULL THEN
    -- Increment uses count
    UPDATE admin_promotion_codes
    SET uses_count = uses_count + 1, updated_at = NOW()
    WHERE id = v_promo_record.id;
    
    RETURN json_build_object('success', true, 'type', 'promotion');
  END IF;
  
  RETURN json_build_object('success', false, 'error', 'Code not found or expired.');
END;
$$;

-- =====================================================
-- TASK 2: Secure Profile Lookup RPCs
-- =====================================================

-- Function to lookup admin by business slug (minimal data exposure)
CREATE OR REPLACE FUNCTION public.get_admin_by_slug(
  p_slug TEXT
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin RECORD;
  v_referral_code TEXT;
BEGIN
  SELECT id, business_name, business_logo_url, business_slug, business_favicon_url
  INTO v_admin
  FROM profiles
  WHERE business_slug = LOWER(p_slug)
    AND role IN ('admin', 'super_admin')
  LIMIT 1;
  
  IF v_admin IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Business not found');
  END IF;
  
  -- Get referral code
  SELECT code INTO v_referral_code
  FROM admin_referral_codes
  WHERE admin_id = v_admin.id AND is_active = true
  LIMIT 1;
  
  RETURN json_build_object(
    'success', true,
    'id', v_admin.id,
    'business_name', v_admin.business_name,
    'business_logo_url', v_admin.business_logo_url,
    'business_slug', v_admin.business_slug,
    'business_favicon_url', v_admin.business_favicon_url,
    'referral_code', v_referral_code
  );
END;
$$;

-- Function to check if phone number exists (without exposing user data)
CREATE OR REPLACE FUNCTION public.check_phone_exists(
  p_phone TEXT
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_exists BOOLEAN;
  v_rate_key TEXT;
  v_rate_count INT;
BEGIN
  -- Rate limit: 10 checks per minute
  v_rate_key := 'phone_check_' || COALESCE(auth.uid()::text, 'anonymous');
  
  SELECT count INTO v_rate_count
  FROM action_rate_limits
  WHERE action = v_rate_key AND window_ends_at > NOW()
  LIMIT 1;
  
  IF v_rate_count >= 10 THEN
    RETURN json_build_object('success', false, 'error', 'Too many requests.');
  END IF;
  
  INSERT INTO action_rate_limits (user_id, action, count, window_ends_at)
  VALUES (COALESCE(auth.uid()::text, 'anonymous'), v_rate_key, 1, NOW() + INTERVAL '1 minute')
  ON CONFLICT (user_id, action) 
  DO UPDATE SET 
    count = CASE WHEN action_rate_limits.window_ends_at < NOW() THEN 1 ELSE action_rate_limits.count + 1 END,
    window_ends_at = CASE WHEN action_rate_limits.window_ends_at < NOW() THEN NOW() + INTERVAL '1 minute' ELSE action_rate_limits.window_ends_at END;
  
  SELECT EXISTS(SELECT 1 FROM profiles WHERE phone_number = p_phone) INTO v_exists;
  
  RETURN json_build_object('success', true, 'exists', v_exists);
END;
$$;

-- =====================================================
-- TASK 3: Agent Leaderboard Table and Functions
-- =====================================================

-- Create agent leaderboard view (calculated from transactions)
CREATE OR REPLACE VIEW public.agent_leaderboard AS
WITH agent_stats AS (
  SELECT 
    t.user_id,
    p.full_name,
    p.avatar_url,
    p.parent_id as admin_id,
    COUNT(t.id) as total_transactions,
    SUM(t.amount) as total_volume,
    SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '30 days' THEN 1 ELSE 0 END) as transactions_30d,
    SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '30 days' THEN t.amount ELSE 0 END) as volume_30d,
    SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '7 days' THEN 1 ELSE 0 END) as transactions_7d,
    SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '7 days' THEN t.amount ELSE 0 END) as volume_7d
  FROM transactions t
  JOIN profiles p ON t.user_id = p.id
  WHERE p.role = 'agent' AND t.status = 'completed'
  GROUP BY t.user_id, p.full_name, p.avatar_url, p.parent_id
)
SELECT 
  user_id as id,
  full_name,
  avatar_url,
  admin_id,
  total_transactions,
  total_volume,
  transactions_30d,
  volume_30d,
  transactions_7d,
  volume_7d,
  RANK() OVER (ORDER BY volume_30d DESC) as rank_30d,
  RANK() OVER (ORDER BY volume_7d DESC) as rank_7d
FROM agent_stats;

-- Grant access to authenticated users only
GRANT SELECT ON public.agent_leaderboard TO authenticated;

-- Function to get leaderboard for an admin's agents
CREATE OR REPLACE FUNCTION public.get_agent_leaderboard(
  p_admin_id UUID DEFAULT NULL,
  p_limit INT DEFAULT 10,
  p_period TEXT DEFAULT '30d'
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_result JSON;
  v_user_role TEXT;
  v_user_id UUID;
BEGIN
  v_user_id := auth.uid();
  
  -- Get current user's role
  SELECT role INTO v_user_role FROM profiles WHERE id = v_user_id;
  
  -- Only authenticated users can see leaderboard
  IF v_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Authentication required');
  END IF;
  
  -- Build query based on role and period
  IF v_user_role = 'super_admin' THEN
    -- Super admins can see all or filter by admin_id
    SELECT json_agg(row_to_json(l.*))
    INTO v_result
    FROM (
      SELECT id, full_name, avatar_url, admin_id, 
             CASE WHEN p_period = '7d' THEN transactions_7d ELSE transactions_30d END as transactions,
             CASE WHEN p_period = '7d' THEN volume_7d ELSE volume_30d END as volume,
             CASE WHEN p_period = '7d' THEN rank_7d ELSE rank_30d END as rank
      FROM agent_leaderboard
      WHERE (p_admin_id IS NULL OR admin_id = p_admin_id)
      ORDER BY CASE WHEN p_period = '7d' THEN volume_7d ELSE volume_30d END DESC
      LIMIT p_limit
    ) l;
  ELSIF v_user_role = 'admin' THEN
    -- Admins can only see their own agents
    SELECT json_agg(row_to_json(l.*))
    INTO v_result
    FROM (
      SELECT id, full_name, avatar_url, admin_id,
             CASE WHEN p_period = '7d' THEN transactions_7d ELSE transactions_30d END as transactions,
             CASE WHEN p_period = '7d' THEN volume_7d ELSE volume_30d END as volume,
             CASE WHEN p_period = '7d' THEN rank_7d ELSE rank_30d END as rank
      FROM agent_leaderboard
      WHERE admin_id = v_user_id
      ORDER BY CASE WHEN p_period = '7d' THEN volume_7d ELSE volume_30d END DESC
      LIMIT p_limit
    ) l;
  ELSE
    -- Agents can see the leaderboard for their admin's agents
    SELECT json_agg(row_to_json(l.*))
    INTO v_result
    FROM (
      SELECT id, full_name, avatar_url, admin_id,
             CASE WHEN p_period = '7d' THEN transactions_7d ELSE transactions_30d END as transactions,
             CASE WHEN p_period = '7d' THEN volume_7d ELSE volume_30d END as volume,
             CASE WHEN p_period = '7d' THEN rank_7d ELSE rank_30d END as rank
      FROM agent_leaderboard
      WHERE admin_id = (SELECT parent_id FROM profiles WHERE id = v_user_id)
      ORDER BY CASE WHEN p_period = '7d' THEN volume_7d ELSE volume_30d END DESC
      LIMIT p_limit
    ) l;
  END IF;
  
  RETURN json_build_object('success', true, 'data', COALESCE(v_result, '[]'::json));
END;
$$;

-- =====================================================
-- TASK 4: Push Notification Subscriptions Table
-- =====================================================

CREATE TABLE IF NOT EXISTS public.push_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  endpoint TEXT NOT NULL,
  p256dh TEXT NOT NULL,
  auth TEXT NOT NULL,
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  is_active BOOLEAN DEFAULT true,
  UNIQUE(user_id, endpoint)
);

-- Enable RLS
ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;

-- RLS policies for push subscriptions
DROP POLICY IF EXISTS "Users can manage their own push subscriptions" ON public.push_subscriptions;

CREATE POLICY "Users can manage their own push subscriptions"
ON public.push_subscriptions
FOR ALL
TO authenticated
USING (auth.uid() = user_id)
WITH CHECK (auth.uid() = user_id);

-- Indexes for performance
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_user_id ON public.push_subscriptions(user_id);
CREATE INDEX IF NOT EXISTS idx_push_subscriptions_active ON public.push_subscriptions(is_active) WHERE is_active = true;

-- =====================================================
-- TASK 5: Referral Tracking Analytics Table
-- =====================================================

CREATE TABLE IF NOT EXISTS public.referral_conversions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  referrer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referred_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  referral_code TEXT NOT NULL,
  referral_type TEXT NOT NULL CHECK (referral_type IN ('admin_referral', 'promotion')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'inactive')),
  first_transaction_at TIMESTAMPTZ,
  total_transactions INT DEFAULT 0,
  total_volume DECIMAL(12,2) DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(referred_id)
);

-- Enable RLS
ALTER TABLE public.referral_conversions ENABLE ROW LEVEL SECURITY;

-- RLS policies - referrers can see their referrals
DROP POLICY IF EXISTS "Referrers can view their referral conversions" ON public.referral_conversions;

CREATE POLICY "Referrers can view their referral conversions"
ON public.referral_conversions
FOR SELECT
TO authenticated
USING (auth.uid() = referrer_id);

-- Super admins can see all referrals
DROP POLICY IF EXISTS "Super admins can view all referral conversions" ON public.referral_conversions;

CREATE POLICY "Super admins can view all referral conversions"
ON public.referral_conversions
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = auth.uid() AND role = 'super_admin'
  )
);

-- Indexes
CREATE INDEX IF NOT EXISTS idx_referral_conversions_referrer ON public.referral_conversions(referrer_id);
CREATE INDEX IF NOT EXISTS idx_referral_conversions_status ON public.referral_conversions(status);
CREATE INDEX IF NOT EXISTS idx_referral_conversions_code ON public.referral_conversions(referral_code);

-- Function to get referral analytics for a user
CREATE OR REPLACE FUNCTION public.get_referral_analytics(
  p_user_id UUID DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id UUID;
  v_result JSON;
  v_stats RECORD;
BEGIN
  v_user_id := COALESCE(p_user_id, auth.uid());
  
  IF v_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Authentication required');
  END IF;
  
  -- Get summary stats
  SELECT 
    COUNT(*) as total_referrals,
    COUNT(*) FILTER (WHERE status = 'active') as active_referrals,
    COUNT(*) FILTER (WHERE status = 'pending') as pending_referrals,
    COALESCE(SUM(total_transactions), 0) as total_transactions,
    COALESCE(SUM(total_volume), 0) as total_volume,
    COUNT(*) FILTER (WHERE first_transaction_at IS NOT NULL) as converted_referrals
  INTO v_stats
  FROM referral_conversions
  WHERE referrer_id = v_user_id;
  
  -- Get detailed referrals list
  SELECT json_agg(row_to_json(r.*))
  INTO v_result
  FROM (
    SELECT 
      rc.id,
      rc.referred_id,
      p.full_name as referred_name,
      p.email as referred_email,
      rc.referral_type,
      rc.status,
      rc.first_transaction_at,
      rc.total_transactions,
      rc.total_volume,
      rc.created_at
    FROM referral_conversions rc
    JOIN profiles p ON rc.referred_id = p.id
    WHERE rc.referrer_id = v_user_id
    ORDER BY rc.created_at DESC
    LIMIT 50
  ) r;
  
  RETURN json_build_object(
    'success', true,
    'stats', json_build_object(
      'total_referrals', v_stats.total_referrals,
      'active_referrals', v_stats.active_referrals,
      'pending_referrals', v_stats.pending_referrals,
      'converted_referrals', v_stats.converted_referrals,
      'total_transactions', v_stats.total_transactions,
      'total_volume', v_stats.total_volume,
      'conversion_rate', CASE WHEN v_stats.total_referrals > 0 
        THEN ROUND((v_stats.converted_referrals::numeric / v_stats.total_referrals) * 100, 1) 
        ELSE 0 END
    ),
    'referrals', COALESCE(v_result, '[]'::json)
  );
END;
$$;

-- Trigger to update referral stats when transactions complete
CREATE OR REPLACE FUNCTION public.update_referral_stats()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status = 'completed' AND (TG_OP = 'INSERT' OR OLD.status != 'completed') THEN
    UPDATE referral_conversions
    SET 
      total_transactions = total_transactions + 1,
      total_volume = total_volume + NEW.amount,
      first_transaction_at = COALESCE(first_transaction_at, NOW()),
      status = 'active',
      updated_at = NOW()
    WHERE referred_id = NEW.user_id;
  END IF;
  RETURN NEW;
END;
$$;

-- Create trigger
DROP TRIGGER IF EXISTS trigger_update_referral_stats ON transactions;
CREATE TRIGGER trigger_update_referral_stats
AFTER INSERT OR UPDATE ON transactions
FOR EACH ROW
EXECUTE FUNCTION update_referral_stats();

-- Grant execute permissions on functions
GRANT EXECUTE ON FUNCTION public.validate_promotion_code(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.use_promotion_code(TEXT, UUID) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_admin_by_slug(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.check_phone_exists(TEXT) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.get_agent_leaderboard(UUID, INT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.get_referral_analytics(UUID) TO authenticated;
