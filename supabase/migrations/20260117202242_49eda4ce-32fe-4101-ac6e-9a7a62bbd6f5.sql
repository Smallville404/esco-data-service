
-- Add commission_balance column to wallets table
ALTER TABLE public.wallets ADD COLUMN IF NOT EXISTS commission_balance numeric DEFAULT 0;

-- Update credit_wallet_commission to credit to commission_balance instead of balance
CREATE OR REPLACE FUNCTION public.credit_wallet_commission(p_user_id uuid, p_amount numeric, p_reference text DEFAULT NULL::text, p_description text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  current_commission_balance numeric;
  new_commission_balance numeric;
  inserted_count int;
  final_description text;
BEGIN
  -- Lock the wallet row for update and get current commission balance
  SELECT COALESCE(commission_balance, 0) INTO current_commission_balance 
  FROM wallets 
  WHERE user_id = p_user_id 
  FOR UPDATE;

  IF current_commission_balance IS NULL THEN
    RAISE EXCEPTION 'Wallet not found';
  END IF;

  new_commission_balance := current_commission_balance + p_amount;
  
  -- Use provided description or generate from reference
  final_description := COALESCE(
    p_description,
    CASE 
      WHEN p_reference ILIKE '%SF_ADMIN_COMM%' THEN 'Admin commission from agent storefront sale - ' || p_reference
      WHEN p_reference ILIKE '%SF_COMM%' THEN 'Commission earned from storefront sale - ' || p_reference
      WHEN p_reference ILIKE '%COMM_%' THEN 'Commission earned from agent sale - ' || p_reference
      ELSE 'Commission earned - ' || COALESCE(p_reference, 'Transaction commission')
    END
  );

  -- Insert transaction with ON CONFLICT to prevent duplicates
  WITH inserted AS (
    INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
    VALUES (p_user_id, p_amount, 'commission', 'completed', p_reference, final_description, current_commission_balance, new_commission_balance)
    ON CONFLICT DO NOTHING
    RETURNING 1
  )
  SELECT COUNT(*) INTO inserted_count FROM inserted;

  -- Only update balance if transaction was inserted (not a duplicate)
  IF inserted_count = 0 THEN
    RETURN;
  END IF;

  -- Update commission_balance NOT main balance
  UPDATE wallets
  SET commission_balance = new_commission_balance
  WHERE user_id = p_user_id;
END;
$function$;

-- Create index on commission_balance for efficient queries
CREATE INDEX IF NOT EXISTS idx_wallets_commission_balance ON public.wallets(commission_balance);
