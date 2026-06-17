-- Add source column to transactions for API vs Web tracking
ALTER TABLE public.transactions ADD COLUMN IF NOT EXISTS source text DEFAULT 'web';

-- Create notifications table
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type text NOT NULL DEFAULT 'system',
  title text NOT NULL,
  message text NOT NULL,
  data jsonb,
  read boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now(),
  updated_at timestamp with time zone DEFAULT now()
);

-- Create admin_announcements table for broadcast messages
CREATE TABLE IF NOT EXISTS public.admin_announcements (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  title text NOT NULL,
  message text NOT NULL,
  target_role text DEFAULT 'agent',
  target_user_ids uuid[],
  created_at timestamp with time zone DEFAULT now()
);

-- Create chat_messages table for live chat
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  recipient_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  message text NOT NULL,
  attachment_url text,
  read boolean DEFAULT false,
  created_at timestamp with time zone DEFAULT now()
);

-- Create chat_conversations view for easier querying
CREATE TABLE IF NOT EXISTS public.chat_conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  participant_1 uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  participant_2 uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  last_message_at timestamp with time zone DEFAULT now(),
  created_at timestamp with time zone DEFAULT now(),
  UNIQUE(participant_1, participant_2)
);

-- Enable RLS
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_announcements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_conversations ENABLE ROW LEVEL SECURITY;

-- Notifications policies
DROP POLICY IF EXISTS "Users can view their own notifications" ON public.notifications;

CREATE POLICY "Users can view their own notifications" 
ON public.notifications FOR SELECT 
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can update their own notifications" ON public.notifications;

CREATE POLICY "Users can update their own notifications" 
ON public.notifications FOR UPDATE 
USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Admins can create notifications for their agents" ON public.notifications;

CREATE POLICY "Admins can create notifications for their agents" 
ON public.notifications FOR INSERT 
WITH CHECK (
  has_role(auth.uid(), 'admin'::app_role) 
  OR has_role(auth.uid(), 'super_admin'::app_role)
);

DROP POLICY IF EXISTS "Super admins can create notifications for anyone" ON public.notifications;

CREATE POLICY "Super admins can create notifications for anyone" 
ON public.notifications FOR INSERT 
WITH CHECK (has_role(auth.uid(), 'super_admin'::app_role));

-- Admin announcements policies
DROP POLICY IF EXISTS "Admins can create announcements" ON public.admin_announcements;

CREATE POLICY "Admins can create announcements" 
ON public.admin_announcements FOR INSERT 
WITH CHECK (
  sender_id = auth.uid() 
  AND (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'super_admin'::app_role))
);

DROP POLICY IF EXISTS "Users can view announcements targeting them" ON public.admin_announcements;

CREATE POLICY "Users can view announcements targeting them" 
ON public.admin_announcements FOR SELECT 
USING (
  sender_id = auth.uid()
  OR auth.uid() = ANY(target_user_ids)
  OR (target_role = 'agent' AND has_role(auth.uid(), 'agent'::app_role))
  OR (target_role = 'admin' AND has_role(auth.uid(), 'admin'::app_role))
  OR has_role(auth.uid(), 'super_admin'::app_role)
);

-- Chat messages policies
DROP POLICY IF EXISTS "Users can view their chat messages" ON public.chat_messages;

CREATE POLICY "Users can view their chat messages" 
ON public.chat_messages FOR SELECT 
USING (sender_id = auth.uid() OR recipient_id = auth.uid());

DROP POLICY IF EXISTS "Users can send chat messages" ON public.chat_messages;

CREATE POLICY "Users can send chat messages" 
ON public.chat_messages FOR INSERT 
WITH CHECK (sender_id = auth.uid());

DROP POLICY IF EXISTS "Users can update their sent messages" ON public.chat_messages;

CREATE POLICY "Users can update their sent messages" 
ON public.chat_messages FOR UPDATE 
USING (recipient_id = auth.uid());

-- Chat conversations policies
DROP POLICY IF EXISTS "Users can view their conversations" ON public.chat_conversations;

CREATE POLICY "Users can view their conversations" 
ON public.chat_conversations FOR SELECT 
USING (participant_1 = auth.uid() OR participant_2 = auth.uid());

DROP POLICY IF EXISTS "Users can create conversations" ON public.chat_conversations;

CREATE POLICY "Users can create conversations" 
ON public.chat_conversations FOR INSERT 
WITH CHECK (participant_1 = auth.uid() OR participant_2 = auth.uid());

DROP POLICY IF EXISTS "Users can update their conversations" ON public.chat_conversations;

CREATE POLICY "Users can update their conversations" 
ON public.chat_conversations FOR UPDATE 
USING (participant_1 = auth.uid() OR participant_2 = auth.uid());

-- Enable realtime for notifications and chat
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;

-- Create indexes for performance
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON public.notifications(user_id);
CREATE INDEX IF NOT EXISTS idx_notifications_read ON public.notifications(user_id, read);
CREATE INDEX IF NOT EXISTS idx_chat_messages_sender ON public.chat_messages(sender_id);
CREATE INDEX IF NOT EXISTS idx_chat_messages_recipient ON public.chat_messages(recipient_id);
CREATE INDEX IF NOT EXISTS idx_chat_conversations_participants ON public.chat_conversations(participant_1, participant_2);