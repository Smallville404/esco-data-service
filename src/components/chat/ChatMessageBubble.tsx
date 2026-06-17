import { format } from "date-fns";
import { Check, CheckCheck, ExternalLink, FileText } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { isImageAttachment } from "@/lib/liveChat";

export interface ChatBubbleMessage {
  id: string;
  sender_id: string;
  message: string;
  attachment_url?: string | null;
  read: boolean;
  created_at: string;
}

interface ChatMessageBubbleProps {
  msg: ChatBubbleMessage;
  isOwn: boolean;
  showTimestamp?: boolean;
  contactAvatar?: string | null;
  contactInitials: string;
}

export function ChatMessageBubble({
  msg,
  isOwn,
  showTimestamp,
  contactName,
  contactAvatar,
  contactInitials,
}: ChatMessageBubbleProps) {
  const attachment = msg.attachment_url?.trim();

  return (
    <div>
      {showTimestamp && (
        <div className="mb-2 flex justify-center">
          <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] text-muted-foreground">
            {format(new Date(msg.created_at), "MMM d, h:mm a")}
          </span>
        </div>
      )}
      <div
        className={cn(
          "flex animate-in slide-in-from-bottom-2 items-end gap-2 duration-200",
          isOwn ? "justify-end" : "justify-start"
        )}
      >
        {!isOwn && (
          <Avatar className="h-6 w-6">
            <AvatarImage src={contactAvatar || undefined} />
            <AvatarFallback className="text-[10px]">{contactInitials}</AvatarFallback>
          </Avatar>
        )}
        <div
          className={cn(
            "max-w-[78%] rounded-2xl px-3 py-2 shadow-sm",
            isOwn
              ? "rounded-br-md bg-primary text-primary-foreground"
              : "rounded-bl-md bg-muted"
          )}
        >
          {attachment && isImageAttachment(attachment) && (
            <a href={attachment} target="_blank" rel="noopener noreferrer" className="mb-2 block">
              <img
                src={attachment}
                alt="Chat attachment"
                className="max-h-40 w-full rounded-lg object-cover"
              />
            </a>
          )}
          {attachment && !isImageAttachment(attachment) && (
            <a
              href={attachment}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                "mb-2 flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium",
                isOwn
                  ? "border-primary-foreground/20 bg-primary-foreground/10"
                  : "border-border bg-background"
              )}
            >
              <FileText className="h-4 w-4 shrink-0" />
              <span className="truncate">View attachment</span>
              <ExternalLink className="h-3 w-3 shrink-0 opacity-70" />
            </a>
          )}
          {msg.message.trim() && (
            <p className="whitespace-pre-wrap text-sm leading-relaxed">{msg.message}</p>
          )}
          <div className={cn("mt-1 flex items-center gap-1", isOwn ? "justify-end" : "justify-start")}>
            <span
              className={cn(
                "text-[10px]",
                isOwn ? "text-primary-foreground/60" : "text-muted-foreground"
              )}
            >
              {format(new Date(msg.created_at), "h:mm a")}
            </span>
            {isOwn &&
              (msg.read ? (
                <CheckCheck className="h-3 w-3 text-primary-foreground/60" />
              ) : (
                <Check className="h-3 w-3 text-primary-foreground/40" />
              ))}
          </div>
        </div>
      </div>
    </div>
  );
}
