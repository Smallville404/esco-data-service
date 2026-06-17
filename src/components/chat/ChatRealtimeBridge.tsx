import { useChatRealtime } from "@/hooks/useChatRealtime";
import { useChatMessagePreview } from "@/hooks/useChatMessagePreview";
import { ChatMessagePreviewPopup } from "@/components/chat/ChatMessagePreviewPopup";

/** Mount once in the app shell so chat pages stay live without duplicate subscriptions. */
export function ChatRealtimeBridge() {
  useChatRealtime();
  const { preview, visible, dismiss } = useChatMessagePreview();

  return preview ? (
    <ChatMessagePreviewPopup preview={preview} visible={visible} onDismiss={dismiss} />
  ) : null;
}
