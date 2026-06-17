import { useCallback, useEffect, useRef, useState } from "react";
import type { RealtimePostgresChangesPayload } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { shouldSkipChatPreview } from "@/lib/chatWidgetEvents";
import { isPlatformChatUser } from "@/lib/liveChat";
import type { ChatMessage } from "@/types/chat";

const PREVIEW_DURATION_MS = 5500;

export interface ChatMessagePreviewData {
  message: ChatMessage;
  senderName: string;
  senderAvatar: string | null;
}

export function useChatMessagePreview() {
  const { user, role } = useAuth();
  const [preview, setPreview] = useState<ChatMessagePreviewData | null>(null);
  const [visible, setVisible] = useState(false);
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (dismissTimer.current) clearTimeout(dismissTimer.current);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    dismissTimer.current = null;
    hideTimer.current = null;
  }, []);

  const dismiss = useCallback(() => {
    setVisible(false);
    hideTimer.current = setTimeout(() => setPreview(null), 280);
  }, []);

  const showPreview = useCallback(
    (data: ChatMessagePreviewData) => {
      clearTimers();
      setPreview(data);
      requestAnimationFrame(() => setVisible(true));
      dismissTimer.current = setTimeout(() => dismiss(), PREVIEW_DURATION_MS);
    },
    [clearTimers, dismiss],
  );

  useEffect(() => {
    if (!user?.id || !isPlatformChatUser(role)) return;

    const userId = user.id;

    const handleInsert = async (payload: RealtimePostgresChangesPayload<ChatMessage>) => {
      const row = payload.new as ChatMessage | undefined;
      if (!row || row.recipient_id !== userId || row.sender_id === userId) return;
      if (shouldSkipChatPreview(row.sender_id)) return;

      const { data: sender } = await supabase
        .from("profiles")
        .select("full_name, email, avatar_url")
        .eq("id", row.sender_id)
        .maybeSingle();

      showPreview({
        message: row,
        senderName: sender?.full_name?.trim() || sender?.email?.split("@")[0] || "Support",
        senderAvatar: sender?.avatar_url ?? null,
      });
    };

    const channel = supabase
      .channel(`chat-preview-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "chat_messages",
          filter: `recipient_id=eq.${userId}`,
        },
        handleInsert,
      )
      .subscribe();

    return () => {
      clearTimers();
      void supabase.removeChannel(channel);
    };
  }, [user?.id, role, showPreview, clearTimers]);

  return { preview, visible, dismiss };
}
