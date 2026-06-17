-- Create streaming services products table
CREATE TABLE public.streaming_products (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  type TEXT NOT NULL, -- 'spotify', 'netflix', etc.
  duration_days INTEGER NOT NULL DEFAULT 30,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create streaming products pricing table (admin sets fixed prices)
CREATE TABLE public.streaming_product_pricing (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  product_id UUID REFERENCES public.streaming_products(id) ON DELETE CASCADE NOT NULL,
  admin_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  price NUMERIC(10,2) NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(product_id, admin_id)
);

-- Create results checker products table
CREATE TABLE public.results_checker_products (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  exam_type TEXT NOT NULL, -- 'wassce', 'bece'
  year INTEGER,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create results checker pricing table
CREATE TABLE public.results_checker_pricing (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  product_id UUID REFERENCES public.results_checker_products(id) ON DELETE CASCADE NOT NULL,
  admin_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  price NUMERIC(10,2) NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  UNIQUE(product_id, admin_id)
);

-- Create AFA registration pricing table (super admin manages)
CREATE TABLE public.afa_pricing (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  base_price NUMERIC(10,2) NOT NULL,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create store products table (for agent e-commerce)
CREATE TABLE public.store_products (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE NOT NULL,
  name TEXT NOT NULL,
  description TEXT,
  price NUMERIC(10,2) NOT NULL,
  image_url TEXT,
  category TEXT,
  stock_quantity INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS on all tables
ALTER TABLE public.streaming_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.streaming_product_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.results_checker_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.results_checker_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.afa_pricing ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_products ENABLE ROW LEVEL SECURITY;

-- RLS for streaming_products (super_admin can manage, everyone can view)
DROP POLICY IF EXISTS "Super admins can manage streaming products" ON public.streaming_products;

CREATE POLICY "Super admins can manage streaming products"
ON public.streaming_products FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Everyone can view streaming products" ON public.streaming_products;

CREATE POLICY "Everyone can view streaming products"
ON public.streaming_products FOR SELECT
TO authenticated
USING (true);

-- RLS for streaming_product_pricing (admins manage their own pricing)
DROP POLICY IF EXISTS "Admins can manage their streaming pricing" ON public.streaming_product_pricing;

CREATE POLICY "Admins can manage their streaming pricing"
ON public.streaming_product_pricing FOR ALL
TO authenticated
USING (admin_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (admin_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Agents can view their admin's streaming pricing" ON public.streaming_product_pricing;

CREATE POLICY "Agents can view their admin's streaming pricing"
ON public.streaming_product_pricing FOR SELECT
TO authenticated
USING (
  admin_id IN (
    SELECT parent_id FROM public.profiles WHERE id = auth.uid()
  ) OR admin_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin')
);

-- RLS for results_checker_products
DROP POLICY IF EXISTS "Super admins can manage results checker products" ON public.results_checker_products;

CREATE POLICY "Super admins can manage results checker products"
ON public.results_checker_products FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Everyone can view results checker products" ON public.results_checker_products;

CREATE POLICY "Everyone can view results checker products"
ON public.results_checker_products FOR SELECT
TO authenticated
USING (true);

-- RLS for results_checker_pricing
DROP POLICY IF EXISTS "Admins can manage their results pricing" ON public.results_checker_pricing;

CREATE POLICY "Admins can manage their results pricing"
ON public.results_checker_pricing FOR ALL
TO authenticated
USING (admin_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (admin_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Agents can view their admin's results pricing" ON public.results_checker_pricing;

CREATE POLICY "Agents can view their admin's results pricing"
ON public.results_checker_pricing FOR SELECT
TO authenticated
USING (
  admin_id IN (
    SELECT parent_id FROM public.profiles WHERE id = auth.uid()
  ) OR admin_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin')
);

-- RLS for afa_pricing (super admin manages)
DROP POLICY IF EXISTS "Super admins can manage AFA pricing" ON public.afa_pricing;

CREATE POLICY "Super admins can manage AFA pricing"
ON public.afa_pricing FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Everyone can view AFA pricing" ON public.afa_pricing;

CREATE POLICY "Everyone can view AFA pricing"
ON public.afa_pricing FOR SELECT
TO authenticated
USING (true);

-- RLS for store_products (owners can manage their own, everyone can view active products)
DROP POLICY IF EXISTS "Owners can manage their store products" ON public.store_products;

CREATE POLICY "Owners can manage their store products"
ON public.store_products FOR ALL
TO authenticated
USING (owner_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'))
WITH CHECK (owner_id = auth.uid() OR public.has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Everyone can view active store products" ON public.store_products;

CREATE POLICY "Everyone can view active store products"
ON public.store_products FOR SELECT
TO authenticated
USING (is_active = true OR owner_id = auth.uid());

-- Create triggers for updated_at
CREATE TRIGGER update_streaming_products_updated_at
  BEFORE UPDATE ON public.streaming_products
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_streaming_product_pricing_updated_at
  BEFORE UPDATE ON public.streaming_product_pricing
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_results_checker_products_updated_at
  BEFORE UPDATE ON public.results_checker_products
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_results_checker_pricing_updated_at
  BEFORE UPDATE ON public.results_checker_pricing
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_afa_pricing_updated_at
  BEFORE UPDATE ON public.afa_pricing
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

CREATE TRIGGER update_store_products_updated_at
  BEFORE UPDATE ON public.store_products
  FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

-- Insert default streaming products
INSERT INTO public.streaming_products (name, description, type, duration_days) VALUES
('Spotify Premium 1 Month', 'Spotify Premium subscription for 30 days', 'spotify', 30),
('Spotify Premium 3 Months', 'Spotify Premium subscription for 90 days', 'spotify', 90),
('Netflix Basic 1 Month', 'Netflix Basic plan for 30 days', 'netflix', 30),
('Netflix Standard 1 Month', 'Netflix Standard plan for 30 days', 'netflix', 30),
('Netflix Premium 1 Month', 'Netflix Premium plan for 30 days', 'netflix', 30);

-- Insert default results checker products
INSERT INTO public.results_checker_products (name, exam_type, year) VALUES
('WASSCE Results Checker', 'wassce', NULL),
('BECE Results Checker', 'bece', NULL);

-- Insert default AFA pricing
INSERT INTO public.afa_pricing (base_price) VALUES (5.00);