-- Add trashed_at column to transactions table for soft delete
ALTER TABLE public.transactions 
ADD COLUMN IF NOT EXISTS trashed_at TIMESTAMP WITH TIME ZONE DEFAULT NULL;

-- Add trashed_by column to track who trashed the order
ALTER TABLE public.transactions 
ADD COLUMN IF NOT EXISTS trashed_by UUID DEFAULT NULL;

-- Create function to automatically log order changes
CREATE OR REPLACE FUNCTION public.log_order_changes()
RETURNS TRIGGER AS $$
DECLARE
  change_message TEXT;
  note_type TEXT := 'system';
  actor_id UUID;
BEGIN
  actor_id := COALESCE(auth.uid(), NEW.user_id);
  
  -- Handle trash/restore
  IF OLD.trashed_at IS NULL AND NEW.trashed_at IS NOT NULL THEN
    change_message := 'Order was trashed';
    INSERT INTO public.order_notes (transaction_id, user_id, message, note_type)
    VALUES (NEW.id, actor_id, change_message, note_type);
    RETURN NEW;
  END IF;
  
  IF OLD.trashed_at IS NOT NULL AND NEW.trashed_at IS NULL THEN
    change_message := 'Order was restored from trash';
    INSERT INTO public.order_notes (transaction_id, user_id, message, note_type)
    VALUES (NEW.id, actor_id, change_message, note_type);
    RETURN NEW;
  END IF;
  
  -- Handle status changes
  IF OLD.status IS DISTINCT FROM NEW.status THEN
    change_message := 'Status changed from ' || COALESCE(OLD.status::text, 'unknown') || ' to ' || NEW.status::text;
    INSERT INTO public.order_notes (transaction_id, user_id, message, note_type)
    VALUES (NEW.id, actor_id, change_message, note_type);
  END IF;
  
  -- Handle reference changes (API updates)
  IF OLD.reference IS DISTINCT FROM NEW.reference AND NEW.reference IS NOT NULL THEN
    change_message := 'Reference updated: ' || COALESCE(NEW.reference, '');
    INSERT INTO public.order_notes (transaction_id, user_id, message, note_type)
    VALUES (NEW.id, actor_id, change_message, note_type);
  END IF;
  
  -- Handle refund
  IF OLD.refunded_at IS NULL AND NEW.refunded_at IS NOT NULL THEN
    change_message := 'Order was refunded. Reason: ' || COALESCE(NEW.refund_reason, 'Not specified');
    INSERT INTO public.order_notes (transaction_id, user_id, message, note_type)
    VALUES (NEW.id, actor_id, change_message, note_type);
  END IF;
  
  RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;

-- Create trigger for order changes
DROP TRIGGER IF EXISTS trigger_log_order_changes ON public.transactions;
CREATE TRIGGER trigger_log_order_changes
  AFTER UPDATE ON public.transactions
  FOR EACH ROW
  EXECUTE FUNCTION public.log_order_changes();

-- Create index for faster queries on trashed orders
CREATE INDEX IF NOT EXISTS idx_transactions_trashed_at ON public.transactions(trashed_at);