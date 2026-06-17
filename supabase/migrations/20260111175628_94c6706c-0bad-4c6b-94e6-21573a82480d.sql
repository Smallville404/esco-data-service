-- ==============================================
-- FIX 1: Profiles RLS - Restrict PII Access
-- ==============================================

-- Drop existing policies (including ones that may already exist)
DROP POLICY IF EXISTS "Profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Public profiles are viewable by everyone" ON public.profiles;
DROP POLICY IF EXISTS "Enable read access for all users" ON public.profiles;
DROP POLICY IF EXISTS "Users can view their own profile" ON public.profiles;
DROP POLICY IF EXISTS "Admins can view their agents profiles" ON public.profiles;
DROP POLICY IF EXISTS "Super admins can view all profiles" ON public.profiles;

-- Create secure policies for profiles
-- Users can view their own profile
CREATE POLICY "Users can view their own profile"
ON public.profiles
FOR SELECT
USING (auth.uid() = id);

-- Admins can view their agents' profiles
CREATE POLICY "Admins can view their agents profiles"
ON public.profiles
FOR SELECT
USING (auth.uid() = parent_id);

-- Super admins can view all profiles (using has_role function to avoid recursion)
CREATE POLICY "Super admins can view all profiles"
ON public.profiles
FOR SELECT
USING (public.has_role(auth.uid(), 'super_admin'));

-- Public storefront access - only expose non-sensitive fields via function
CREATE OR REPLACE FUNCTION public.get_public_store_info(p_store_username TEXT)
RETURNS TABLE (
  id UUID,
  store_name TEXT,
  store_description TEXT,
  store_logo_url TEXT,
  store_banner_url TEXT,
  store_primary_color TEXT,
  store_accent_color TEXT,
  store_theme_preset TEXT,
  store_is_active BOOLEAN,
  store_support_whatsapp TEXT
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  RETURN QUERY
  SELECT 
    p.id,
    p.store_name,
    p.store_description,
    p.store_logo_url,
    p.store_banner_url,
    p.store_primary_color,
    p.store_accent_color,
    p.store_theme_preset,
    p.store_is_active,
    p.store_support_whatsapp
  FROM public.profiles p
  WHERE p.store_username = p_store_username
    AND p.store_is_active = true;
END;
$$;

-- ==============================================
-- FIX 2: Storefront Orders RLS - Protect Customer PII
-- ==============================================

-- Drop existing policies
DROP POLICY IF EXISTS "Agents can view their storefront orders" ON public.storefront_orders;
DROP POLICY IF EXISTS "Enable insert for all users" ON public.storefront_orders;
DROP POLICY IF EXISTS "Anyone can insert storefront orders" ON public.storefront_orders;
DROP POLICY IF EXISTS "Agents can view their own storefront orders" ON public.storefront_orders;
DROP POLICY IF EXISTS "Admins can view agents storefront orders" ON public.storefront_orders;
DROP POLICY IF EXISTS "Super admins can view all storefront orders" ON public.storefront_orders;
DROP POLICY IF EXISTS "Secure storefront order insert" ON public.storefront_orders;
DROP POLICY IF EXISTS "Agents can update their own storefront orders" ON public.storefront_orders;

-- Agents can only view their own storefront orders
CREATE POLICY "Agents can view their own storefront orders"
ON public.storefront_orders
FOR SELECT
USING (auth.uid() = agent_id);

-- Admins can view their agents' storefront orders
CREATE POLICY "Admins can view agents storefront orders"
ON public.storefront_orders
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.profiles agent
    WHERE agent.id = storefront_orders.agent_id
      AND agent.parent_id = auth.uid()
  )
);

-- Super admins can view all storefront orders
CREATE POLICY "Super admins can view all storefront orders"
ON public.storefront_orders
FOR SELECT
USING (public.has_role(auth.uid(), 'super_admin'));

-- Secure insert for storefront orders (validates required fields)
CREATE POLICY "Secure storefront order insert"
ON public.storefront_orders
FOR INSERT
WITH CHECK (
  customer_phone IS NOT NULL
  AND LENGTH(customer_phone) >= 10
  AND agent_id IS NOT NULL
  AND amount > 0
  AND order_type IS NOT NULL
);

-- Agents can update their own orders
CREATE POLICY "Agents can update their own storefront orders"
ON public.storefront_orders
FOR UPDATE
USING (auth.uid() = agent_id);

-- ==============================================
-- FIX 3: Add escrow table for withdrawals
-- ==============================================

CREATE TABLE IF NOT EXISTS public.withdrawal_escrow (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id),
  amount NUMERIC NOT NULL CHECK (amount > 0),
  fee NUMERIC NOT NULL DEFAULT 0,
  total_debit NUMERIC NOT NULL,
  recipient_phone TEXT NOT NULL,
  recipient_name TEXT,
  external_ref TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL DEFAULT 'locked' CHECK (status IN ('locked', 'processing', 'completed', 'failed', 'refunded')),
  moolre_transaction_id TEXT,
  moolre_response JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  processed_at TIMESTAMPTZ,
  refunded_at TIMESTAMPTZ
);

-- RLS for withdrawal_escrow
ALTER TABLE public.withdrawal_escrow ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own withdrawals" ON public.withdrawal_escrow;
DROP POLICY IF EXISTS "Super admins can view all withdrawals" ON public.withdrawal_escrow;

CREATE POLICY "Users can view their own withdrawals"
ON public.withdrawal_escrow
FOR SELECT
USING (auth.uid() = user_id);

CREATE POLICY "Super admins can view all withdrawals"
ON public.withdrawal_escrow
FOR SELECT
USING (public.has_role(auth.uid(), 'super_admin'));

-- Function to atomically lock funds for withdrawal
CREATE OR REPLACE FUNCTION public.lock_withdrawal_funds(
  p_user_id UUID,
  p_amount NUMERIC,
  p_fee NUMERIC,
  p_recipient_phone TEXT,
  p_external_ref TEXT
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_debit NUMERIC;
  v_current_balance NUMERIC;
  v_escrow_id UUID;
BEGIN
  v_total_debit := p_amount + p_fee;
  
  -- Lock the wallet row for update
  SELECT balance INTO v_current_balance
  FROM wallets
  WHERE user_id = p_user_id
  FOR UPDATE;
  
  IF v_current_balance IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Wallet not found');
  END IF;
  
  IF v_current_balance < v_total_debit THEN
    RETURN json_build_object('success', false, 'error', 'Insufficient balance');
  END IF;
  
  -- Debit wallet atomically
  UPDATE wallets
  SET balance = balance - v_total_debit,
      updated_at = now()
  WHERE user_id = p_user_id;
  
  -- Create escrow record
  INSERT INTO withdrawal_escrow (user_id, amount, fee, total_debit, recipient_phone, external_ref)
  VALUES (p_user_id, p_amount, p_fee, v_total_debit, p_recipient_phone, p_external_ref)
  RETURNING id INTO v_escrow_id;
  
  RETURN json_build_object(
    'success', true,
    'escrow_id', v_escrow_id,
    'amount', p_amount,
    'fee', p_fee,
    'total_debit', v_total_debit
  );
END;
$$;

-- Function to complete or refund escrowed withdrawal
CREATE OR REPLACE FUNCTION public.complete_withdrawal(
  p_escrow_id UUID,
  p_success BOOLEAN,
  p_moolre_transaction_id TEXT DEFAULT NULL,
  p_moolre_response JSONB DEFAULT NULL
)
RETURNS JSON
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_escrow RECORD;
BEGIN
  -- Lock escrow record
  SELECT * INTO v_escrow
  FROM withdrawal_escrow
  WHERE id = p_escrow_id
  FOR UPDATE;
  
  IF v_escrow IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Escrow not found');
  END IF;
  
  IF v_escrow.status != 'locked' AND v_escrow.status != 'processing' THEN
    RETURN json_build_object('success', false, 'error', 'Invalid escrow status');
  END IF;
  
  IF p_success THEN
    -- Mark as completed
    UPDATE withdrawal_escrow
    SET status = 'completed',
        moolre_transaction_id = p_moolre_transaction_id,
        moolre_response = p_moolre_response,
        processed_at = now()
    WHERE id = p_escrow_id;
    
    -- Create transaction record
    INSERT INTO transactions (user_id, amount, type, status, reference)
    VALUES (v_escrow.user_id, v_escrow.total_debit, 'debit', 'completed', v_escrow.external_ref);
    
    RETURN json_build_object('success', true, 'status', 'completed');
  ELSE
    -- Refund the funds
    UPDATE wallets
    SET balance = balance + v_escrow.total_debit,
        updated_at = now()
    WHERE user_id = v_escrow.user_id;
    
    UPDATE withdrawal_escrow
    SET status = 'failed',
        moolre_response = p_moolre_response,
        refunded_at = now()
    WHERE id = p_escrow_id;
    
    RETURN json_build_object('success', true, 'status', 'refunded');
  END IF;
END;
$$;

-- ==============================================
-- FIX 4: Transaction audit logging trigger
-- ==============================================

CREATE OR REPLACE FUNCTION public.log_transaction_modification()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO audit_logs (
    user_id,
    action,
    entity_type,
    entity_id,
    old_data,
    new_data
  ) VALUES (
    COALESCE(auth.uid(), NEW.user_id, OLD.user_id),
    TG_OP,
    'transactions',
    COALESCE(NEW.id, OLD.id)::text,
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN row_to_json(OLD) ELSE NULL END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN row_to_json(NEW) ELSE NULL END
  );
  RETURN COALESCE(NEW, OLD);
END;
$$;

DROP TRIGGER IF EXISTS trg_log_transaction_modification ON public.transactions;
CREATE TRIGGER trg_log_transaction_modification
AFTER INSERT OR UPDATE OR DELETE ON public.transactions
FOR EACH ROW EXECUTE FUNCTION public.log_transaction_modification();

-- ==============================================
-- FIX 5: Hash 2FA backup codes function
-- ==============================================

CREATE OR REPLACE FUNCTION public.hash_backup_codes(p_codes TEXT[])
RETURNS TEXT[]
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hashed TEXT[];
  v_code TEXT;
BEGIN
  v_hashed := ARRAY[]::TEXT[];
  FOREACH v_code IN ARRAY p_codes
  LOOP
    v_hashed := array_append(v_hashed, encode(extensions.digest(v_code, 'sha256'), 'hex'));
  END LOOP;
  RETURN v_hashed;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_backup_code(p_user_id UUID, p_code TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_hashed_code TEXT;
  v_backup_codes TEXT[];
  v_new_codes TEXT[];
  v_found BOOLEAN := false;
  v_code TEXT;
BEGIN
  v_hashed_code := encode(extensions.digest(p_code, 'sha256'), 'hex');
  
  SELECT backup_codes INTO v_backup_codes
  FROM user_2fa_settings
  WHERE user_id = p_user_id;
  
  IF v_backup_codes IS NULL THEN
    RETURN false;
  END IF;
  
  v_new_codes := ARRAY[]::TEXT[];
  FOREACH v_code IN ARRAY v_backup_codes
  LOOP
    IF v_code = v_hashed_code AND NOT v_found THEN
      v_found := true;
      -- Don't add to new codes (consume the code)
    ELSE
      v_new_codes := array_append(v_new_codes, v_code);
    END IF;
  END LOOP;
  
  IF v_found THEN
    UPDATE user_2fa_settings
    SET backup_codes = v_new_codes,
        last_verified_at = now()
    WHERE user_id = p_user_id;
  END IF;
  
  RETURN v_found;
END;
$$;