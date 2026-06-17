
-- Create the agent_leaderboard materialized view to track agent performance
CREATE MATERIALIZED VIEW IF NOT EXISTS public.agent_leaderboard AS
WITH agent_transactions AS (
  SELECT 
    p.id,
    p.full_name,
    p.avatar_url,
    p.parent_id AS admin_id,
    -- 7-day metrics
    COUNT(CASE WHEN t.created_at >= NOW() - INTERVAL '7 days' THEN 1 END) AS transactions_7d,
    COALESCE(SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '7 days' THEN t.amount END), 0) AS volume_7d,
    -- 30-day metrics
    COUNT(CASE WHEN t.created_at >= NOW() - INTERVAL '30 days' THEN 1 END) AS transactions_30d,
    COALESCE(SUM(CASE WHEN t.created_at >= NOW() - INTERVAL '30 days' THEN t.amount END), 0) AS volume_30d
  FROM profiles p
  LEFT JOIN transactions t ON t.user_id = p.id 
    AND t.status = 'completed' 
    AND t.type = 'debit'
    AND t.created_at >= NOW() - INTERVAL '30 days'
  WHERE p.role = 'agent'
    AND p.parent_id IS NOT NULL
  GROUP BY p.id, p.full_name, p.avatar_url, p.parent_id
)
SELECT 
  id,
  full_name,
  avatar_url,
  admin_id,
  transactions_7d,
  volume_7d,
  transactions_30d,
  volume_30d,
  RANK() OVER (ORDER BY volume_7d DESC) AS rank_7d,
  RANK() OVER (ORDER BY volume_30d DESC) AS rank_30d
FROM agent_transactions
WHERE transactions_30d > 0 OR transactions_7d > 0;

-- Create index for better performance
CREATE INDEX IF NOT EXISTS idx_agent_leaderboard_admin_id ON agent_leaderboard(admin_id);
CREATE INDEX IF NOT EXISTS idx_agent_leaderboard_volume_30d ON agent_leaderboard(volume_30d DESC);
CREATE INDEX IF NOT EXISTS idx_agent_leaderboard_volume_7d ON agent_leaderboard(volume_7d DESC);

-- Create a function to refresh the leaderboard (can be called periodically)
CREATE OR REPLACE FUNCTION refresh_agent_leaderboard()
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  REFRESH MATERIALIZED VIEW agent_leaderboard;
END;
$$;

-- Grant select on the materialized view to authenticated users
GRANT SELECT ON agent_leaderboard TO authenticated;
