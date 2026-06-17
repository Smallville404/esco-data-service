
-- Drop and recreate the materialized view to include 'purchase' transactions
DROP MATERIALIZED VIEW IF EXISTS public.agent_leaderboard;

CREATE MATERIALIZED VIEW public.agent_leaderboard AS
SELECT 
  p.id,
  p.full_name,
  p.avatar_url,
  p.parent_id AS admin_id,
  COUNT(CASE WHEN t.created_at >= NOW() - INTERVAL '7 days' THEN 1 END) AS transactions_7d,
  COALESCE(SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '7 days' THEN t.amount END), 0) AS volume_7d,
  COUNT(CASE WHEN t.created_at >= NOW() - INTERVAL '30 days' THEN 1 END) AS transactions_30d,
  COALESCE(SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '30 days' THEN t.amount END), 0) AS volume_30d,
  RANK() OVER (ORDER BY COALESCE(SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '7 days' THEN t.amount END), 0) DESC) AS rank_7d,
  RANK() OVER (ORDER BY COALESCE(SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '30 days' THEN t.amount END), 0) DESC) AS rank_30d
FROM profiles p
LEFT JOIN transactions t ON t.user_id = p.id 
  AND t.status = 'completed' 
  AND t.type = 'purchase'
WHERE p.role = 'agent' 
  AND p.parent_id IS NOT NULL
GROUP BY p.id, p.full_name, p.avatar_url, p.parent_id;

-- Recreate indexes for performance
CREATE INDEX IF NOT EXISTS idx_agent_leaderboard_admin_id ON agent_leaderboard(admin_id);
CREATE INDEX IF NOT EXISTS idx_agent_leaderboard_volume_7d ON agent_leaderboard(volume_7d DESC);
CREATE INDEX IF NOT EXISTS idx_agent_leaderboard_volume_30d ON agent_leaderboard(volume_30d DESC);

-- Revoke direct API access, only allow via RPC
REVOKE ALL ON agent_leaderboard FROM anon, authenticated;
GRANT SELECT ON agent_leaderboard TO service_role;
