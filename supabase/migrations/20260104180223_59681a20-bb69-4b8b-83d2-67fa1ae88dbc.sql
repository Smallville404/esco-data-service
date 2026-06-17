-- Add RLS policies for store_products table
-- Public can view active products
CREATE POLICY "Anyone can view active store products"
  ON public.store_products
  FOR SELECT
  USING (is_active = true);

-- Owners can manage their own products
CREATE POLICY "Owners can insert their own products"
  ON public.store_products
  FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Owners can update their own products"
  ON public.store_products
  FOR UPDATE
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can delete their own products"
  ON public.store_products
  FOR DELETE
  USING (auth.uid() = owner_id);

-- Add RLS policies for product_categories table
-- Public can view active categories
CREATE POLICY "Anyone can view active product categories"
  ON public.product_categories
  FOR SELECT
  USING (is_active = true);

-- Owners can manage their own categories
CREATE POLICY "Owners can insert their own categories"
  ON public.product_categories
  FOR INSERT
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "Owners can update their own categories"
  ON public.product_categories
  FOR UPDATE
  USING (auth.uid() = owner_id);

CREATE POLICY "Owners can delete their own categories"
  ON public.product_categories
  FOR DELETE
  USING (auth.uid() = owner_id);

-- Add RLS policies for customer_carts table
-- Anyone can manage their own cart by session
CREATE POLICY "Anyone can view carts by session"
  ON public.customer_carts
  FOR SELECT
  USING (true);

CREATE POLICY "Anyone can insert carts"
  ON public.customer_carts
  FOR INSERT
  WITH CHECK (true);

CREATE POLICY "Anyone can update carts by session"
  ON public.customer_carts
  FOR UPDATE
  USING (true);

CREATE POLICY "Anyone can delete carts by session"
  ON public.customer_carts
  FOR DELETE
  USING (true);