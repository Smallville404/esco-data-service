-- Drop the old json version and keep only jsonb version for complete_withdrawal
-- First, let's see what versions exist and drop the duplicate

-- Drop functions if they exist to recreate clean
DROP FUNCTION IF EXISTS public.complete_withdrawal(uuid, boolean, text, json);

-- Update the function to only use jsonb
CREATE OR REPLACE FUNCTION public.complete_withdrawal(
  p_escrow_id UUID,
  p_success BOOLEAN,
  p_moolre_transaction_id TEXT DEFAULT NULL,
  p_moolre_response JSONB DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
  v_escrow RECORD;
  v_is_commission_payout BOOLEAN;
BEGIN
  -- Get and lock the escrow record
  SELECT * INTO v_escrow
  FROM withdrawal_escrow
  WHERE id = p_escrow_id
  FOR UPDATE;

  IF v_escrow IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Escrow not found');
  END IF;

  -- Allow processing from locked or processing status
  IF v_escrow.status NOT IN ('locked', 'processing', 'pending') THEN
    RETURN jsonb_build_object('success', false, 'error', 'Escrow already processed: ' || v_escrow.status);
  END IF;

  -- Check if this is a commission payout
  v_is_commission_payout := v_escrow.external_ref ILIKE '%COMM_PAYOUT_%';

  IF p_success THEN
    -- Mark escrow as completed
    UPDATE withdrawal_escrow
    SET status = 'completed',
        processed_at = now(),
        moolre_transaction_id = COALESCE(p_moolre_transaction_id, moolre_transaction_id),
        moolre_response = COALESCE(p_moolre_response, moolre_response)
    WHERE id = p_escrow_id;

    RETURN jsonb_build_object('success', true, 'status', 'completed');
  ELSE
    -- Refund the user - credit back to commission_balance or regular balance
    IF v_is_commission_payout THEN
      UPDATE wallets
      SET commission_balance = commission_balance + v_escrow.total_debit,
          updated_at = now()
      WHERE user_id = v_escrow.user_id;
    ELSE
      UPDATE wallets
      SET balance = balance + v_escrow.total_debit,
          updated_at = now()
      WHERE user_id = v_escrow.user_id;
    END IF;

    -- Mark escrow as failed with refund timestamp
    UPDATE withdrawal_escrow
    SET status = 'failed',
        refunded_at = now(),
        moolre_response = COALESCE(p_moolre_response, moolre_response)
    WHERE id = p_escrow_id;

    RETURN jsonb_build_object('success', true, 'status', 'refunded', 'amount', v_escrow.total_debit);
  END IF;
END;
$function$;