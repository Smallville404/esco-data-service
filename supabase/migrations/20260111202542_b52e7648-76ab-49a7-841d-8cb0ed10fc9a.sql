-- Fix the log_transaction_modification function to properly cast UUID
CREATE OR REPLACE FUNCTION log_transaction_modification()
RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO audit_logs (
    user_id,
    action,
    entity_type,
    entity_id,
    old_data,
    new_data
  ) VALUES (
    COALESCE(auth.uid(), NEW.user_id, OLD.user_id),
    TG_OP,
    'transactions',
    COALESCE(NEW.id, OLD.id),  -- Remove ::text cast since entity_id is UUID and transactions.id is UUID
    CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN row_to_json(OLD) ELSE NULL END,
    CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN row_to_json(NEW) ELSE NULL END
  );
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public;