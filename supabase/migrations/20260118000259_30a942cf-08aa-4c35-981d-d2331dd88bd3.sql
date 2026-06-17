-- Create storage bucket for tutorial thumbnails
INSERT INTO storage.buckets (id, name, public)
VALUES ('tutorial-thumbnails', 'tutorial-thumbnails', true)
ON CONFLICT (id) DO NOTHING;

-- Allow authenticated users to upload thumbnails (super_admin only via RLS)
DROP POLICY IF EXISTS "Super admins can upload thumbnails" ON storage.objects;

CREATE POLICY "Super admins can upload thumbnails"
ON storage.objects FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'tutorial-thumbnails' AND
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin')
);

-- Allow public read access to thumbnails
DROP POLICY IF EXISTS "Public can view thumbnails" ON storage.objects;

CREATE POLICY "Public can view thumbnails"
ON storage.objects FOR SELECT
TO public
USING (bucket_id = 'tutorial-thumbnails');

-- Allow super admins to delete thumbnails
DROP POLICY IF EXISTS "Super admins can delete thumbnails" ON storage.objects;

CREATE POLICY "Super admins can delete thumbnails"
ON storage.objects FOR DELETE
TO authenticated
USING (
  bucket_id = 'tutorial-thumbnails' AND
  EXISTS (SELECT 1 FROM public.profiles WHERE id = auth.uid() AND role = 'super_admin')
);