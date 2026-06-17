-- Edge functions call credit_wallet_commission with the service role JWT.
-- Grant execute so RPC is callable; assert_wallet_self_or_elevated still allows service_role.
GRANT EXECUTE ON FUNCTION public.credit_wallet_commission(uuid, numeric, text) TO service_role;
