import { useState, useEffect } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { useChatContacts } from "@/hooks/useChatContacts";
import { useChatUnreadCount } from "@/hooks/useChatUnreadCount";
import { OPEN_CHAT_EVENT, setChatWidgetState } from "@/lib/chatWidgetEvents";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import {
  Headphones,
  X,
  MessageCircle,
  HelpCircle,
  ChevronRight,
  ExternalLink,
} from "lucide-react";
import { ChatThreadPanel } from "./ChatThreadPanel";
import { isPlatformChatUser, SUPPORT_FAQ } from "@/lib/liveChat";
import logoImg from "@/assets/logo.png";
import whatsappIcon from "@/assets/whatsapp.svg";

type HubView = "home" | "history" | "faq" | "chat";

export function LiveChatWidget() {
  const { user, role } = useAuth();
  const { whatsappGroupLink } = usePlatformDefaults();
  const { data: contacts = [] } = useChatContacts();
  const unreadCount = useChatUnreadCount();

  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<HubView>("home");
  const [selectedContactId, setSelectedContactId] = useState<string | null>(null);

  if (!user || !isPlatformChatUser(role)) return null;

  const selectedContact = contacts.find((c) => c.id === selectedContactId);
  const historyContacts = contacts.filter((c) => c.lastMessage);

  const openChat = (adminId: string) => {
    setSelectedContactId(adminId);
    setView("chat");
  };

  const goHome = () => {
    setView("home");
    setSelectedContactId(null);
  };

  useEffect(() => {
    setChatWidgetState(isOpen, view === "chat" ? selectedContactId : null);
  }, [isOpen, view, selectedContactId]);

  useEffect(() => {
    const onOpenChat = (event: Event) => {
      const contactId = (event as CustomEvent<{ contactId: string }>).detail?.contactId;
      if (!contactId) return;
      setIsOpen(true);
      setSelectedContactId(contactId);
      setView("chat");
    };
    window.addEventListener(OPEN_CHAT_EVENT, onOpenChat);
    return () => window.removeEventListener(OPEN_CHAT_EVENT, onOpenChat);
  }, []);

  return (
    <div className="fixed bottom-20 right-4 z-50 md:bottom-4">
      {!isOpen ? (
        <Button
          onClick={() => setIsOpen(true)}
          className="relative h-14 w-14 rounded-full shadow-lg"
          size="icon"
        >
          <Headphones className="h-6 w-6" />
          {unreadCount > 0 && (
            <span className="absolute -right-1 -top-1 flex h-6 min-w-6 items-center justify-center rounded-full bg-destructive px-1 text-xs font-bold text-destructive-foreground">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          )}
        </Button>
      ) : (
        <div className="flex h-[520px] w-[360px] flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl sm:w-[400px]">
          <div className="flex items-center justify-between bg-gradient-to-r from-primary to-primary/80 px-4 py-3 text-primary-foreground">
            <div className="flex items-center gap-2">
              <Headphones className="h-5 w-5" />
              <span className="font-semibold">
                {view === "chat" && selectedContact
                  ? selectedContact.full_name || "Support"
                  : view === "history"
                    ? "Chat history"
                    : view === "faq"
                      ? "FAQ"
                      : "Live Support"}
              </span>
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/20"
              onClick={() => {
                if (view !== "home") goHome();
                else setIsOpen(false);
              }}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {view === "home" && (
            <>
              <div className="border-b px-3 py-3">
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  Platform admins
                </p>
                <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-thin">
                  {contacts.map((admin) => (
                    <button
                      key={admin.id}
                      type="button"
                      onClick={() => openChat(admin.id)}
                      className="flex w-[72px] shrink-0 flex-col items-center gap-1.5"
                    >
                      <div className="relative">
                        <Avatar className="h-14 w-14 border-2 border-primary/20 ring-2 ring-transparent transition-all hover:ring-primary/30">
                          <AvatarImage src={admin.avatar_url || logoImg} />
                          <AvatarFallback className="text-xs">AD</AvatarFallback>
                        </Avatar>
                        {(admin.unreadCount || 0) > 0 && (
                          <span className="absolute -right-0.5 -top-0.5 h-4 min-w-4 rounded-full bg-destructive px-1 text-[10px] font-bold text-white">
                            {admin.unreadCount}
                          </span>
                        )}
                      </div>
                      <span className="line-clamp-2 text-center text-[10px] font-medium leading-tight">
                        {admin.full_name?.trim()?.split(" ")[0] || "Admin"}
                      </span>
                    </button>
                  ))}
                  {contacts.length === 0 && (
                    <p className="py-4 text-xs text-muted-foreground">No admins available</p>
                  )}
                </div>
              </div>

              <div className="flex-1 p-2">
                <HubMenuItem
                  icon={MessageCircle}
                  title="Chat history"
                  hint="Continue past conversations"
                  badge={historyContacts.length > 0 ? String(historyContacts.length) : undefined}
                  onClick={() => setView("history")}
                />
                <HubMenuItem
                  icon={HelpCircle}
                  title="FAQ"
                  hint="Quick answers before you chat"
                  onClick={() => setView("faq")}
                />
                <HubMenuItem
                  imageSrc={whatsappIcon}
                  imageAlt="WhatsApp"
                  title="Join WhatsApp community"
                  hint="Updates, tips & announcements"
                  onClick={() => {
                    if (whatsappGroupLink) {
                      window.open(whatsappGroupLink, "_blank", "noopener,noreferrer");
                    }
                  }}
                  external={!!whatsappGroupLink}
                  disabled={!whatsappGroupLink}
                />
              </div>
            </>
          )}

          {view === "history" && (
            <ScrollArea className="flex-1 p-2">
              {historyContacts.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  No conversations yet. Tap an admin above to start.
                </p>
              ) : (
                historyContacts.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => openChat(c.id)}
                    className="mb-1 flex w-full items-center gap-3 rounded-xl p-3 text-left hover:bg-muted"
                  >
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={c.avatar_url || logoImg} />
                      <AvatarFallback>AD</AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">{c.full_name}</span>
                        {c.lastMessageTime && (
                          <span className="shrink-0 text-[10px] text-muted-foreground">
                            {format(new Date(c.lastMessageTime), "MMM d")}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">{c.lastMessage}</p>
                    </div>
                    {(c.unreadCount || 0) > 0 && (
                      <Badge variant="destructive" className="shrink-0">
                        {c.unreadCount}
                      </Badge>
                    )}
                  </button>
                ))
              )}
            </ScrollArea>
          )}

          {view === "faq" && (
            <ScrollArea className="flex-1 p-3">
              <div className="space-y-2">
                {SUPPORT_FAQ.map((item) => (
                  <div key={item.id} className="rounded-xl border bg-card p-3">
                    <p className="text-sm font-semibold">{item.question}</p>
                    <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{item.answer}</p>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}

          {view === "chat" && selectedContact && (
            <ChatThreadPanel
              contact={selectedContact}
              onBack={goHome}
              requireTopicOnNewChat
              className="flex-1"
              messagesHeight="h-[300px]"
            />
          )}
        </div>
      )}
    </div>
  );
}

function HubMenuItem({
  icon: Icon,
  imageSrc,
  imageAlt,
  title,
  hint,
  badge,
  onClick,
  external,
  disabled,
}: {
  icon?: React.ElementType;
  imageSrc?: string;
  imageAlt?: string;
  title: string;
  hint: string;
  badge?: string;
  onClick: () => void;
  external?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "mb-1 flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors",
        disabled ? "cursor-not-allowed opacity-50" : "hover:bg-muted"
      )}
    >
      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary overflow-hidden">
        {imageSrc ? (
          <img src={imageSrc} alt={imageAlt || title} className="h-6 w-6 object-contain" />
        ) : Icon ? (
          <Icon className="h-5 w-5" />
        ) : null}
      </div>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-semibold">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {badge && (
        <Badge variant="secondary" className="shrink-0">
          {badge}
        </Badge>
      )}
      {external ? (
        <ExternalLink className="h-4 w-4 shrink-0 text-muted-foreground" />
      ) : (
        <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
      )}
    </button>
  );
}
