-- ============================================================
-- STOREFRONT PAYMENT INTENTS TABLE
-- This table stores checkout attempts BEFORE payment confirmation.
-- Orders are only created in storefront_orders AFTER payment is confirmed.
-- This architecture eliminates race conditions and accidental fulfillment.
-- ============================================================

-- Create payment intents table
CREATE TABLE public.storefront_payment_intents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_name TEXT,
  payer_phone TEXT NOT NULL,
  order_type TEXT NOT NULL CHECK (order_type IN ('data_bundle', 'afa', 'afa_registration')),
  product_details JSONB NOT NULL DEFAULT '{}',
  amount NUMERIC NOT NULL CHECK (amount > 0),
  payment_reference TEXT NOT NULL UNIQUE,
  moolre_transaction_id TEXT,
  payment_status TEXT NOT NULL DEFAULT 'pending' CHECK (payment_status IN ('pending', 'paid', 'failed', 'expired')),
  expires_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT (now() + interval '30 minutes'),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Add indexes for efficient lookups
CREATE INDEX idx_payment_intents_agent ON storefront_payment_intents(agent_id);
CREATE INDEX idx_payment_intents_reference ON storefront_payment_intents(payment_reference);
CREATE INDEX idx_payment_intents_status ON storefront_payment_intents(payment_status);
CREATE INDEX idx_payment_intents_expires ON storefront_payment_intents(expires_at) WHERE payment_status = 'pending';

-- Enable RLS
ALTER TABLE public.storefront_payment_intents ENABLE ROW LEVEL SECURITY;

-- RLS Policies: Public access for storefront operations (no auth required)
DROP POLICY IF EXISTS "Allow public insert for storefronts" ON storefront_payment_intents;

CREATE POLICY "Allow public insert for storefronts"
ON storefront_payment_intents FOR INSERT
WITH CHECK (true);

DROP POLICY IF EXISTS "Allow public select by reference" ON storefront_payment_intents;

CREATE POLICY "Allow public select by reference"
ON storefront_payment_intents FOR SELECT
USING (true);

-- Super admins can manage all intents
DROP POLICY IF EXISTS "Super admins can manage all payment intents" ON storefront_payment_intents;

CREATE POLICY "Super admins can manage all payment intents"
ON storefront_payment_intents FOR ALL
USING (has_role(auth.uid(), 'super_admin'::app_role))
WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

-- Agents/Admins can view their own intents
DROP POLICY IF EXISTS "Owners can view their payment intents" ON storefront_payment_intents;

CREATE POLICY "Owners can view their payment intents"
ON storefront_payment_intents FOR SELECT
USING (agent_id = auth.uid());

-- Create function for updated_at trigger
CREATE OR REPLACE FUNCTION public.set_payment_intents_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

-- Create trigger for updated_at
CREATE TRIGGER update_payment_intents_updated_at
  BEFORE UPDATE ON storefront_payment_intents
  FOR EACH ROW
  EXECUTE FUNCTION set_payment_intents_updated_at();

-- Add comment explaining the architecture
COMMENT ON TABLE storefront_payment_intents IS 'Stores checkout attempts before payment. Orders are created in storefront_orders only after payment confirmation by webhook or cron.';