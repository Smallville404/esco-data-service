-- Branding fields on profiles
alter table public.profiles
  add column if not exists business_logo_dark_url text,
  add column if not exists business_favicon_url text,
  add column if not exists brand_primary_color text,
  add column if not exists brand_secondary_color text,
  add column if not exists brand_font_family text,
  add column if not exists email_sender_name text,
  add column if not exists email_sender_logo_url text,
  add column if not exists powered_by_enabled boolean default true,
  add column if not exists welcome_message text,
  add column if not exists support_email text;

-- Admin announcements fields for Update Agents
alter table public.admin_announcements
  add column if not exists announcement_type text,
  add column if not exists starts_at timestamptz,
  add column if not exists ends_at timestamptz;
