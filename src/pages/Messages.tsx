import { useMemo, useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Navigate } from "react-router-dom";
import { useChatContacts } from "@/hooks/useChatContacts";
import { ChatThreadPanel } from "@/components/chat/ChatThreadPanel";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { MessageSquarePlus, Search, User } from "lucide-react";
import { isPlatformChatAdmin } from "@/lib/liveChat";
import type { ChatContact } from "@/types/chat";

export default function Messages() {
  const { role } = useAuth();
  const { data: contacts = [], isLoading } = useChatContacts();
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [newChatOpen, setNewChatOpen] = useState(false);
  const [newChatSearch, setNewChatSearch] = useState("");

  if (!isPlatformChatAdmin(role)) {
    return <Navigate to="/dashboard" replace />;
  }

  const filtered = useMemo(() => {
    let list = contacts;
    if (tab === "unread") list = list.filter((c) => (c.unreadCount || 0) > 0);
    const q = search.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (c) =>
        c.full_name?.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [contacts, tab, search]);

  const unreadTotal = contacts.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const selected = contacts.find((c) => c.id === selectedId) ?? null;

  const pickContact = (contact: ChatContact) => {
    setSelectedId(contact.id);
    setNewChatOpen(false);
  };

  const newChatCandidates = useMemo(() => {
    const q = newChatSearch.trim().toLowerCase();
    return contacts.filter(
      (c) =>
        !q ||
        c.full_name?.toLowerCase().includes(q) ||
        c.email.toLowerCase().includes(q)
    );
  }, [contacts, newChatSearch]);

  return (
    <div className="mx-auto flex h-[calc(100vh-8rem)] max-w-6xl flex-col gap-4 md:h-[calc(100vh-6rem)]">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Messages</h1>
          <p className="text-sm text-muted-foreground">
            Chat with platform users — unread replies need your attention.
          </p>
        </div>
        <Dialog open={newChatOpen} onOpenChange={setNewChatOpen}>
          <DialogTrigger asChild>
            <Button className="gap-2">
              <MessageSquarePlus className="h-4 w-4" />
              New message
            </Button>
          </DialogTrigger>
          <DialogContent className="max-w-md">
            <DialogHeader>
              <DialogTitle>Start chat with a user</DialogTitle>
            </DialogHeader>
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={newChatSearch}
                onChange={(e) => setNewChatSearch(e.target.value)}
                placeholder="Search by name or email..."
                className="pl-9"
              />
            </div>
            <ScrollArea className="max-h-64">
              <div className="space-y-1 pr-2">
                {newChatCandidates.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => pickContact(c)}
                    className="flex w-full items-center gap-3 rounded-lg p-2 text-left hover:bg-muted"
                  >
                    <Avatar className="h-9 w-9">
                      <AvatarImage src={c.avatar_url || undefined} />
                      <AvatarFallback>
                        <User className="h-4 w-4" />
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium">{c.full_name || c.email}</p>
                      <p className="truncate text-xs text-muted-foreground">{c.email}</p>
                    </div>
                  </button>
                ))}
                {newChatCandidates.length === 0 && (
                  <p className="py-6 text-center text-sm text-muted-foreground">No users found</p>
                )}
              </div>
            </ScrollArea>
          </DialogContent>
        </Dialog>
      </div>

      <div className="flex min-h-0 flex-1 overflow-hidden rounded-2xl border bg-card shadow-sm">
        <div className="flex w-full flex-col border-r md:w-80 lg:w-96">
          <div className="space-y-3 border-b p-3">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search users..."
                className="pl-9"
              />
            </div>
            <Tabs value={tab} onValueChange={(v) => setTab(v as "all" | "unread")}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="unread" className="gap-1.5">
                  Unread
                  {unreadTotal > 0 && (
                    <Badge variant="destructive" className="h-5 min-w-5 px-1 text-[10px]">
                      {unreadTotal}
                    </Badge>
                  )}
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <ScrollArea className="flex-1">
            {isLoading ? (
              <p className="p-4 text-sm text-muted-foreground">Loading...</p>
            ) : filtered.length === 0 ? (
              <p className="p-6 text-center text-sm text-muted-foreground">
                {tab === "unread" ? "No unread messages" : "No conversations yet"}
              </p>
            ) : (
              <div className="p-2">
                {filtered.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setSelectedId(c.id)}
                    className={cn(
                      "mb-1 flex w-full items-center gap-3 rounded-xl p-3 text-left transition-colors",
                      selectedId === c.id ? "bg-primary/10 border border-primary/20" : "hover:bg-muted"
                    )}
                  >
                    <Avatar className="h-10 w-10">
                      <AvatarImage src={c.avatar_url || undefined} />
                      <AvatarFallback>
                        <User className="h-4 w-4" />
                      </AvatarFallback>
                    </Avatar>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-sm font-medium">
                          {c.full_name || c.email.split("@")[0]}
                        </span>
                        {c.lastMessageTime && (
                          <span className="shrink-0 text-[10px] text-muted-foreground">
                            {format(new Date(c.lastMessageTime), "MMM d")}
                          </span>
                        )}
                      </div>
                      <p className="truncate text-xs text-muted-foreground">
                        {c.lastMessage || "No messages yet"}
                      </p>
                    </div>
                    {(c.unreadCount || 0) > 0 && (
                      <Badge variant="destructive">{c.unreadCount}</Badge>
                    )}
                  </button>
                ))}
              </div>
            )}
          </ScrollArea>
        </div>

        <div className="hidden min-w-0 flex-1 flex-col md:flex">
          {selected ? (
            <ChatThreadPanel
              contact={selected}
              messagesHeight="flex-1 min-h-0"
              className="h-full"
            />
          ) : (
            <div className="flex flex-1 flex-col items-center justify-center text-muted-foreground">
              <MessageSquarePlus className="mb-3 h-12 w-12 opacity-30" />
              <p className="text-sm font-medium">Select a conversation</p>
              <p className="text-xs">Or start a new message with a user</p>
            </div>
          )}
        </div>
      </div>

      {selected && (
        <div className="fixed inset-x-0 bottom-0 top-auto z-40 flex h-[70vh] flex-col border-t bg-background md:hidden">
          <ChatThreadPanel contact={selected} onBack={() => setSelectedId(null)} messagesHeight="flex-1" />
        </div>
      )}
    </div>
  );
}
