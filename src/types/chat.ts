export interface ChatContact {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
  unreadCount?: number;
  lastMessage?: string;
  lastMessageTime?: string;
  isPlatformAdmin?: boolean;
  isPlatformUser?: boolean;
}

export interface ChatMessage {
  id: string;
  sender_id: string;
  recipient_id: string;
  message: string;
  attachment_url?: string | null;
  read: boolean;
  created_at: string;
}
