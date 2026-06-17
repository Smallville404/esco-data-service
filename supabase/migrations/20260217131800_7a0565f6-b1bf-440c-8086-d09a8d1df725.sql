
CREATE TABLE public.tier_upgrade_payments (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  user_id UUID NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  amount NUMERIC NOT NULL,
  from_tier TEXT NOT NULL,
  to_tier TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending',
  completed_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now()
);

ALTER TABLE public.tier_upgrade_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Users can view their own upgrade payments" ON public.tier_upgrade_payments;

CREATE POLICY "Users can view their own upgrade payments"
ON public.tier_upgrade_payments FOR SELECT
USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Service role can manage all upgrade payments" ON public.tier_upgrade_payments;

CREATE POLICY "Service role can manage all upgrade payments"
ON public.tier_upgrade_payments FOR ALL
USING (true)
WITH CHECK (true);
