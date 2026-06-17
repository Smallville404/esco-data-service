-- Create an optimized function to get all order status counts in ONE query
CREATE OR REPLACE FUNCTION public.get_order_status_counts(
  p_date_from TIMESTAMP WITH TIME ZONE DEFAULT NULL,
  p_date_to TIMESTAMP WITH TIME ZONE DEFAULT NULL
)
RETURNS TABLE (
  status TEXT,
  count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 
    t.status::TEXT,
    COUNT(*)::BIGINT
  FROM transactions t
  WHERE t.type = 'purchase'
    AND t.plan_id IS NOT NULL
    AND t.trashed_at IS NULL
    AND (p_date_from IS NULL OR t.created_at >= p_date_from)
    AND (p_date_to IS NULL OR t.created_at <= p_date_to)
  GROUP BY t.status;
$$;