-- Edge functions credit wallets via service_role PostgREST (claims in request.jwt.claims JSON).

CREATE OR REPLACE FUNCTION public.is_service_role_context()
RETURNS boolean
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT COALESCE(
    NULLIF(current_setting('request.jwt.claim.role', true), ''),
    NULLIF(current_setting('request.jwt.claims', true), '')::jsonb ->> 'role',
    auth.jwt() ->> 'role',
    ''
  ) = 'service_role';
$$;

GRANT EXECUTE ON FUNCTION public.is_service_role_context() TO service_role;

GRANT EXECUTE ON FUNCTION public.credit_wallet(uuid, numeric, text, text, text, uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.credit_wallet_commission(uuid, numeric, text) TO service_role;
