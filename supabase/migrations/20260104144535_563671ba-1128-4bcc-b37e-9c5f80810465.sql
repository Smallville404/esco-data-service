-- Add white-label branding fields to profiles table
ALTER TABLE public.profiles
ADD COLUMN IF NOT EXISTS business_name TEXT,
ADD COLUMN IF NOT EXISTS business_slug TEXT,
ADD COLUMN IF NOT EXISTS business_logo_url TEXT;

-- Create unique index on business_slug (only for non-null values)
CREATE UNIQUE INDEX IF NOT EXISTS idx_profiles_business_slug 
ON public.profiles (business_slug) 
WHERE business_slug IS NOT NULL;

-- Create index for faster slug lookups
CREATE INDEX IF NOT EXISTS idx_profiles_business_slug_lookup 
ON public.profiles (business_slug) 
WHERE business_slug IS NOT NULL AND role IN ('admin', 'super_admin');

-- Function to generate URL-friendly slug from business name
CREATE OR REPLACE FUNCTION public.generate_business_slug(name TEXT)
RETURNS TEXT
LANGUAGE plpgsql
AS $$
DECLARE
  base_slug TEXT;
  final_slug TEXT;
  counter INTEGER := 0;
BEGIN
  -- Convert to lowercase, replace spaces with hyphens, remove special chars
  base_slug := lower(regexp_replace(regexp_replace(name, '[^a-zA-Z0-9\s-]', '', 'g'), '\s+', '-', 'g'));
  base_slug := regexp_replace(base_slug, '-+', '-', 'g'); -- Remove multiple hyphens
  base_slug := trim(both '-' from base_slug); -- Trim leading/trailing hyphens
  
  final_slug := base_slug;
  
  -- Check for uniqueness and append counter if needed
  WHILE EXISTS (SELECT 1 FROM public.profiles WHERE business_slug = final_slug) LOOP
    counter := counter + 1;
    final_slug := base_slug || '-' || counter;
  END LOOP;
  
  RETURN final_slug;
END;
$$;