-- Grant insert permission to anon role on storefront_orders
GRANT INSERT ON public.storefront_orders TO anon;
GRANT SELECT ON public.storefront_orders TO anon;

-- Also need to grant usage on the schema and sequence
GRANT USAGE ON SCHEMA public TO anon;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO anon;