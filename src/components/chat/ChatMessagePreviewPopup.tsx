import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { openChatWidget } from "@/lib/chatWidgetEvents";
import type { ChatMessagePreviewData } from "@/hooks/useChatMessagePreview";
import { MessageCircle, X } from "lucide-react";
import logoImg from "@/assets/logo.png";

interface ChatMessagePreviewPopupProps {
  preview: ChatMessagePreviewData;
  visible: boolean;
  onDismiss: () => void;
}

function previewText(message: string, max = 100) {
  const trimmed = message.trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max).trim()}…`;
}

export function ChatMessagePreviewPopup({
  preview,
  visible,
  onDismiss,
}: ChatMessagePreviewPopupProps) {
  const { message, senderName, senderAvatar } = preview;

  const openThread = () => {
    onDismiss();
    openChatWidget(message.sender_id);
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className={cn(
        "chat-message-preview fixed z-[60] w-[min(100vw-2rem,22rem)]",
        "bottom-[calc(5.75rem+env(safe-area-inset-bottom,0px))] right-4 md:bottom-24",
      )}
    >
      <div
        className={cn(
          "chat-message-preview-card cursor-pointer overflow-hidden rounded-2xl border border-[#f97316]/20 bg-white shadow-[0_12px_40px_rgba(67,89,113,0.22)]",
          "transition-all duration-300 ease-out dark:border-primary/30 dark:bg-card",
          visible
            ? "translate-y-0 scale-100 opacity-100"
            : "pointer-events-none translate-y-3 scale-[0.97] opacity-0",
        )}
        onClick={openThread}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            openThread();
          }
        }}
        tabIndex={0}
      >
        <div className="flex items-center gap-2 border-b border-[#f97316]/10 bg-gradient-to-r from-[#f97316]/10 to-[#f97316]/5 px-3 py-2 dark:from-primary/15 dark:to-primary/5">
          <MessageCircle className="h-4 w-4 shrink-0 text-[#f97316] dark:text-primary" />
          <span className="flex-1 text-xs font-bold uppercase tracking-wide text-[#f97316] dark:text-primary">
            New message
          </span>
          <button
            type="button"
            className="rounded-lg p-1 text-[#697a8d] transition-colors hover:bg-black/5 hover:text-[#233446] dark:hover:bg-white/10"
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            aria-label="Dismiss preview"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex gap-3 p-3">
          <Avatar className="h-11 w-11 shrink-0 border-2 border-[#f97316]/15">
            <AvatarImage src={senderAvatar || logoImg} alt={senderName} />
            <AvatarFallback className="bg-[#f97316]/10 text-xs font-bold text-[#f97316]">
              {senderName.charAt(0).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-extrabold text-[#233446] dark:text-foreground">
              {senderName}
            </p>
            <p className="mt-1 line-clamp-3 text-sm leading-snug text-[#566a7f] dark:text-muted-foreground">
              {previewText(message.message)}
            </p>
            <p className="mt-2 text-[11px] font-semibold text-[#f97316] dark:text-primary">
              Tap to reply
            </p>
          </div>
        </div>

        <div className="chat-message-preview-progress h-0.5 origin-left bg-[#f97316]/20 dark:bg-primary/20">
          <div className="chat-message-preview-progress-bar h-full bg-[#f97316] dark:bg-primary" />
        </div>
      </div>
    </div>
  );
}
