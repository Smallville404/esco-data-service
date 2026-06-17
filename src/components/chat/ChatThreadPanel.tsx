import { useState, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { cn } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { Loader2, Send, Smile, Paperclip, X, ArrowLeft } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChatMessageBubble } from "./ChatMessageBubble";
import {
  CHAT_ATTACHMENT_ACCEPT,
  formatTopicMessage,
  LIVE_CHAT_TOPICS,
  uploadChatAttachment,
  type LiveChatTopic,
} from "@/lib/liveChat";
import type { ChatContact, ChatMessage } from "@/types/chat";
import { CHAT_CONTACTS_QUERY_KEY } from "@/hooks/useChatContacts";
import { CHAT_UNREAD_QUERY_KEY } from "@/hooks/useChatUnreadCount";
import { chatMessagesQueryKey } from "@/hooks/useChatRealtime";
import logoImg from "@/assets/logo.png";

const EMOJI_LIST = ["😀", "😊", "👍", "🙏", "❤️", "✨", "🎉", "👋"];

interface ChatThreadPanelProps {
  contact: ChatContact;
  onBack?: () => void;
  requireTopicOnNewChat?: boolean;
  className?: string;
  messagesHeight?: string;
}

export function ChatThreadPanel({
  contact,
  onBack,
  requireTopicOnNewChat = false,
  className,
  messagesHeight = "h-[360px]",
}: ChatThreadPanelProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [newMessage, setNewMessage] = useState("");
  const [selectedTopic, setSelectedTopic] = useState<LiveChatTopic | null>(null);
  const [topicConfirmed, setTopicConfirmed] = useState(false);
  const [pendingAttachment, setPendingAttachment] = useState<File | null>(null);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);

  const contactId = contact.id;

  const { data: messages = [], isLoading } = useQuery({
    queryKey: chatMessagesQueryKey(user?.id ?? "", contactId),
    queryFn: async () => {
      if (!user?.id || !contactId) return [];
      const { data, error } = await supabase
        .from("chat_messages")
        .select("*")
        .or(
          `and(sender_id.eq.${user.id},recipient_id.eq.${contactId}),and(sender_id.eq.${contactId},recipient_id.eq.${user.id})`
        )
        .order("created_at", { ascending: true });
      if (error) throw error;
      return data as ChatMessage[];
    },
    enabled: !!user?.id && !!contactId,
    staleTime: 60_000,
  });

  const hasHistory = messages.length > 0;
  const showTopicGate = requireTopicOnNewChat && !hasHistory && !topicConfirmed;

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, showTopicGate]);

  useEffect(() => {
    if (!user?.id || !contactId) return;
    const unread = messages.filter((m) => m.recipient_id === user.id && !m.read);
    if (unread.length === 0) return;
    supabase
      .from("chat_messages")
      .update({ read: true })
      .in(
        "id",
        unread.map((m) => m.id)
      )
      .then(() => {
        queryClient.invalidateQueries({ queryKey: CHAT_CONTACTS_QUERY_KEY });
        queryClient.invalidateQueries({ queryKey: CHAT_UNREAD_QUERY_KEY });
      });
  }, [messages, user?.id, contactId, queryClient]);

  const sendMutation = useMutation({
    mutationFn: async ({ message, attachmentUrl }: { message: string; attachmentUrl?: string | null }) => {
      if (!user?.id) throw new Error("Not signed in");
      const body = message.trim() || (attachmentUrl ? "📎 Sent an attachment" : "");
      if (!body && !attachmentUrl) throw new Error("Empty message");

      const { error } = await supabase.from("chat_messages").insert({
        sender_id: user.id,
        recipient_id: contactId,
        message: body,
        attachment_url: attachmentUrl || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      setNewMessage("");
      setSelectedTopic(null);
      setTopicConfirmed(true);
      setPendingAttachment(null);
      queryClient.invalidateQueries({ queryKey: chatMessagesQueryKey(user?.id ?? "", contactId) });
      queryClient.invalidateQueries({ queryKey: CHAT_CONTACTS_QUERY_KEY });
    },
  });

  const handleSend = async () => {
    let attachmentUrl: string | null = null;
    if (pendingAttachment && user?.id) {
      setIsUploadingAttachment(true);
      try {
        attachmentUrl = await uploadChatAttachment(pendingAttachment, user.id);
      } catch (error) {
        toast({
          title: "Upload failed",
          description: error instanceof Error ? error.message : "Could not upload file",
          variant: "destructive",
        });
        setIsUploadingAttachment(false);
        return;
      }
      setIsUploadingAttachment(false);
    }

    let text = newMessage.trim();
    if (selectedTopic && !text) text = formatTopicMessage(selectedTopic);
    else if (selectedTopic && text) text = formatTopicMessage(selectedTopic, text);

    if (!text && !attachmentUrl) return;
    sendMutation.mutate({ message: text, attachmentUrl });
  };

  const confirmTopic = (topic: LiveChatTopic) => {
    setSelectedTopic(topic);
    setTopicConfirmed(true);
    setNewMessage(topic.starter);
  };

  const getInitials = (name: string | null | undefined, email: string) => {
    if (name) return name.split(" ").map((n) => n[0]).join("").toUpperCase().slice(0, 2);
    return email.slice(0, 2).toUpperCase();
  };

  return (
    <div className={cn("flex min-h-0 flex-1 flex-col", className)}>
      <div className="flex items-center gap-2 border-b px-3 py-2.5">
        {onBack && (
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0" onClick={onBack}>
            <ArrowLeft className="h-4 w-4" />
          </Button>
        )}
        <Avatar className="h-9 w-9">
          <AvatarImage src={contact.isPlatformAdmin ? contact.avatar_url || logoImg : contact.avatar_url || undefined} />
          <AvatarFallback className="text-xs">
            {getInitials(contact.full_name, contact.email)}
          </AvatarFallback>
        </Avatar>
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{contact.full_name || contact.email}</p>
          <p className="text-xs text-muted-foreground">
            {contact.isPlatformAdmin ? "Platform Admin" : "Platform User"}
          </p>
        </div>
      </div>

      {showTopicGate ? (
        <ScrollArea className={cn("p-4", messagesHeight)}>
          <p className="mb-3 text-sm font-medium">What do you need help with?</p>
          <p className="mb-4 text-xs text-muted-foreground">
            Choose a topic to start your conversation with this admin.
          </p>
          <div className="grid gap-2">
            {LIVE_CHAT_TOPICS.map((topic) => (
              <button
                key={topic.id}
                type="button"
                onClick={() => confirmTopic(topic)}
                className="rounded-xl border border-border bg-card px-3 py-2.5 text-left text-sm transition-colors hover:border-primary/40 hover:bg-primary/5"
              >
                <span className="font-medium">{topic.label}</span>
                <p className="mt-0.5 text-xs text-muted-foreground line-clamp-2">{topic.starter}</p>
              </button>
            ))}
          </div>
        </ScrollArea>
      ) : (
        <>
          <ScrollArea className={cn("min-h-0 flex-1 p-4", messagesHeight)}>
            {isLoading ? (
              <div className="flex h-full items-center justify-center">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : messages.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center text-center text-muted-foreground">
                <p className="text-sm font-medium">No messages yet</p>
                <p className="mt-1 max-w-[220px] text-xs">Send your first message below.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {messages.map((msg, idx) => {
                  const isOwn = msg.sender_id === user?.id;
                  const showTime =
                    idx === 0 ||
                    new Date(msg.created_at).getTime() - new Date(messages[idx - 1].created_at).getTime() > 300000;
                  return (
                    <ChatMessageBubble
                      key={msg.id}
                      msg={msg}
                      isOwn={isOwn}
                      showTimestamp={showTime}
                      contactAvatar={contact.avatar_url}
                      contactInitials={getInitials(contact.full_name, contact.email)}
                    />
                  );
                })}
                <div ref={messagesEndRef} />
              </div>
            )}
          </ScrollArea>

          <div className="border-t bg-muted/30 p-3">
            {pendingAttachment && (
              <div className="mb-2 flex items-center justify-between rounded-lg border bg-background px-3 py-2 text-xs">
                <span className="truncate">{pendingAttachment.name}</span>
                <button type="button" onClick={() => setPendingAttachment(null)}>
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handleSend();
              }}
              className="flex items-center gap-1.5"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={CHAT_ATTACHMENT_ACCEPT}
                className="hidden"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) setPendingAttachment(file);
                  e.target.value = "";
                }}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-9 w-9 shrink-0 rounded-full"
                onClick={() => fileInputRef.current?.click()}
              >
                <Paperclip className="h-4 w-4" />
              </Button>
              <Popover open={showEmojiPicker} onOpenChange={setShowEmojiPicker}>
                <PopoverTrigger asChild>
                  <Button type="button" variant="ghost" size="icon" className="h-9 w-9 shrink-0 rounded-full">
                    <Smile className="h-4 w-4" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent side="top" className="w-auto p-2">
                  <div className="grid grid-cols-8 gap-1">
                    {EMOJI_LIST.map((emoji) => (
                      <button
                        key={emoji}
                        type="button"
                        className="text-lg"
                        onClick={() => {
                          setNewMessage((p) => p + emoji);
                          setShowEmojiPicker(false);
                        }}
                      >
                        {emoji}
                      </button>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
              <Input
                value={newMessage}
                onChange={(e) => setNewMessage(e.target.value)}
                placeholder="Type a message..."
                className="rounded-full"
                disabled={sendMutation.isPending || isUploadingAttachment}
              />
              <Button
                type="submit"
                size="icon"
                className="h-9 w-9 shrink-0 rounded-full"
                disabled={
                  (!newMessage.trim() && !pendingAttachment) ||
                  sendMutation.isPending ||
                  isUploadingAttachment
                }
              >
                {sendMutation.isPending || isUploadingAttachment ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Send className="h-4 w-4" />
                )}
              </Button>
            </form>
          </div>
        </>
      )}
    </div>
  );
}
