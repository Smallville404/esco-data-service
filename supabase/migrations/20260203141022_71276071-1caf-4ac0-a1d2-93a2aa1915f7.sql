-- Create table to track AI usage per user per day
CREATE TABLE public.ai_usage_tracking (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  usage_date DATE NOT NULL DEFAULT CURRENT_DATE,
  message_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  CONSTRAINT unique_user_date UNIQUE (user_id, usage_date)
);

-- Enable RLS
ALTER TABLE public.ai_usage_tracking ENABLE ROW LEVEL SECURITY;

-- Users can view their own usage
DROP POLICY IF EXISTS "Users can view their own AI usage" ON public.ai_usage_tracking;

CREATE POLICY "Users can view their own AI usage"
ON public.ai_usage_tracking
FOR SELECT
USING (auth.uid() = user_id);

-- Users can insert their own usage (via edge function with service role)
DROP POLICY IF EXISTS "Service role can manage AI usage" ON public.ai_usage_tracking;

CREATE POLICY "Service role can manage AI usage"
ON public.ai_usage_tracking
FOR ALL
USING (true)
WITH CHECK (true);

-- Add trigger for updated_at
CREATE TRIGGER update_ai_usage_tracking_updated_at
BEFORE UPDATE ON public.ai_usage_tracking
FOR EACH ROW
EXECUTE FUNCTION public.update_updated_at_column();

-- Create index for fast lookups
CREATE INDEX idx_ai_usage_user_date ON public.ai_usage_tracking(user_id, usage_date);