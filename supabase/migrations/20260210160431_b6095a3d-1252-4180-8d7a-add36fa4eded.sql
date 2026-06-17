-- Add can_have_sub_agents flag to profiles (defaults to false)
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS can_have_sub_agents boolean NOT NULL DEFAULT false;