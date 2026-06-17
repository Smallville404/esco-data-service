-- Create function to cancel storefront orders with commission validation
CREATE OR REPLACE FUNCTION public.cancel_storefront_order(
  p_order_id uuid,
  p_agent_id uuid,
  p_is_admin boolean DEFAULT false
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_order RECORD;
  v_commission_amount numeric := 0;
  v_agent_balance numeric;
  v_commission_tx_id uuid;
BEGIN
  -- Lock and fetch the storefront order
  SELECT * INTO v_order 
  FROM storefront_orders 
  WHERE id = p_order_id 
  FOR UPDATE;
  
  IF v_order IS NULL THEN
    RETURN jsonb_build_object('success', false, 'error', 'Order not found');
  END IF;
  
  -- Only pending orders can be cancelled
  IF v_order.status != 'pending' THEN
    RETURN jsonb_build_object('success', false, 'error', 'Only pending orders can be cancelled');
  END IF;
  
  -- Verify agent ownership (skip for admin)
  IF NOT p_is_admin AND v_order.agent_id != p_agent_id THEN
    RETURN jsonb_build_object('success', false, 'error', 'You do not own this order');
  END IF;
  
  -- Check if commission was credited (SF_COMM_<order_payment_reference>)
  SELECT id, amount INTO v_commission_tx_id, v_commission_amount
  FROM transactions
  WHERE user_id = v_order.agent_id
    AND type = 'commission'
    AND reference = 'SF_COMM_' || v_order.payment_reference
  LIMIT 1;
  
  -- If commission was credited, validate agent can cover deduction
  IF v_commission_tx_id IS NOT NULL AND v_commission_amount > 0 THEN
    -- Get agent's current balance
    SELECT balance INTO v_agent_balance
    FROM wallets
    WHERE user_id = v_order.agent_id
    FOR UPDATE;
    
    IF v_agent_balance IS NULL THEN
      RETURN jsonb_build_object('success', false, 'error', 'Agent wallet not found');
    END IF;
    
    IF v_agent_balance < v_commission_amount THEN
      RETURN jsonb_build_object(
        'success', false, 
        'error', 'Insufficient balance to cover commission deduction',
        'required', v_commission_amount,
        'available', v_agent_balance
      );
    END IF;
    
    -- Deduct commission from agent's wallet
    UPDATE wallets 
    SET balance = balance - v_commission_amount
    WHERE user_id = v_order.agent_id;
    
    -- Create debit transaction for commission reversal
    INSERT INTO transactions (user_id, amount, type, status, reference)
    VALUES (
      v_order.agent_id, 
      v_commission_amount, 
      'commission_reversal', 
      'completed',
      'SF_REV_' || v_order.payment_reference
    );
  END IF;
  
  -- Update order status to cancelled
  UPDATE storefront_orders 
  SET status = 'cancelled', updated_at = now()
  WHERE id = p_order_id;
  
  RETURN jsonb_build_object(
    'success', true,
    'order_id', p_order_id,
    'commission_deducted', COALESCE(v_commission_amount, 0),
    'message', 'Order cancelled successfully'
  );
END;
$$;