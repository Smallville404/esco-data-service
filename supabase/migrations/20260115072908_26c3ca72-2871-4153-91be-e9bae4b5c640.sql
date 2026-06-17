-- First drop the existing functions to avoid signature conflicts
DROP FUNCTION IF EXISTS public.credit_wallet_commission(uuid, numeric, text);
DROP FUNCTION IF EXISTS public.credit_wallet(uuid, numeric, text, text);

-- Recreate credit_wallet_commission with description support
CREATE OR REPLACE FUNCTION public.credit_wallet_commission(
  p_user_id uuid,
  p_amount numeric,
  p_reference text DEFAULT NULL,
  p_description text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  current_balance numeric;
  new_balance numeric;
  inserted_count int;
  final_description text;
BEGIN
  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;

  IF current_balance IS NULL THEN
    RAISE EXCEPTION 'Wallet not found';
  END IF;

  new_balance := current_balance + p_amount;
  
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

  WITH inserted AS (
    INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
    VALUES (p_user_id, p_amount, 'commission', 'completed', p_reference, final_description, current_balance, new_balance)
    ON CONFLICT DO NOTHING
    RETURNING 1
  )
  SELECT COUNT(*) INTO inserted_count FROM inserted;

  IF inserted_count = 0 THEN
    RETURN;
  END IF;

  UPDATE wallets
  SET balance = new_balance
  WHERE user_id = p_user_id;
END;
$$;

-- Recreate credit_wallet with description and balance tracking
CREATE OR REPLACE FUNCTION public.credit_wallet(
  p_user_id uuid,
  p_amount numeric,
  p_reference text DEFAULT NULL,
  p_idempotency_key text DEFAULT NULL,
  p_description text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $$
DECLARE
  current_balance numeric;
  new_balance numeric;
  existing_tx record;
  final_description text;
BEGIN
  -- Idempotency check - prevent duplicate credits
  IF p_idempotency_key IS NOT NULL THEN
    SELECT id, status INTO existing_tx FROM transactions 
    WHERE reference = p_idempotency_key AND user_id = p_user_id AND type = 'credit'
    LIMIT 1;
    
    IF existing_tx.id IS NOT NULL THEN
      IF existing_tx.status = 'completed' THEN
        RETURN jsonb_build_object('success', true, 'already_processed', true, 'message', 'Already credited');
      END IF;
    END IF;
  END IF;

  -- Lock the wallet row for update
  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;
  
  IF current_balance IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Wallet not found');
  END IF;
  
  new_balance := current_balance + p_amount;
  
  -- Use provided description or generate based on reference
  final_description := COALESCE(
    p_description,
    CASE 
      WHEN p_reference ILIKE '%manual%' THEN 'Wallet top-up via manual deposit'
      WHEN p_reference ILIKE '%instant%' THEN 'Wallet top-up via instant deposit'
      WHEN p_reference ILIKE '%moolre%' THEN 'Wallet top-up via Moolre payment'
      ELSE 'Wallet credit - ' || COALESCE(p_reference, 'System credit')
    END
  );
  
  -- Atomic balance update
  UPDATE wallets SET balance = new_balance WHERE user_id = p_user_id;
  
  -- Update existing pending transaction or create new one with balance tracking
  IF p_idempotency_key IS NOT NULL THEN
    UPDATE transactions 
    SET status = 'completed', 
        description = final_description,
        balance_before = current_balance,
        balance_after = new_balance
    WHERE reference = p_idempotency_key AND user_id = p_user_id;
  ELSE
    INSERT INTO transactions (user_id, amount, type, status, reference, description, balance_before, balance_after)
    VALUES (p_user_id, p_amount, 'credit', 'completed', p_reference, final_description, current_balance, new_balance);
  END IF;
  
  RETURN jsonb_build_object('success', true, 'new_balance', new_balance);
END;
$$;

-- Update the generate_transaction_description to include more storefront context
CREATE OR REPLACE FUNCTION public.generate_transaction_description(
  p_type text, 
  p_amount numeric, 
  p_phone_number text DEFAULT NULL, 
  p_reference text DEFAULT NULL, 
  p_refund_reason text DEFAULT NULL
)
RETURNS text
LANGUAGE plpgsql
STABLE
SET search_path TO 'public'
AS $$
DECLARE
  v_description text;
BEGIN
  CASE p_type
    WHEN 'credit' THEN
      IF p_reference ILIKE '%manual%' THEN
        v_description := 'Wallet top-up via manual deposit';
      ELSIF p_reference ILIKE '%instant%' THEN
        v_description := 'Wallet top-up via instant deposit';
      ELSIF p_reference ILIKE '%moolre%' THEN
        v_description := 'Wallet top-up via Moolre payment';
      ELSIF p_reference ILIKE '%Transfer to agent%' THEN
        v_description := p_reference;
      ELSIF p_reference ILIKE '%Debit from agent%' THEN
        v_description := 'Credit received - ' || p_reference;
      ELSE
        v_description := 'Wallet credit - ' || COALESCE(p_reference, 'System credit');
      END IF;
    WHEN 'debit' THEN
      IF p_phone_number IS NOT NULL THEN
        v_description := 'Data bundle purchase for ' || p_phone_number;
      ELSIF p_reference ILIKE '%Transfer to agent%' THEN
        v_description := p_reference;
      ELSE
        v_description := 'Wallet debit - ' || COALESCE(p_reference, 'System debit');
      END IF;
    WHEN 'refund' THEN
      v_description := 'Refund: ' || COALESCE(p_refund_reason, 'Order refunded');
    WHEN 'commission' THEN
      IF p_reference ILIKE '%SF_ADMIN_COMM%' THEN
        v_description := 'Admin commission from agent storefront sale - ' || p_reference;
      ELSIF p_reference ILIKE '%SF_COMM%' THEN
        v_description := 'Commission earned from storefront sale - ' || p_reference;
      ELSIF p_reference ILIKE '%COMM_%' THEN
        v_description := 'Commission earned from agent sale - ' || p_reference;
      ELSE
        v_description := 'Commission earned - ' || COALESCE(p_reference, 'Transaction commission');
      END IF;
    WHEN 'commission_reversal' THEN
      v_description := 'Commission reversal (storefront order cancelled) - ' || COALESCE(p_reference, '');
    WHEN 'purchase' THEN
      v_description := 'Data bundle purchase' || CASE WHEN p_phone_number IS NOT NULL THEN ' for ' || p_phone_number ELSE '' END;
    ELSE
      v_description := p_type || ' - ' || COALESCE(p_reference, 'Transaction');
  END CASE;
  
  RETURN v_description;
END;
$$;

-- Update the trigger function
CREATE OR REPLACE FUNCTION public.set_transaction_description()
RETURNS TRIGGER AS $$
BEGIN
  -- Only set description if not already provided
  IF NEW.description IS NULL OR NEW.description = '' THEN
    NEW.description := generate_transaction_description(
      NEW.type,
      NEW.amount,
      NEW.phone_number,
      NEW.reference,
      NEW.refund_reason
    );
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SET search_path = public;

COMMENT ON FUNCTION public.credit_wallet_commission IS 'Credits commission to a user wallet with automatic description generation and balance tracking';
COMMENT ON FUNCTION public.credit_wallet IS 'Credits amount to a user wallet with idempotency support, description, and balance tracking';