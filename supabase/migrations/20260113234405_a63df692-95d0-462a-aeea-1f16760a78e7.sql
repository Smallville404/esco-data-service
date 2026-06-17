-- Create table for external API providers
CREATE TABLE public.external_api_providers (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  description TEXT,
  api_url TEXT NOT NULL,
  api_key_hash TEXT NOT NULL,
  api_key_prefix TEXT NOT NULL,
  status_check_url TEXT,
  is_active BOOLEAN DEFAULT false,
  cron_enabled BOOLEAN DEFAULT false,
  cron_interval_seconds INTEGER DEFAULT 60,
  last_run_at TIMESTAMP WITH TIME ZONE,
  last_run_status TEXT,
  last_run_message TEXT,
  network_filter TEXT[], -- e.g., ['mtn', 'telecel']
  min_capacity INTEGER DEFAULT 1,
  max_capacity INTEGER DEFAULT 40,
  orders_processed INTEGER DEFAULT 0,
  orders_failed INTEGER DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  created_by UUID REFERENCES public.profiles(id)
);

-- Create table for API processing logs
CREATE TABLE public.external_api_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  provider_id UUID REFERENCES public.external_api_providers(id) ON DELETE CASCADE,
  transaction_id UUID REFERENCES public.transactions(id),
  action TEXT NOT NULL, -- 'process_order', 'check_status'
  request_payload JSONB,
  response_payload JSONB,
  status TEXT NOT NULL, -- 'success', 'failed', 'pending'
  error_message TEXT,
  external_reference TEXT,
  processing_time_ms INTEGER,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Add external API tracking columns to transactions table
ALTER TABLE public.transactions 
ADD COLUMN IF NOT EXISTS external_provider_id UUID REFERENCES public.external_api_providers(id),
ADD COLUMN IF NOT EXISTS external_reference TEXT,
ADD COLUMN IF NOT EXISTS external_status TEXT,
ADD COLUMN IF NOT EXISTS external_processed_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS external_status_checked_at TIMESTAMP WITH TIME ZONE;

-- Enable RLS
ALTER TABLE public.external_api_providers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.external_api_logs ENABLE ROW LEVEL SECURITY;

-- RLS policies for external_api_providers (super_admin only)
DROP POLICY IF EXISTS "Super admins can view all API providers" ON public.external_api_providers;

CREATE POLICY "Super admins can view all API providers" 
ON public.external_api_providers 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = auth.uid() 
    AND role = 'super_admin'
  )
);

DROP POLICY IF EXISTS "Super admins can create API providers" ON public.external_api_providers;

CREATE POLICY "Super admins can create API providers" 
ON public.external_api_providers 
FOR INSERT 
WITH CHECK (
  EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = auth.uid() 
    AND role = 'super_admin'
  )
);

DROP POLICY IF EXISTS "Super admins can update API providers" ON public.external_api_providers;

CREATE POLICY "Super admins can update API providers" 
ON public.external_api_providers 
FOR UPDATE 
USING (
  EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = auth.uid() 
    AND role = 'super_admin'
  )
);

DROP POLICY IF EXISTS "Super admins can delete API providers" ON public.external_api_providers;

CREATE POLICY "Super admins can delete API providers" 
ON public.external_api_providers 
FOR DELETE 
USING (
  EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = auth.uid() 
    AND role = 'super_admin'
  )
);

-- RLS policies for external_api_logs (super_admin only)
DROP POLICY IF EXISTS "Super admins can view all API logs" ON public.external_api_logs;

CREATE POLICY "Super admins can view all API logs" 
ON public.external_api_logs 
FOR SELECT 
USING (
  EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = auth.uid() 
    AND role = 'super_admin'
  )
);

DROP POLICY IF EXISTS "Super admins can create API logs" ON public.external_api_logs;

CREATE POLICY "Super admins can create API logs" 
ON public.external_api_logs 
FOR INSERT 
WITH CHECK (
  EXISTS (
    SELECT 1 FROM profiles 
    WHERE id = auth.uid() 
    AND role = 'super_admin'
  )
);

-- Create indexes for performance
CREATE INDEX idx_external_api_logs_provider_id ON public.external_api_logs(provider_id);
CREATE INDEX idx_external_api_logs_transaction_id ON public.external_api_logs(transaction_id);
CREATE INDEX idx_external_api_logs_created_at ON public.external_api_logs(created_at DESC);
CREATE INDEX idx_transactions_external_provider ON public.transactions(external_provider_id);
CREATE INDEX idx_transactions_external_status ON public.transactions(external_status);

-- Trigger for updated_at
CREATE TRIGGER update_external_api_providers_updated_at
BEFORE UPDATE ON public.external_api_providers
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Enable realtime for API providers
ALTER PUBLICATION supabase_realtime ADD TABLE public.external_api_providers;