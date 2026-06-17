
-- Fix the get_storefront_order_by_phone RPC function to work with product_details JSONB
-- The table doesn't have plan_id column - data is stored in product_details JSONB

CREATE OR REPLACE FUNCTION public.get_storefront_order_by_phone(p_phone text, p_order_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(id uuid, agent_id uuid, customer_phone text, order_type text, plan_id uuid, amount numeric, status text, payment_reference text, created_at timestamp with time zone, agent_name text, network_name text, plan_size numeric)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_rate_key TEXT;
  v_current_count INT;
  v_window_ends TIMESTAMPTZ;
BEGIN
  -- Normalize phone number
  v_rate_key := 'order_lookup_' || regexp_replace(p_phone, '[^0-9]', '', 'g');
  
  -- Rate limiting: 10 lookups per minute per phone
  BEGIN
    SELECT count, window_ends_at INTO v_current_count, v_window_ends
    FROM action_rate_limits
    WHERE action = v_rate_key
    LIMIT 1;
    
    IF v_window_ends IS NOT NULL AND v_window_ends > now() THEN
      IF v_current_count >= 10 THEN
        RAISE EXCEPTION 'Rate limit exceeded. Please try again later.';
      END IF;
      UPDATE action_rate_limits SET count = count + 1 WHERE action = v_rate_key;
    ELSE
      DELETE FROM action_rate_limits WHERE action = v_rate_key;
      INSERT INTO action_rate_limits (action, user_id, count, window_ends_at)
      VALUES (v_rate_key, '00000000-0000-0000-0000-000000000000'::uuid, 1, now() + interval '1 minute');
    END IF;
  EXCEPTION
    WHEN read_only_sql_transaction THEN
      NULL;
    WHEN OTHERS THEN
      RAISE NOTICE 'Rate limiting error: %', SQLERRM;
  END;
  
  -- Query storefront_orders using product_details JSONB for plan info
  RETURN QUERY
  SELECT 
    so.id,
    so.agent_id,
    so.customer_phone,
    so.order_type,
    -- Extract plan_id from product_details JSONB
    (so.product_details->0->'details'->>'planId')::uuid as plan_id,
    so.amount,
    so.status,
    so.payment_reference,
    so.created_at,
    p.store_name as agent_name,
    -- Extract network name from product_details
    COALESCE(
      so.product_details->0->'details'->>'networkName',
      so.product_details->0->>'network',
      'MTN'
    ) as network_name,
    -- Extract plan size from product_details
    COALESCE(
      (so.product_details->0->'details'->>'sizeGb')::numeric,
      (so.product_details->0->'details'->>'bundle_value')::numeric,
      0
    ) as plan_size
  FROM storefront_orders so
  LEFT JOIN profiles p ON so.agent_id = p.id
  WHERE (
    so.customer_phone = p_phone
    OR so.customer_phone = regexp_replace(p_phone, '^0', '233')
    OR so.customer_phone = regexp_replace(p_phone, '^233', '0')
    OR regexp_replace(so.customer_phone, '[^0-9]', '', 'g') = regexp_replace(p_phone, '[^0-9]', '', 'g')
  )
  AND (p_order_id IS NULL OR so.id = p_order_id)
  ORDER BY so.created_at DESC
  LIMIT 20;
END;
$function$;
