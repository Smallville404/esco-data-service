-- Branding fields on profiles
ALTER TABLE public.profiles
  ADD COLUMN IF NOT EXISTS business_logo_dark_url text,
  ADD COLUMN IF NOT EXISTS business_favicon_url text,
  ADD COLUMN IF NOT EXISTS brand_primary_color text,
  ADD COLUMN IF NOT EXISTS brand_secondary_color text,
  ADD COLUMN IF NOT EXISTS brand_font_family text,
  ADD COLUMN IF NOT EXISTS email_sender_name text,
  ADD COLUMN IF NOT EXISTS email_sender_logo_url text,
  ADD COLUMN IF NOT EXISTS powered_by_enabled boolean default true,
  ADD COLUMN IF NOT EXISTS welcome_message text,
  ADD COLUMN IF NOT EXISTS support_email text;

-- Admin announcements fields for Update Agents
ALTER TABLE public.admin_announcements
  ADD COLUMN IF NOT EXISTS announcement_type text,
  ADD COLUMN IF NOT EXISTS starts_at timestamptz,
  ADD COLUMN IF NOT EXISTS ends_at timestamptz;