-- Add agent_approval_required field to profiles for per-admin control
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS agent_approval_required BOOLEAN DEFAULT false;