-- Create platform settings table for super admin configurations
CREATE TABLE public.platform_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  key text UNIQUE NOT NULL,
  value jsonb NOT NULL DEFAULT '{}',
  description text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.platform_settings ENABLE ROW LEVEL SECURITY;

-- Only super admins can view settings
DROP POLICY IF EXISTS "Super admins can view settings" ON public.platform_settings;

CREATE POLICY "Super admins can view settings"
ON public.platform_settings
FOR SELECT
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'super_admin'
  )
);

-- Only super admins can modify settings
DROP POLICY IF EXISTS "Super admins can modify settings" ON public.platform_settings;

CREATE POLICY "Super admins can modify settings"
ON public.platform_settings
FOR ALL
TO authenticated
USING (
  EXISTS (
    SELECT 1 FROM public.user_roles
    WHERE user_id = auth.uid() AND role = 'super_admin'
  )
);

-- Insert default admin approval setting (enabled by default)
INSERT INTO public.platform_settings (key, value, description)
VALUES ('admin_approval_required', 'true', 'When enabled, new admin accounts require super admin approval before they can access the platform');

-- Create trigger for updated_at
CREATE TRIGGER update_platform_settings_updated_at
BEFORE UPDATE ON public.platform_settings
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();