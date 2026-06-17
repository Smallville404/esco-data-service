import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export const CHAT_UNREAD_QUERY_KEY = ["chat-unread-count"] as const;

export function useChatUnreadCount() {
  const { user } = useAuth();

  const { data: unreadCount = 0 } = useQuery({
    queryKey: [...CHAT_UNREAD_QUERY_KEY, user?.id],
    queryFn: async () => {
      if (!user?.id) return 0;
      const { count, error } = await supabase
        .from("chat_messages")
        .select("*", { count: "exact", head: true })
        .eq("recipient_id", user.id)
        .eq("read", false);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!user?.id,
    staleTime: 60_000,
  });

  return unreadCount;
}
