-- Ensure commission credits are idempotent and have descriptive references
CREATE UNIQUE INDEX IF NOT EXISTS idx_transactions_commission_unique
  ON public.transactions (user_id, type, reference)
  WHERE type = 'commission' AND reference IS NOT NULL;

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
  inserted_count int;
BEGIN
  SELECT balance INTO current_balance FROM wallets WHERE user_id = p_user_id FOR UPDATE;

  IF current_balance IS NULL THEN
    RAISE EXCEPTION 'Wallet not found';
  END IF;

  WITH inserted AS (
    INSERT INTO transactions (user_id, amount, type, status, reference)
    VALUES (p_user_id, p_amount, 'commission', 'completed', p_reference)
    ON CONFLICT DO NOTHING
    RETURNING 1
  )
  SELECT COUNT(*) INTO inserted_count FROM inserted;

  IF inserted_count = 0 THEN
    RETURN;
  END IF;

  UPDATE wallets
  SET balance = current_balance + p_amount
  WHERE user_id = p_user_id;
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
  agent_name text;
  plan_size numeric;
  network_name text;
  commission_message text;
  reference_text text;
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

  SELECT COALESCE(full_name, email, 'Agent')
  INTO agent_name
  FROM profiles
  WHERE id = NEW.user_id;

  SELECT dp.size_gb, n.name
  INTO plan_size, network_name
  FROM data_plans dp
  JOIN networks n ON n.id = dp.network_id
  WHERE dp.id = NEW.plan_id;

  commission_ref := 'COMM_' || NEW.id;

  IF plan_size IS NOT NULL AND network_name IS NOT NULL THEN
    commission_message :=
      'Commission received from ' || agent_name ||
      ' sale of ' || trim(to_char(plan_size, 'FM999999990.##')) ||
      'GB ' || network_name;
  ELSE
    commission_message := 'Commission received from ' || agent_name || ' sale';
  END IF;

  reference_text := commission_ref || ' - ' || commission_message;

  -- Prevent duplicate commission credits (including older COMM_ references)
  IF EXISTS (
    SELECT 1 FROM transactions
    WHERE user_id = parent_id
      AND type = 'commission'
      AND reference LIKE commission_ref || '%'
  ) THEN
    RETURN NEW;
  END IF;

  PERFORM public.credit_wallet_commission(parent_id, commission_amount, reference_text);

  RETURN NEW;
END;
$$;