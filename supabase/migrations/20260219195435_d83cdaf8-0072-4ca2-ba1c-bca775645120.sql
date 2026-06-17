
CREATE OR REPLACE FUNCTION public.get_commission_summaries()
 RETURNS TABLE(user_id uuid, total_storefront_commission numeric, total_agent_commission numeric, storefront_tx_count bigint, agent_tx_count bigint)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  WITH storefront_comms AS (
    SELECT t.user_id, COALESCE(SUM(t.amount), 0) AS total, COUNT(*) AS cnt
    FROM transactions t
    WHERE t.status = 'completed'
      AND (
        (t.type = 'credit' AND t.source = 'storefront')
        OR (t.type = 'commission' AND t.reference ILIKE 'SF_COMM_%')
        OR (t.type = 'credit' AND t.reference ILIKE 'SF_COMM_%')
        OR (t.type = 'credit' AND t.reference ILIKE 'SF_ADMIN_COMM_%')
        OR (t.type = 'credit' AND t.reference ILIKE 'COMM_CASCADE_%')
      )
    GROUP BY t.user_id
  ),
  agent_comms AS (
    SELECT p.parent_id AS user_id,
           COALESCE(SUM(t.commission_earned_by_parent), 0) AS total,
           COUNT(*) AS cnt
    FROM transactions t
    JOIN profiles p ON p.id = t.user_id
    WHERE t.type = 'purchase'
      AND t.commission_earned_by_parent > 0
      AND p.parent_id IS NOT NULL
    GROUP BY p.parent_id
  )
  SELECT
    pr.id AS user_id,
    COALESCE(sc.total, 0) AS total_storefront_commission,
    COALESCE(ac.total, 0) AS total_agent_commission,
    COALESCE(sc.cnt, 0) AS storefront_tx_count,
    COALESCE(ac.cnt, 0) AS agent_tx_count
  FROM profiles pr
  LEFT JOIN storefront_comms sc ON sc.user_id = pr.id
  LEFT JOIN agent_comms ac ON ac.user_id = pr.id
  WHERE pr.role IN ('admin', 'agent');
$function$
