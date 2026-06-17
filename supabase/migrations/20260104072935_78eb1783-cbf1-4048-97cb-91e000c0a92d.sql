-- Create SMS delivery logs table for tracking
CREATE TABLE public.sms_delivery_logs (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  recipient TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  provider_response JSONB,
  notification_type TEXT,
  user_id UUID REFERENCES public.profiles(id),
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

-- Enable RLS
ALTER TABLE public.sms_delivery_logs ENABLE ROW LEVEL SECURITY;

-- Create index for faster queries
CREATE INDEX idx_sms_logs_user_id ON public.sms_delivery_logs(user_id);
CREATE INDEX idx_sms_logs_created_at ON public.sms_delivery_logs(created_at DESC);
CREATE INDEX idx_sms_logs_status ON public.sms_delivery_logs(status);

-- RLS Policies
DROP POLICY IF EXISTS "Users can view their own SMS logs" ON public.sms_delivery_logs;

CREATE POLICY "Users can view their own SMS logs"
ON public.sms_delivery_logs FOR SELECT
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins can view their agents SMS logs" ON public.sms_delivery_logs;

CREATE POLICY "Admins can view their agents SMS logs"
ON public.sms_delivery_logs FOR SELECT
USING (
  user_id IN (SELECT id FROM profiles WHERE parent_id = auth.uid())
  OR user_id = auth.uid()
);

DROP POLICY IF EXISTS "Super admins can view all SMS logs" ON public.sms_delivery_logs;

CREATE POLICY "Super admins can view all SMS logs"
ON public.sms_delivery_logs FOR SELECT
USING (has_role(auth.uid(), 'super_admin'::app_role));

-- Allow service role to insert (edge functions)
DROP POLICY IF EXISTS "Service can insert SMS logs" ON public.sms_delivery_logs;

CREATE POLICY "Service can insert SMS logs"
ON public.sms_delivery_logs FOR INSERT
WITH CHECK (true);

-- Trigger for updated_at
CREATE TRIGGER update_sms_delivery_logs_updated_at
BEFORE UPDATE ON public.sms_delivery_logs
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();