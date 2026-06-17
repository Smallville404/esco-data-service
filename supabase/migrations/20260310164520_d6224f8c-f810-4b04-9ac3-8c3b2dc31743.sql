-- Backfill missing afa_orders from completed storefront AFA orders
INSERT INTO public.afa_orders (agent_id, admin_id, customer_name, customer_phone, card_id, card_type, region, occupation, amount, commission_earned, status, source, created_at)
SELECT 
  so.agent_id,
  CASE WHEN p.role IN ('admin', 'super_admin') THEN NULL ELSE p.parent_id END as admin_id,
  so.customer_name,
  so.customer_phone,
  COALESCE(
    (so.product_details->0->'details'->>'cardId'),
    (so.product_details->0->'details'->>'card_id'),
    (so.product_details->0->>'cardId'),
    'UNKNOWN'
  ) as card_id,
  COALESCE(
    (so.product_details->0->'details'->>'cardType'),
    (so.product_details->0->'details'->>'card_type'),
    (so.product_details->0->>'cardType'),
    'gha-card'
  ) as card_type,
  COALESCE(
    (so.product_details->0->'details'->>'region'),
    (so.product_details->0->>'region'),
    'Unknown'
  ) as region,
  COALESCE(
    (so.product_details->0->'details'->>'occupation'),
    (so.product_details->0->>'occupation'),
    'Unknown'
  ) as occupation,
  so.amount,
  0 as commission_earned,
  'processing' as status,
  'storefront' as source,
  so.created_at
FROM public.storefront_orders so
JOIN public.profiles p ON p.id = so.agent_id
WHERE so.order_type IN ('afa', 'afa_registration')
  AND so.payment_status = 'completed'
  AND NOT EXISTS (
    SELECT 1 FROM public.afa_orders ao 
    WHERE ao.agent_id = so.agent_id 
    AND ao.source = 'storefront'
    AND ao.created_at BETWEEN so.created_at - interval '10 minutes' AND so.created_at + interval '10 minutes'
  )