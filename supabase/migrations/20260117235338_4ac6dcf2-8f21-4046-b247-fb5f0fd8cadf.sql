-- Create tutorials table
CREATE TABLE public.tutorials (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  youtube_url TEXT NOT NULL,
  thumbnail_url TEXT,
  visibility TEXT NOT NULL DEFAULT 'both' CHECK (visibility IN ('agents', 'admins', 'both')),
  sort_order INTEGER DEFAULT 0,
  is_active BOOLEAN DEFAULT true,
  created_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.tutorials ENABLE ROW LEVEL SECURITY;

-- Super admins can do everything
DROP POLICY IF EXISTS "Super admins can manage tutorials" ON public.tutorials;

CREATE POLICY "Super admins can manage tutorials"
ON public.tutorials
FOR ALL
USING (
  EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'super_admin')
);

-- Admins can view tutorials for admins or both
DROP POLICY IF EXISTS "Admins can view their tutorials" ON public.tutorials;

CREATE POLICY "Admins can view their tutorials"
ON public.tutorials
FOR SELECT
USING (
  is_active = true 
  AND visibility IN ('admins', 'both')
  AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'admin')
);

-- Agents can view tutorials for agents or both
DROP POLICY IF EXISTS "Agents can view their tutorials" ON public.tutorials;

CREATE POLICY "Agents can view their tutorials"
ON public.tutorials
FOR SELECT
USING (
  is_active = true 
  AND visibility IN ('agents', 'both')
  AND EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role = 'agent')
);

-- Add updated_at trigger
CREATE TRIGGER update_tutorials_updated_at
BEFORE UPDATE ON public.tutorials
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();