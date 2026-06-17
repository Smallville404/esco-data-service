-- Create notifications on wallet balance updates
CREATE OR REPLACE FUNCTION public.notify_wallet_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  diff numeric;
  amount_text text;
BEGIN
  IF NEW.balance IS NULL OR OLD.balance IS NULL THEN
    RETURN NEW;
  END IF;

  diff := NEW.balance - OLD.balance;
  IF diff = 0 THEN
    RETURN NEW;
  END IF;

  amount_text := to_char(abs(diff), 'FM999999990.00');

  INSERT INTO public.notifications (user_id, type, title, message, data)
  VALUES (
    NEW.user_id,
    CASE WHEN diff > 0 THEN 'wallet_credit' ELSE 'wallet_debit' END,
    CASE WHEN diff > 0 THEN 'Wallet Credited' ELSE 'Wallet Debited' END,
    CASE
      WHEN diff > 0 THEN 'GHS ' || amount_text || ' has been added to your wallet'
      ELSE 'GHS ' || amount_text || ' was deducted from your wallet'
    END,
    jsonb_build_object('amount', abs(diff), 'new_balance', NEW.balance)
  );

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_wallet_update ON public.wallets;
CREATE TRIGGER trg_notify_wallet_update
AFTER UPDATE OF balance ON public.wallets
FOR EACH ROW
WHEN (OLD.balance IS DISTINCT FROM NEW.balance)
EXECUTE FUNCTION public.notify_wallet_update();
