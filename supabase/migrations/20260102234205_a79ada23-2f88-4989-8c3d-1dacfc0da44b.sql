-- Add new order statuses to the transaction_status enum
-- First, we need to alter the enum to add new values
ALTER TYPE transaction_status ADD VALUE IF NOT EXISTS 'processing';
ALTER TYPE transaction_status ADD VALUE IF NOT EXISTS 'initiated';
ALTER TYPE transaction_status ADD VALUE IF NOT EXISTS 'in_progress';
ALTER TYPE transaction_status ADD VALUE IF NOT EXISTS 'refunded';
ALTER TYPE transaction_status ADD VALUE IF NOT EXISTS 'cancelled';
ALTER TYPE transaction_status ADD VALUE IF NOT EXISTS 'on_hold';

-- Add refund tracking columns to transactions table
ALTER TABLE public.transactions 
ADD COLUMN IF NOT EXISTS refunded_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS refund_reference TEXT,
ADD COLUMN IF NOT EXISTS refunded_by UUID,
ADD COLUMN IF NOT EXISTS refund_reason TEXT;

-- Create order_notes table for internal notes and timeline
CREATE TABLE IF NOT EXISTS public.order_notes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  transaction_id UUID NOT NULL REFERENCES public.transactions(id) ON DELETE CASCADE,
  user_id UUID NOT NULL,
  note_type TEXT NOT NULL DEFAULT 'internal', -- 'internal', 'system', 'customer'
  message TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS on order_notes
ALTER TABLE public.order_notes ENABLE ROW LEVEL SECURITY;

-- RLS policies for order_notes
DROP POLICY IF EXISTS "Super admins can manage all order notes" ON public.order_notes;

CREATE POLICY "Super admins can manage all order notes"
ON public.order_notes
FOR ALL
USING (has_role(auth.uid(), 'super_admin'))
WITH CHECK (has_role(auth.uid(), 'super_admin'));

DROP POLICY IF EXISTS "Admins can view order notes for their agents" ON public.order_notes;

CREATE POLICY "Admins can view order notes for their agents"
ON public.order_notes
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM transactions t
    JOIN profiles p ON t.user_id = p.id
    WHERE t.id = order_notes.transaction_id
    AND p.parent_id = auth.uid()
  )
);

-- Add index for faster lookups
CREATE INDEX IF NOT EXISTS idx_order_notes_transaction_id ON public.order_notes(transaction_id);
CREATE INDEX IF NOT EXISTS idx_transactions_status ON public.transactions(status);
CREATE INDEX IF NOT EXISTS idx_transactions_refunded_at ON public.transactions(refunded_at);

-- Enable realtime for order_notes
ALTER PUBLICATION supabase_realtime ADD TABLE public.order_notes;

-- Update RLS to allow super admins to update transaction status
DROP POLICY IF EXISTS "Super admins can update all transactions" ON public.transactions;

CREATE POLICY "Super admins can update all transactions"
ON public.transactions
FOR UPDATE
USING (has_role(auth.uid(), 'super_admin'))
WITH CHECK (has_role(auth.uid(), 'super_admin'));