
-- Fix the security definer view issue by dropping the view and using only the RPC function
DROP VIEW IF EXISTS public.agent_leaderboard;

-- Create a simpler materialized approach using only the RPC function
-- The get_agent_leaderboard function is already SECURITY DEFINER and handles access control
