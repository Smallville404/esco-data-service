-- Add enhanced product fields for full e-commerce
ALTER TABLE public.store_products 
ADD COLUMN IF NOT EXISTS subcategory text,
ADD COLUMN IF NOT EXISTS tags text[],
ADD COLUMN IF NOT EXISTS gallery_urls text[],
ADD COLUMN IF NOT EXISTS is_featured boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS is_promoted boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS has_variants boolean DEFAULT false,
ADD COLUMN IF NOT EXISTS variants jsonb DEFAULT '[]'::jsonb,
ADD COLUMN IF NOT EXISTS sku text,
ADD COLUMN IF NOT EXISTS sort_order integer DEFAULT 0;

-- Create product categories table for structured categories
CREATE TABLE IF NOT EXISTS public.product_categories (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  owner_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  name text NOT NULL,
  slug text NOT NULL,
  parent_id uuid REFERENCES public.product_categories(id) ON DELETE CASCADE,
  icon text,
  sort_order integer DEFAULT 0,
  is_active boolean DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  UNIQUE(owner_id, slug)
);

-- Enable RLS on product_categories
ALTER TABLE public.product_categories ENABLE ROW LEVEL SECURITY;

-- RLS policies for product_categories
CREATE POLICY "Anyone can view active categories"
  ON public.product_categories FOR SELECT
  USING (is_active = true);

CREATE POLICY "Owners can manage their categories"
  ON public.product_categories FOR ALL
  USING (auth.uid() = owner_id);

-- Create customer cart/wishlist table
CREATE TABLE IF NOT EXISTS public.customer_carts (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  session_id text NOT NULL,
  agent_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  items jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now()
);

-- Enable RLS on customer_carts
ALTER TABLE public.customer_carts ENABLE ROW LEVEL SECURITY;

-- Public access for customer carts (session-based)
CREATE POLICY "Anyone can manage their cart by session"
  ON public.customer_carts FOR ALL
  USING (true);

-- Add store theme preset column to profiles
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS store_theme_preset text DEFAULT 'gold_rush';

-- Create index for faster product queries
CREATE INDEX IF NOT EXISTS idx_store_products_category ON public.store_products(category);
CREATE INDEX IF NOT EXISTS idx_store_products_featured ON public.store_products(is_featured) WHERE is_featured = true;
CREATE INDEX IF NOT EXISTS idx_store_products_promoted ON public.store_products(is_promoted) WHERE is_promoted = true;
CREATE INDEX IF NOT EXISTS idx_product_categories_owner ON public.product_categories(owner_id);
CREATE INDEX IF NOT EXISTS idx_product_categories_parent ON public.product_categories(parent_id);