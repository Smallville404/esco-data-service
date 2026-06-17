-- Add store_username to profiles for custom store URLs
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS store_username text UNIQUE;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS store_name text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS store_support_whatsapp text;
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS store_is_active boolean DEFAULT true;

-- Create admin promotion codes table (codes that make signups become admins)
CREATE TABLE public.admin_promotion_codes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text UNIQUE NOT NULL,
  created_by uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  max_uses integer DEFAULT 1,
  uses_count integer DEFAULT 0,
  is_active boolean DEFAULT true,
  expires_at timestamp with time zone,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Create agent store pricing (agent's custom prices for storefront)
CREATE TABLE public.agent_store_pricing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  plan_id uuid REFERENCES public.data_plans(id) ON DELETE CASCADE NOT NULL,
  price numeric NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  UNIQUE(agent_id, plan_id)
);

-- Create agent stock settings (for storefront)
CREATE TABLE public.agent_store_stock (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  network_id uuid REFERENCES public.networks(id) ON DELETE CASCADE NOT NULL,
  is_out_of_stock boolean DEFAULT false,
  UNIQUE(agent_id, network_id)
);

-- Create storefront orders table
CREATE TABLE public.storefront_orders (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  customer_phone text NOT NULL,
  customer_name text,
  order_type text NOT NULL, -- 'data_bundle', 'afa', 'streaming', 'product'
  product_details jsonb NOT NULL,
  amount numeric NOT NULL,
  status text DEFAULT 'pending', -- pending, processing, completed, failed, refunded
  payment_reference text,
  payment_status text DEFAULT 'pending', -- pending, paid, failed
  moolre_transaction_id text,
  notes text,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Create agent AFA pricing
CREATE TABLE public.agent_afa_pricing (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id uuid REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  price numeric NOT NULL,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now(),
  UNIQUE(agent_id)
);

-- Enable RLS
ALTER TABLE public.admin_promotion_codes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_store_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_store_stock ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.storefront_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_afa_pricing ENABLE ROW LEVEL SECURITY;

-- RLS Policies for admin_promotion_codes
DROP POLICY IF EXISTS "Super admins can manage promotion codes" ON public.admin_promotion_codes;

CREATE POLICY "Super admins can manage promotion codes"
ON public.admin_promotion_codes FOR ALL
USING (has_role(auth.uid(), 'super_admin'))
WITH CHECK (has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Anyone can view active promotion codes for validation" ON public.admin_promotion_codes;

CREATE POLICY "Anyone can view active promotion codes for validation"
ON public.admin_promotion_codes FOR SELECT
USING (is_active = true AND (expires_at IS NULL OR expires_at > now()));

-- RLS Policies for agent_store_pricing
DROP POLICY IF EXISTS "Agents can manage their own store pricing" ON public.agent_store_pricing;

CREATE POLICY "Agents can manage their own store pricing"
ON public.agent_store_pricing FOR ALL
USING (agent_id = auth.uid())
WITH CHECK (agent_id = auth.uid());

DROP POLICY IF EXISTS "Anyone can view agent store pricing for storefront" ON public.agent_store_pricing;

CREATE POLICY "Anyone can view agent store pricing for storefront"
ON public.agent_store_pricing FOR SELECT
USING (is_active = true);

-- RLS Policies for agent_store_stock
DROP POLICY IF EXISTS "Agents can manage their store stock" ON public.agent_store_stock;

CREATE POLICY "Agents can manage their store stock"
ON public.agent_store_stock FOR ALL
USING (agent_id = auth.uid())
WITH CHECK (agent_id = auth.uid());

DROP POLICY IF EXISTS "Anyone can view agent store stock" ON public.agent_store_stock;

CREATE POLICY "Anyone can view agent store stock"
ON public.agent_store_stock FOR SELECT
USING (true);

-- RLS Policies for storefront_orders
DROP POLICY IF EXISTS "Agents can view their storefront orders" ON public.storefront_orders;

CREATE POLICY "Agents can view their storefront orders"
ON public.storefront_orders FOR SELECT
USING (agent_id = auth.uid());

DROP POLICY IF EXISTS "Agents can update their storefront orders" ON public.storefront_orders;

CREATE POLICY "Agents can update their storefront orders"
ON public.storefront_orders FOR UPDATE
USING (agent_id = auth.uid());

DROP POLICY IF EXISTS "Anyone can create storefront orders (customers)" ON public.storefront_orders;

CREATE POLICY "Anyone can create storefront orders (customers)"
ON public.storefront_orders FOR INSERT
WITH CHECK (true);

DROP POLICY IF EXISTS "Super admins can view all storefront orders" ON public.storefront_orders;

CREATE POLICY "Super admins can view all storefront orders"
ON public.storefront_orders FOR SELECT
USING (has_role(auth.uid(), 'super_admin'));

-- RLS Policies for agent_afa_pricing
DROP POLICY IF EXISTS "Agents can manage their AFA pricing" ON public.agent_afa_pricing;

CREATE POLICY "Agents can manage their AFA pricing"
ON public.agent_afa_pricing FOR ALL
USING (agent_id = auth.uid())
WITH CHECK (agent_id = auth.uid());

DROP POLICY IF EXISTS "Anyone can view agent AFA pricing" ON public.agent_afa_pricing;

CREATE POLICY "Anyone can view agent AFA pricing"
ON public.agent_afa_pricing FOR SELECT
USING (is_active = true);

-- Enable realtime for orders
ALTER PUBLICATION supabase_realtime ADD TABLE public.storefront_orders;

-- Create trigger for updated_at
CREATE TRIGGER update_admin_promotion_codes_updated_at
BEFORE UPDATE ON public.admin_promotion_codes
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_agent_store_pricing_updated_at
BEFORE UPDATE ON public.agent_store_pricing
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_storefront_orders_updated_at
BEFORE UPDATE ON public.storefront_orders
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_agent_afa_pricing_updated_at
BEFORE UPDATE ON public.agent_afa_pricing
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();