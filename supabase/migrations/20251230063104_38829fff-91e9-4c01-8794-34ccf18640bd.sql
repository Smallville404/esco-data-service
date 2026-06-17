-- Two-Factor Authentication settings table
CREATE TABLE public.user_2fa_settings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  is_enabled BOOLEAN DEFAULT false,
  secret TEXT,
  backup_codes TEXT[],
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(user_id)
);

-- Session tracking table  
CREATE TABLE public.user_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  device_info TEXT,
  ip_address TEXT,
  location TEXT,
  last_active_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  is_current BOOLEAN DEFAULT false
);

-- Low balance alert settings
CREATE TABLE public.low_balance_alerts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  threshold NUMERIC NOT NULL DEFAULT 10,
  is_enabled BOOLEAN DEFAULT true,
  last_notified_at TIMESTAMP WITH TIME ZONE,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  UNIQUE(user_id)
);

-- Support tickets table
CREATE TABLE public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  assigned_to UUID REFERENCES auth.users(id),
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  priority TEXT NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'urgent')),
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Ticket messages/replies table
CREATE TABLE public.ticket_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ticket_id UUID NOT NULL REFERENCES public.support_tickets(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  message TEXT NOT NULL,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT now()
);

-- Enable RLS on all tables
ALTER TABLE public.user_2fa_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.low_balance_alerts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ticket_messages ENABLE ROW LEVEL SECURITY;

-- RLS for 2FA settings (users can only access their own)
CREATE POLICY "Users can view own 2fa settings" ON public.user_2fa_settings FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users can insert own 2fa settings" ON public.user_2fa_settings FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can update own 2fa settings" ON public.user_2fa_settings FOR UPDATE USING (user_id = auth.uid());
CREATE POLICY "Users can delete own 2fa settings" ON public.user_2fa_settings FOR DELETE USING (user_id = auth.uid());

-- RLS for sessions (users can only access their own)
CREATE POLICY "Users can view own sessions" ON public.user_sessions FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users can insert own sessions" ON public.user_sessions FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can delete own sessions" ON public.user_sessions FOR DELETE USING (user_id = auth.uid());

-- RLS for low balance alerts
CREATE POLICY "Users can view own alerts" ON public.low_balance_alerts FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users can insert own alerts" ON public.low_balance_alerts FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can update own alerts" ON public.low_balance_alerts FOR UPDATE USING (user_id = auth.uid());

-- RLS for support tickets
CREATE POLICY "Users can view own tickets" ON public.support_tickets FOR SELECT USING (user_id = auth.uid());
CREATE POLICY "Users can create own tickets" ON public.support_tickets FOR INSERT WITH CHECK (user_id = auth.uid());
CREATE POLICY "Users can update own tickets" ON public.support_tickets FOR UPDATE USING (user_id = auth.uid());

-- Admins can view tickets from their agents
CREATE POLICY "Admins can view agent tickets" ON public.support_tickets FOR SELECT 
USING (
  get_user_role(auth.uid()) = 'admin' AND 
  user_id IN (SELECT id FROM profiles WHERE parent_id = auth.uid())
);
CREATE POLICY "Admins can update agent tickets" ON public.support_tickets FOR UPDATE 
USING (
  get_user_role(auth.uid()) = 'admin' AND 
  user_id IN (SELECT id FROM profiles WHERE parent_id = auth.uid())
);

-- Super admins can access all tickets
CREATE POLICY "Super admins can view all tickets" ON public.support_tickets FOR SELECT USING (get_user_role(auth.uid()) = 'super_admin');
CREATE POLICY "Super admins can update all tickets" ON public.support_tickets FOR UPDATE USING (get_user_role(auth.uid()) = 'super_admin');

-- RLS for ticket messages
CREATE POLICY "Users can view messages on own tickets" ON public.ticket_messages FOR SELECT 
USING (ticket_id IN (SELECT id FROM support_tickets WHERE user_id = auth.uid()));
CREATE POLICY "Users can create messages on own tickets" ON public.ticket_messages FOR INSERT 
WITH CHECK (ticket_id IN (SELECT id FROM support_tickets WHERE user_id = auth.uid()));

CREATE POLICY "Admins can view messages on agent tickets" ON public.ticket_messages FOR SELECT 
USING (
  get_user_role(auth.uid()) = 'admin' AND 
  ticket_id IN (SELECT id FROM support_tickets WHERE user_id IN (SELECT id FROM profiles WHERE parent_id = auth.uid()))
);
CREATE POLICY "Admins can create messages on agent tickets" ON public.ticket_messages FOR INSERT 
WITH CHECK (
  get_user_role(auth.uid()) = 'admin' AND 
  ticket_id IN (SELECT id FROM support_tickets WHERE user_id IN (SELECT id FROM profiles WHERE parent_id = auth.uid()))
);

CREATE POLICY "Super admins can view all messages" ON public.ticket_messages FOR SELECT USING (get_user_role(auth.uid()) = 'super_admin');
CREATE POLICY "Super admins can create all messages" ON public.ticket_messages FOR INSERT WITH CHECK (get_user_role(auth.uid()) = 'super_admin');

-- Add transactions RLS for admins to view their agents' orders
CREATE POLICY "Admins can update their agents transactions" ON public.transactions FOR UPDATE
USING (
  get_user_role(auth.uid()) = 'admin' AND 
  user_id IN (SELECT id FROM profiles WHERE parent_id = auth.uid())
);

-- Updated at trigger for new tables
CREATE TRIGGER update_user_2fa_settings_updated_at BEFORE UPDATE ON public.user_2fa_settings FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_low_balance_alerts_updated_at BEFORE UPDATE ON public.low_balance_alerts FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
CREATE TRIGGER update_support_tickets_updated_at BEFORE UPDATE ON public.support_tickets FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();