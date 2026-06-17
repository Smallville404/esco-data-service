-- Create table for pending manual top-up requests
CREATE TABLE public.pending_manual_topups (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  reference_code TEXT NOT NULL UNIQUE,
  amount NUMERIC NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'matched', 'expired', 'credited')),
  momo_transaction_id TEXT,
  sender_name TEXT,
  matched_at TIMESTAMPTZ,
  credited_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '24 hours'),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.pending_manual_topups ENABLE ROW LEVEL SECURITY;

-- Users can view their own pending topups
CREATE POLICY "Users can view their own pending topups"
  ON public.pending_manual_topups
  FOR SELECT
  USING (auth.uid() = user_id);

-- Users can create their own pending topups
CREATE POLICY "Users can create their own pending topups"
  ON public.pending_manual_topups
  FOR INSERT
  WITH CHECK (auth.uid() = user_id);

-- Create index for reference code lookups
CREATE INDEX idx_pending_topups_reference ON public.pending_manual_topups(reference_code);
CREATE INDEX idx_pending_topups_status ON public.pending_manual_topups(status);
CREATE INDEX idx_pending_topups_user_id ON public.pending_manual_topups(user_id);

-- Create function to generate unique reference code
CREATE OR REPLACE FUNCTION public.generate_topup_reference()
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  new_ref TEXT;
  ref_exists BOOLEAN;
BEGIN
  LOOP
    -- Generate a 6-character alphanumeric code prefixed with REXA
    new_ref := 'REXA' || upper(substring(md5(random()::text || clock_timestamp()::text) from 1 for 6));
    
    -- Check if it exists
    SELECT EXISTS(SELECT 1 FROM pending_manual_topups WHERE reference_code = new_ref) INTO ref_exists;
    
    EXIT WHEN NOT ref_exists;
  END LOOP;
  
  RETURN new_ref;
END;
$$;

-- Create function to process matched topup (credit wallet)
CREATE OR REPLACE FUNCTION public.process_manual_topup(
  p_reference_code TEXT,
  p_transaction_id TEXT,
  p_sender_name TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_topup RECORD;
  v_credit_result JSONB;
BEGIN
  -- Find and lock the pending topup
  SELECT * INTO v_topup
  FROM pending_manual_topups
  WHERE reference_code = p_reference_code
    AND status = 'pending'
    AND expires_at > now()
  FOR UPDATE SKIP LOCKED;
  
  IF v_topup IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Reference not found or already processed');
  END IF;
  
  -- Update topup status to matched
  UPDATE pending_manual_topups
  SET status = 'matched',
      momo_transaction_id = p_transaction_id,
      sender_name = p_sender_name,
      matched_at = now(),
      updated_at = now()
  WHERE id = v_topup.id;
  
  -- Credit the wallet using existing RPC
  SELECT credit_wallet(
    v_topup.user_id,
    v_topup.amount,
    'MANUAL_MOMO_' || p_transaction_id,
    'manual_topup_' || v_topup.reference_code
  ) INTO v_credit_result;
  
  IF v_credit_result->>'success' = 'true' THEN
    -- Mark as credited
    UPDATE pending_manual_topups
    SET status = 'credited',
        credited_at = now(),
        updated_at = now()
    WHERE id = v_topup.id;
    
    RETURN jsonb_build_object(
      'success', true,
      'user_id', v_topup.user_id,
      'amount', v_topup.amount,
      'new_balance', v_credit_result->>'new_balance'
    );
  ELSE
    RETURN jsonb_build_object('success', false, 'error', v_credit_result->>'error');
  END IF;
END;
$$;