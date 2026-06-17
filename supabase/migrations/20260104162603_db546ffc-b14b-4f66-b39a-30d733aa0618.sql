-- Add storefront appearance columns to profiles table
ALTER TABLE public.profiles 
ADD COLUMN IF NOT EXISTS store_logo_url TEXT,
ADD COLUMN IF NOT EXISTS store_banner_url TEXT,
ADD COLUMN IF NOT EXISTS store_primary_color TEXT DEFAULT '#FBBF24',
ADD COLUMN IF NOT EXISTS store_accent_color TEXT DEFAULT '#1F2937',
ADD COLUMN IF NOT EXISTS store_description TEXT;

-- Create storage bucket for storefront assets
INSERT INTO storage.buckets (id, name, public) 
VALUES ('storefront-assets', 'storefront-assets', true)
ON CONFLICT (id) DO NOTHING;

-- Create storage policies for storefront assets
DROP POLICY IF EXISTS "Agents can upload their storefront assets" ON storage.objects;

CREATE POLICY "Agents can upload their storefront assets"
ON storage.objects FOR INSERT
WITH CHECK (
  bucket_id = 'storefront-assets' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

DROP POLICY IF EXISTS "Anyone can view storefront assets" ON storage.objects;

CREATE POLICY "Anyone can view storefront assets"
ON storage.objects FOR SELECT
USING (bucket_id = 'storefront-assets');

DROP POLICY IF EXISTS "Agents can update their storefront assets" ON storage.objects;

CREATE POLICY "Agents can update their storefront assets"
ON storage.objects FOR UPDATE
USING (
  bucket_id = 'storefront-assets' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);

DROP POLICY IF EXISTS "Agents can delete their storefront assets" ON storage.objects;

CREATE POLICY "Agents can delete their storefront assets"
ON storage.objects FOR DELETE
USING (
  bucket_id = 'storefront-assets' 
  AND auth.uid()::text = (storage.foldername(name))[1]
);