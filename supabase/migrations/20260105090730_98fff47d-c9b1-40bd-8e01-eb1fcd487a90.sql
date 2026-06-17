-- Add WhatsApp community link field to profiles for admins
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS whatsapp_community_link TEXT;

-- Add agent approval required setting to platform_settings
INSERT INTO public.platform_settings (key, value, description)
VALUES ('agent_approval_required', 'false', 'Require admin approval for new agent registrations')
ON CONFLICT (key) DO NOTHING;

-- Create agent_reports table for report admin feature
CREATE TABLE IF NOT EXISTS public.agent_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  agent_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  admin_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.agent_reports ENABLE ROW LEVEL SECURITY;

-- Agents can insert their own reports
DROP POLICY IF EXISTS "Agents can create their own reports" ON public.agent_reports;

CREATE POLICY "Agents can create their own reports"
ON public.agent_reports
FOR INSERT
TO authenticated
WITH CHECK (auth.uid() = agent_id);

-- Agents can view their own reports
DROP POLICY IF EXISTS "Agents can view their own reports" ON public.agent_reports;

CREATE POLICY "Agents can view their own reports"
ON public.agent_reports
FOR SELECT
TO authenticated
USING (auth.uid() = agent_id);

-- Admins can view reports addressed to them
DROP POLICY IF EXISTS "Admins can view reports addressed to them" ON public.agent_reports;

CREATE POLICY "Admins can view reports addressed to them"
ON public.agent_reports
FOR SELECT
TO authenticated
USING (auth.uid() = admin_id);

-- Admins can update reports addressed to them
DROP POLICY IF EXISTS "Admins can update reports addressed to them" ON public.agent_reports;

CREATE POLICY "Admins can update reports addressed to them"
ON public.agent_reports
FOR UPDATE
TO authenticated
USING (auth.uid() = admin_id);

-- Super admins can view all reports
DROP POLICY IF EXISTS "Super admins can view all reports" ON public.agent_reports;

CREATE POLICY "Super admins can view all reports"
ON public.agent_reports
FOR SELECT
TO authenticated
USING (public.has_role(auth.uid(), 'super_admin'));