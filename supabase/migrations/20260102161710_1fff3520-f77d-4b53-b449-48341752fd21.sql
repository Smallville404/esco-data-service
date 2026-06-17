-- Create afa_orders table for tracking AFA registration orders
CREATE TABLE public.afa_orders (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agent_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  region TEXT NOT NULL,
  occupation TEXT NOT NULL,
  card_type TEXT NOT NULL,
  card_id TEXT NOT NULL,
  amount NUMERIC NOT NULL,
  commission_earned NUMERIC DEFAULT 0,
  admin_id UUID REFERENCES auth.users(id),
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.afa_orders ENABLE ROW LEVEL SECURITY;

-- Create policies
DROP POLICY IF EXISTS "Agents can view their own AFA orders" ON public.afa_orders;

CREATE POLICY "Agents can view their own AFA orders" 
ON public.afa_orders 
FOR SELECT 
USING (agent_id = auth.uid());

DROP POLICY IF EXISTS "Agents can create their own AFA orders" ON public.afa_orders;

CREATE POLICY "Agents can create their own AFA orders" 
ON public.afa_orders 
FOR INSERT 
WITH CHECK (agent_id = auth.uid());

DROP POLICY IF EXISTS "Admins can view their agents AFA orders" ON public.afa_orders;

CREATE POLICY "Admins can view their agents AFA orders" 
ON public.afa_orders 
FOR SELECT 
USING (
  admin_id = auth.uid() OR 
  EXISTS (SELECT 1 FROM profiles WHERE profiles.id = afa_orders.agent_id AND profiles.parent_id = auth.uid())
);

DROP POLICY IF EXISTS "Admins can update their agents AFA orders" ON public.afa_orders;

CREATE POLICY "Admins can update their agents AFA orders" 
ON public.afa_orders 
FOR UPDATE 
USING (
  admin_id = auth.uid() OR 
  EXISTS (SELECT 1 FROM profiles WHERE profiles.id = afa_orders.agent_id AND profiles.parent_id = auth.uid())
);

DROP POLICY IF EXISTS "Super admins can view all AFA orders" ON public.afa_orders;

CREATE POLICY "Super admins can view all AFA orders" 
ON public.afa_orders 
FOR SELECT 
USING (has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Super admins can update all AFA orders" ON public.afa_orders;

CREATE POLICY "Super admins can update all AFA orders" 
ON public.afa_orders 
FOR UPDATE 
USING (has_role(auth.uid(), 'super_admin'));

-- Create trigger for automatic timestamp updates
CREATE TRIGGER update_afa_orders_updated_at
BEFORE UPDATE ON public.afa_orders
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Enable realtime for afa_orders table
ALTER PUBLICATION supabase_realtime ADD TABLE public.afa_orders;

-- Add unique constraint for agent_pricing to support upsert
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'agent_pricing_unique_admin_plan_tier'
  ) THEN
    ALTER TABLE public.agent_pricing ADD CONSTRAINT agent_pricing_unique_admin_plan_tier UNIQUE (admin_id, plan_id, pricing_tier);
  END IF;
END $$;