import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { isPlatformChatAdmin, isPlatformChatUser } from "@/lib/liveChat";
import type { ChatContact } from "@/types/chat";

export const CHAT_CONTACTS_QUERY_KEY = ["chat-contacts"] as const;

export function useChatContacts() {
  const { user, role } = useAuth();
  const { supportChatName, supportChatAvatar } = usePlatformDefaults();

  return useQuery({
    queryKey: [...CHAT_CONTACTS_QUERY_KEY, user?.id, role, supportChatName, supportChatAvatar],
    queryFn: async (): Promise<ChatContact[]> => {
      if (!user?.id) return [];

      let contactList: ChatContact[] = [];

      if (isPlatformChatUser(role)) {
        const { data: platformAdmins, error: adminsError } = await supabase.rpc(
          "list_platform_chat_admins"
        );
        if (adminsError) throw adminsError;

        (platformAdmins ?? []).forEach((admin, index) => {
          contactList.push({
            id: admin.id,
            full_name:
              admin.full_name?.trim() ||
              (index === 0 && supportChatName?.trim() ? supportChatName : "Platform Admin"),
            email: admin.email,
            avatar_url:
              index === 0 && supportChatAvatar?.trim()
                ? supportChatAvatar
                : admin.avatar_url,
            isPlatformAdmin: true,
          });
        });
      } else if (isPlatformChatAdmin(role)) {
        const { data: users } = await supabase
          .from("profiles")
          .select("id, full_name, email, avatar_url")
          .eq("role", "admin")
          .order("full_name");

        contactList =
          users?.map((u) => ({
            ...u,
            isPlatformUser: true,
          })) || [];
      }

      for (const contact of contactList) {
        const { data: unreadMessages } = await supabase
          .from("chat_messages")
          .select("id")
          .eq("sender_id", contact.id)
          .eq("recipient_id", user.id)
          .eq("read", false);

        const { data: lastMsg } = await supabase
          .from("chat_messages")
          .select("message, created_at")
          .or(
            `and(sender_id.eq.${user.id},recipient_id.eq.${contact.id}),and(sender_id.eq.${contact.id},recipient_id.eq.${user.id})`
          )
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        contact.unreadCount = unreadMessages?.length || 0;
        contact.lastMessage = lastMsg?.message;
        contact.lastMessageTime = lastMsg?.created_at;
      }

      contactList.sort((a, b) => {
        const aTime = a.lastMessageTime ? new Date(a.lastMessageTime).getTime() : 0;
        const bTime = b.lastMessageTime ? new Date(b.lastMessageTime).getTime() : 0;
        if (bTime !== aTime) return bTime - aTime;
        return (b.unreadCount || 0) - (a.unreadCount || 0);
      });

      return contactList;
    },
    enabled: !!user?.id,
    staleTime: 60_000,
  });
}
