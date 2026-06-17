-- Edge functions call wallet RPCs with the service_role JWT via PostgREST.
-- PostgREST exposes claims as request.jwt.claims (JSON), not request.jwt.claim.role.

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

-- Edge functions must be able to call this RPC (service_role bypasses assert via is_service_role_context).
GRANT EXECUTE ON FUNCTION public.credit_wallet_commission(uuid, numeric, text) TO service_role;
