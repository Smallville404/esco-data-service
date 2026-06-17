-- Add public SELECT policies for data_plans and networks tables
-- These are needed for the public storefront to display data packages

-- Allow public/anonymous users to view active data plans
CREATE POLICY "Anyone can view active data plans"
  ON public.data_plans
  FOR SELECT
  USING (is_active = true);

-- Allow public/anonymous users to view active networks
CREATE POLICY "Anyone can view active networks"
  ON public.networks
  FOR SELECT
  USING (is_active = true);