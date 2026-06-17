
-- Revoke direct API access to the materialized view and only allow access via the RPC function
REVOKE ALL ON agent_leaderboard FROM anon, authenticated;

-- Grant only to service_role (for RPC function which uses SECURITY DEFINER)
GRANT SELECT ON agent_leaderboard TO service_role;
