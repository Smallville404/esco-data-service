-- Credit parent admin wallet when agent purchase includes commission
CREATE OR REPLACE FUNCTION public.credit_wallet_commission(
  p_user_id uuid,
  p_amount numeric,
  p_reference text DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  current_balance numeric;
  new_balance numeric;
BEGIN
  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;

  IF current_balance IS NULL THEN
    RAISE EXCEPTION 'Wallet not found';
  END IF;

  new_balance := current_balance + p_amount;
  UPDATE wallets SET balance = new_balance WHERE user_id = p_user_id;

  INSERT INTO transactions (user_id, amount, type, status, reference)
  VALUES (p_user_id, p_amount, 'commission', 'completed', p_reference);
END;
$$;

CREATE OR REPLACE FUNCTION public.create_admin_commission()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  parent_id uuid;
  commission_amount numeric;
  commission_ref text;
BEGIN
  IF NEW.type <> 'purchase' THEN
    RETURN NEW;
  END IF;

  commission_amount := COALESCE(NEW.commission_earned_by_parent, 0);
  IF commission_amount <= 0 THEN
    RETURN NEW;
  END IF;

  SELECT p.parent_id INTO parent_id FROM profiles p WHERE p.id = NEW.user_id;
  IF parent_id IS NULL THEN
    RETURN NEW;
  END IF;

  commission_ref := 'COMM_' || NEW.id;

  -- Prevent duplicate commission credits
  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = parent_id AND type = 'commission' AND reference = commission_ref
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM public.credit_wallet_commission(parent_id, commission_amount, commission_ref);

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_create_admin_commission ON public.transactions;
CREATE TRIGGER trg_create_admin_commission
AFTER INSERT ON public.transactions
FOR EACH ROW
EXECUTE FUNCTION public.create_admin_commission();