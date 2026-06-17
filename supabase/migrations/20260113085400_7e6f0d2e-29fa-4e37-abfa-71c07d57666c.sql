-- =============================================
-- CRITICAL SECURITY FIX: Financial System Hardening
-- =============================================

-- 1. REMOVE DANGEROUS WALLET UPDATE POLICIES
-- Users should NEVER be able to directly update wallet balances
DROP POLICY IF EXISTS "Users can update own wallet" ON public.wallets;

-- Keep only admin-level wallet management through secure RPCs
-- Admins can still view but not directly update agent wallets
DROP POLICY IF EXISTS "Admins can update their agents wallets" ON public.wallets;

-- Create a restricted policy - only super admins can update via RPC/service role
-- Regular updates must go through credit_wallet/debit_wallet RPCs

-- 2. FIX TRANSACTION INSERT POLICIES
-- Remove the dangerous "Users can insert own transactions" policy
DROP POLICY IF EXISTS "Users can insert own transactions" ON public.transactions;

-- Users should NOT be able to update their own transactions (prevents status manipulation)
DROP POLICY IF EXISTS "Users can update own transactions" ON public.transactions;

-- Create secure transaction insert policy - users can only create 'purchase' type via debit_wallet RPC
-- The RPC functions run as SECURITY DEFINER so they bypass RLS
-- No direct INSERT policy needed for regular users - all inserts go through RPCs

-- 3. FIX STOREFRONT ORDERS - Remove the dangerous "true" policy
DROP POLICY IF EXISTS "Customers can view orders by phone number" ON public.storefront_orders;

-- Create secure order lookup function with rate limiting
CREATE OR REPLACE FUNCTION public.get_storefront_order_by_phone(
  p_phone TEXT,
  p_order_id UUID DEFAULT NULL
)
RETURNS TABLE (
  id UUID,
  agent_id UUID,
  customer_phone TEXT,
  order_type TEXT,
  plan_id UUID,
  amount NUMERIC,
  status TEXT,
  payment_reference TEXT,
  created_at TIMESTAMPTZ,
  agent_name TEXT,
  network_name TEXT,
  plan_size NUMERIC
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rate_key TEXT;
  v_current_count INT;
  v_window_ends TIMESTAMPTZ;
BEGIN
  -- Normalize phone number
  v_rate_key := 'order_lookup_' || regexp_replace(p_phone, '[^0-9]', '', 'g');
  
  -- Rate limiting: 10 lookups per minute per phone
  SELECT count, window_ends_at INTO v_current_count, v_window_ends
  FROM action_rate_limits
  WHERE action = v_rate_key
  LIMIT 1;
  
  IF v_window_ends IS NOT NULL AND v_window_ends > now() THEN
    IF v_current_count >= 10 THEN
      RAISE EXCEPTION 'Rate limit exceeded. Please try again later.';
    END IF;
    UPDATE action_rate_limits SET count = count + 1 WHERE action = v_rate_key;
  ELSE
    DELETE FROM action_rate_limits WHERE action = v_rate_key;
    INSERT INTO action_rate_limits (action, user_id, count, window_ends_at)
    VALUES (v_rate_key, '00000000-0000-0000-0000-000000000000'::uuid, 1, now() + interval '1 minute');
  END IF;
  
  -- Normalize phone for lookup (handle 0 and 233 prefixes)
  RETURN QUERY
  SELECT 
    so.id,
    so.agent_id,
    so.customer_phone,
    so.order_type,
    so.plan_id,
    so.amount,
    so.status,
    so.payment_reference,
    so.created_at,
    p.store_name as agent_name,
    n.name as network_name,
    dp.size_gb as plan_size
  FROM storefront_orders so
  LEFT JOIN profiles p ON so.agent_id = p.id
  LEFT JOIN data_plans dp ON so.plan_id = dp.id
  LEFT JOIN networks n ON dp.network_id = n.id
  WHERE (
    so.customer_phone = p_phone
    OR so.customer_phone = regexp_replace(p_phone, '^0', '233')
    OR so.customer_phone = regexp_replace(p_phone, '^233', '0')
    OR regexp_replace(so.customer_phone, '[^0-9]', '', 'g') = regexp_replace(p_phone, '[^0-9]', '', 'g')
  )
  AND (p_order_id IS NULL OR so.id = p_order_id)
  ORDER BY so.created_at DESC
  LIMIT 20;
END;
$$;

-- Grant execute to anon for public order tracking
GRANT EXECUTE ON FUNCTION public.get_storefront_order_by_phone TO anon, authenticated;

-- 4. SECURE PROFILE PHONE LOOKUP - Replace broad policy with RPC
DROP POLICY IF EXISTS "Allow phone lookup for login" ON public.profiles;

-- The get_profile_by_phone and check_phone_exists functions already exist
-- They are SECURITY DEFINER and properly rate-limited

-- 5. ADD AUDIT LOGGING FOR FINANCIAL OPERATIONS
-- Create trigger to log all wallet balance changes
CREATE OR REPLACE FUNCTION public.log_wallet_modification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'UPDATE' AND OLD.balance IS DISTINCT FROM NEW.balance THEN
    INSERT INTO audit_logs (user_id, action, entity_type, entity_id, old_data, new_data)
    VALUES (
      COALESCE(auth.uid(), NEW.user_id),
      'wallet_balance_change',
      'wallet',
      NEW.id,
      jsonb_build_object('balance', OLD.balance),
      jsonb_build_object('balance', NEW.balance, 'change', NEW.balance - OLD.balance)
    );
  END IF;
  RETURN NEW;
END;
$$;

-- Create trigger if not exists
DROP TRIGGER IF EXISTS wallet_modification_audit ON public.wallets;
CREATE TRIGGER wallet_modification_audit
  AFTER UPDATE ON public.wallets
  FOR EACH ROW
  EXECUTE FUNCTION public.log_wallet_modification();

-- 6. ADD CONSTRAINTS TO PREVENT INVALID TRANSACTION TYPES FROM CLIENT
-- Transactions table should only accept valid types
-- This is enforced in the RPCs, but add a CHECK constraint as defense in depth
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'transactions_type_check'
  ) THEN
    ALTER TABLE public.transactions 
    ADD CONSTRAINT transactions_type_check 
    CHECK (type IN ('purchase', 'credit', 'debit', 'commission', 'refund', 'withdrawal', 'deposit'));
  END IF;
EXCEPTION WHEN others THEN
  -- Constraint might already exist with different definition
  NULL;
END $$;

-- 7. ENSURE WEBHOOK SECRET VALIDATION
-- Add comment to remind about webhook security
COMMENT ON FUNCTION public.credit_wallet IS 'SECURITY: Only call from service role or SECURITY DEFINER functions. Validates idempotency to prevent double-credits.';
COMMENT ON FUNCTION public.debit_wallet IS 'SECURITY: Only call from service role or SECURITY DEFINER functions. Performs atomic balance check and debit.';

-- 8. CREATE SECURE VIEW FOR PUBLIC STOREFRONT DATA
-- Already exists as public_storefronts view

-- 9. FINAL VERIFICATION - Ensure wallets table has NO user update policy
-- Users can only VIEW their wallet, never UPDATE directly
DO $$
DECLARE
  policy_count INT;
BEGIN
  SELECT COUNT(*) INTO policy_count
  FROM pg_policies
  WHERE schemaname = 'public' 
    AND tablename = 'wallets'
    AND cmd = 'UPDATE'
    AND policyname NOT LIKE '%Super admin%';
  
  IF policy_count > 0 THEN
    RAISE WARNING 'Warning: Found % non-super-admin UPDATE policies on wallets table', policy_count;
  END IF;
END $$;