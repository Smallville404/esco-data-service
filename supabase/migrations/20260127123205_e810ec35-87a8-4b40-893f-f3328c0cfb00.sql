
-- Fix the RPC to calculate rank within the admin's own agents, not global rank
CREATE OR REPLACE FUNCTION public.get_agent_leaderboard(p_admin_id uuid DEFAULT NULL::uuid, p_limit integer DEFAULT 10, p_period text DEFAULT '30d'::text)
 RETURNS json
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_result JSON;
  v_user_role TEXT;
  v_user_id UUID;
  v_filter_admin_id UUID;
BEGIN
  v_user_id := auth.uid();
  
  -- Get current user's role
  SELECT role INTO v_user_role FROM profiles WHERE id = v_user_id;
  
  -- Only authenticated users can see leaderboard
  IF v_user_id IS NULL THEN
    RETURN json_build_object('success', false, 'error', 'Authentication required');
  END IF;
  
  -- Determine which admin's agents to show
  IF v_user_role = 'super_admin' THEN
    v_filter_admin_id := p_admin_id; -- Can be NULL (all) or specific admin
  ELSIF v_user_role = 'admin' THEN
    v_filter_admin_id := v_user_id; -- Only their own agents
  ELSE
    -- Agents see their admin's agents
    SELECT parent_id INTO v_filter_admin_id FROM profiles WHERE id = v_user_id;
  END IF;
  
  -- Query with dynamic ranking within the filtered set
  SELECT json_agg(row_to_json(ranked.*))
  INTO v_result
  FROM (
    SELECT 
      id, 
      full_name, 
      avatar_url, 
      admin_id,
      CASE WHEN p_period = '7d' THEN transactions_7d ELSE transactions_30d END as transactions,
      CASE WHEN p_period = '7d' THEN volume_7d ELSE volume_30d END as volume,
      ROW_NUMBER() OVER (
        ORDER BY CASE WHEN p_period = '7d' THEN volume_7d ELSE volume_30d END DESC
      )::integer as rank
    FROM agent_leaderboard
    WHERE (v_filter_admin_id IS NULL OR admin_id = v_filter_admin_id)
    ORDER BY CASE WHEN p_period = '7d' THEN volume_7d ELSE volume_30d END DESC
    LIMIT p_limit
  ) ranked;
  
  RETURN json_build_object('success', true, 'data', COALESCE(v_result, '[]'::json));
END;
$function$;
