import { useEffect } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { CHAT_CONTACTS_QUERY_KEY } from "@/hooks/useChatContacts";
import { CHAT_UNREAD_QUERY_KEY } from "@/hooks/useChatUnreadCount";
import type { ChatMessage } from "@/types/chat";

export const chatMessagesQueryKey = (userId: string, contactId: string) =>
  ["chat-messages", userId, contactId] as const;

function isChatParticipant(message: ChatMessage, userId: string) {
  return message.sender_id === userId || message.recipient_id === userId;
}

function getContactId(message: ChatMessage, userId: string) {
  return message.sender_id === userId ? message.recipient_id : message.sender_id;
}

function applyMessageToThreadCache(
  queryClient: ReturnType<typeof useQueryClient>,
  userId: string,
  payload: RealtimePostgresChangesPayload<ChatMessage>,
) {
  const eventType = payload.eventType;
  const row = payload.new as ChatMessage | undefined;
  const oldRow = payload.old as Partial<ChatMessage> | undefined;

  if (eventType === "INSERT" && row && isChatParticipant(row, userId)) {
    const contactId = getContactId(row, userId);
    const queryKey = chatMessagesQueryKey(userId, contactId);
    queryClient.setQueryData<ChatMessage[]>(queryKey, (existing = []) => {
      if (existing.some((m) => m.id === row.id)) return existing;
      return [...existing, row].sort(
        (a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime(),
      );
    });
    return;
  }

  if (eventType === "UPDATE" && row && isChatParticipant(row, userId)) {
    const contactId = getContactId(row, userId);
    const queryKey = chatMessagesQueryKey(userId, contactId);
    queryClient.setQueryData<ChatMessage[]>(queryKey, (existing = []) =>
      existing.map((m) => (m.id === row.id ? row : m)),
    );
    return;
  }

  if (eventType === "DELETE" && oldRow?.id) {
    queryClient
      .getQueriesData<ChatMessage[]>({ queryKey: ["chat-messages", userId] })
      .forEach(([queryKey, messages]) => {
        if (!messages?.some((m) => m.id === oldRow.id)) return;
        queryClient.setQueryData(
          queryKey,
          messages.filter((m) => m.id !== oldRow.id),
        );
      });
  }
}

function invalidateChatSummaries(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: CHAT_CONTACTS_QUERY_KEY });
  void queryClient.invalidateQueries({ queryKey: CHAT_UNREAD_QUERY_KEY });
}

/** Keeps chat threads, contact previews, and unread badges in sync via Supabase Realtime. */
export function useChatRealtime() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!user?.id) return;

    const userId = user.id;

    const handleChange = (payload: RealtimePostgresChangesPayload<ChatMessage>) => {
      applyMessageToThreadCache(queryClient, userId, payload);
      invalidateChatSummaries(queryClient);
    };

    const channel = supabase
      .channel(`chat-realtime-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_messages",
          filter: `recipient_id=eq.${userId}`,
        },
        handleChange,
      )
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "chat_messages",
          filter: `sender_id=eq.${userId}`,
        },
        handleChange,
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [user?.id, queryClient]);
}
