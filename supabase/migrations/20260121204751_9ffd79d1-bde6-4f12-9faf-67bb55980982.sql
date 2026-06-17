-- Create webhook_logs table for monitoring Moolre callbacks
CREATE TABLE public.webhook_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  source TEXT NOT NULL DEFAULT 'moolre',
  endpoint TEXT NOT NULL,
  method TEXT NOT NULL DEFAULT 'POST',
  payload JSONB,
  headers JSONB,
  response_status INTEGER,
  response_body JSONB,
  processing_time_ms INTEGER,
  status TEXT NOT NULL DEFAULT 'received' CHECK (status IN ('received', 'processed', 'failed', 'rejected')),
  error_message TEXT,
  external_ref TEXT,
  transaction_id TEXT,
  ip_address TEXT,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Create indexes for efficient querying
CREATE INDEX idx_webhook_logs_created_at ON public.webhook_logs(created_at DESC);
CREATE INDEX idx_webhook_logs_status ON public.webhook_logs(status);
CREATE INDEX idx_webhook_logs_external_ref ON public.webhook_logs(external_ref);
CREATE INDEX idx_webhook_logs_source ON public.webhook_logs(source);

-- Enable RLS
ALTER TABLE public.webhook_logs ENABLE ROW LEVEL SECURITY;

-- Only super_admin can view webhook logs
DROP POLICY IF EXISTS "Super admins can view webhook logs" ON public.webhook_logs;

CREATE POLICY "Super admins can view webhook logs"
ON public.webhook_logs
FOR SELECT
USING (
  EXISTS (
    SELECT 1 FROM public.profiles
    WHERE profiles.id = auth.uid()
    AND profiles.role = 'super_admin'
  )
);

-- Add realtime for live updates
ALTER PUBLICATION supabase_realtime ADD TABLE public.webhook_logs;