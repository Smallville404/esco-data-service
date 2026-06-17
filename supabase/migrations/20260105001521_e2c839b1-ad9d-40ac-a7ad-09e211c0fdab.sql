-- =====================================================
-- STREAMING SERVICES SUBSCRIPTION MODULE - FULL SCHEMA
-- =====================================================

-- 1. Add new columns to streaming_products table
ALTER TABLE public.streaming_products
ADD COLUMN IF NOT EXISTS thumbnail_url text,
ADD COLUMN IF NOT EXISTS is_active boolean DEFAULT true;

-- 2. Create streaming_subscriptions table for tracking agent subscription requests
CREATE TABLE public.streaming_subscriptions (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  product_id uuid NOT NULL REFERENCES public.streaming_products(id) ON DELETE RESTRICT,
  admin_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  
  -- Pricing at time of request (snapshot)
  price_at_request numeric NOT NULL,
  
  -- Request status: pending_approval, approved, rejected
  request_status text NOT NULL DEFAULT 'pending_approval',
  request_created_at timestamptz NOT NULL DEFAULT now(),
  
  -- Approval/rejection details
  approved_at timestamptz,
  approved_by uuid REFERENCES public.profiles(id),
  rejected_at timestamptz,
  rejected_by uuid REFERENCES public.profiles(id),
  rejection_reason text,
  
  -- Subscription details (populated on approval)
  subscription_status text DEFAULT 'pending', -- pending, active, expired, cancelled
  start_date timestamptz,
  expiry_date timestamptz,
  
  -- Audit
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Add indexes for efficient queries
CREATE INDEX idx_streaming_subscriptions_agent ON public.streaming_subscriptions(agent_id);
CREATE INDEX idx_streaming_subscriptions_admin ON public.streaming_subscriptions(admin_id);
CREATE INDEX idx_streaming_subscriptions_product ON public.streaming_subscriptions(product_id);
CREATE INDEX idx_streaming_subscriptions_status ON public.streaming_subscriptions(subscription_status);
CREATE INDEX idx_streaming_subscriptions_expiry ON public.streaming_subscriptions(expiry_date);

-- 4. Enable RLS
ALTER TABLE public.streaming_subscriptions ENABLE ROW LEVEL SECURITY;

-- 5. RLS Policies for streaming_subscriptions

-- Agents can view their own subscriptions
DROP POLICY IF EXISTS "Agents can view own subscriptions" ON public.streaming_subscriptions;

CREATE POLICY "Agents can view own subscriptions"
ON public.streaming_subscriptions
FOR SELECT
USING (
  auth.uid() = agent_id
);

-- Agents can create subscription requests
DROP POLICY IF EXISTS "Agents can create subscription requests" ON public.streaming_subscriptions;

CREATE POLICY "Agents can create subscription requests"
ON public.streaming_subscriptions
FOR INSERT
WITH CHECK (
  auth.uid() = agent_id
);

-- Admins can view subscriptions of their agents
DROP POLICY IF EXISTS "Admins can view agent subscriptions" ON public.streaming_subscriptions;

CREATE POLICY "Admins can view agent subscriptions"
ON public.streaming_subscriptions
FOR SELECT
USING (
  auth.uid() = admin_id OR
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin')
);

-- Admins can update subscriptions (approve/reject)
DROP POLICY IF EXISTS "Admins can update agent subscriptions" ON public.streaming_subscriptions;

CREATE POLICY "Admins can update agent subscriptions"
ON public.streaming_subscriptions
FOR UPDATE
USING (
  auth.uid() = admin_id OR
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin')
);

-- Super admins can view all subscriptions
DROP POLICY IF EXISTS "Super admins can view all subscriptions" ON public.streaming_subscriptions;

CREATE POLICY "Super admins can view all subscriptions"
ON public.streaming_subscriptions
FOR SELECT
USING (
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin')
);

-- 6. Trigger for updated_at
CREATE TRIGGER update_streaming_subscriptions_updated_at
BEFORE UPDATE ON public.streaming_subscriptions
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- 7. Function to expire subscriptions automatically
CREATE OR REPLACE FUNCTION public.expire_streaming_subscriptions()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
BEGIN
  UPDATE public.streaming_subscriptions
  SET subscription_status = 'expired',
      updated_at = now()
  WHERE subscription_status = 'active'
    AND expiry_date IS NOT NULL
    AND expiry_date < now();
END;
$$;

-- 8. Enable realtime for streaming_subscriptions
ALTER PUBLICATION supabase_realtime ADD TABLE public.streaming_subscriptions;