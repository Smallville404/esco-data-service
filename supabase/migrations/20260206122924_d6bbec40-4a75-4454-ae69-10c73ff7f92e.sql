-- Drop the outdated 7-argument version of debit_wallet (for orders)
-- Keep the 9-argument version which includes p_source and p_initiated_by
-- Keep the 6-argument version which is for general wallet operations (not for data orders)

DROP FUNCTION IF EXISTS public.debit_wallet(uuid, numeric, text, uuid, text, numeric, text);