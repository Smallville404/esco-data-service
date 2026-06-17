-- Update streaming_products to have configurable duration (not fixed)
ALTER TABLE public.streaming_products 
ALTER COLUMN duration_days SET DEFAULT 30,
ADD CONSTRAINT duration_days_positive CHECK (duration_days > 0);

-- Add description column if needed
ALTER TABLE public.streaming_products 
ADD COLUMN IF NOT EXISTS description TEXT;