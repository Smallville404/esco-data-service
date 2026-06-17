import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Megaphone, Loader2, Users, UserCheck, Search } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface Admin {
  id: string;
  full_name: string | null;
  email: string;
  avatar_url: string | null;
}

interface BroadcastMessageDialogProps {
  variant?: "button" | "icon";
}

export function BroadcastMessageDialog({ variant = "button" }: BroadcastMessageDialogProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isOpen, setIsOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [selectedAdmins, setSelectedAdmins] = useState<Set<string>>(new Set());
  const [selectAll, setSelectAll] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");

  // Fetch all admins
  const { data: admins, isLoading: adminsLoading } = useQuery({
    queryKey: ["all-admins-for-broadcast"],
    queryFn: async () => {
      const allAdmins: Admin[] = [];
      const batchSize = 1000;
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, email, avatar_url")
          .eq("role", "admin")
          .order("full_name", { ascending: true })
          .range(offset, offset + batchSize - 1);
        if (error) throw error;

        if (data && data.length > 0) {
          allAdmins.push(...(data as Admin[]));
          offset += batchSize;
          hasMore = data.length === batchSize;
        } else {
          hasMore = false;
        }
      }

      return allAdmins;
    },
    enabled: isOpen,
  });

  const filteredAdmins = admins?.filter(admin => 
    admin.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    admin.email.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleSelectAll = (checked: boolean) => {
    setSelectAll(checked);
    if (checked && admins) {
      setSelectedAdmins(new Set(admins.map(a => a.id)));
    } else {
      setSelectedAdmins(new Set());
    }
  };

  const handleSelectAdmin = (adminId: string, checked: boolean) => {
    const newSelected = new Set(selectedAdmins);
    if (checked) {
      newSelected.add(adminId);
    } else {
      newSelected.delete(adminId);
    }
    setSelectedAdmins(newSelected);
    setSelectAll(admins ? newSelected.size === admins.length : false);
  };

  const broadcastMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id || selectedAdmins.size === 0 || !message.trim()) {
        throw new Error("Invalid broadcast parameters");
      }

      // Send message to each selected admin
      const messages = Array.from(selectedAdmins).map(recipientId => ({
        sender_id: user.id,
        recipient_id: recipientId,
        message: message.trim(),
      }));

      const { error } = await supabase
        .from("chat_messages")
        .insert(messages);

      if (error) throw error;
      
      return { count: selectedAdmins.size };
    },
    onSuccess: (data) => {
      toast({
        title: "Broadcast sent",
        description: `Message sent to ${data.count} admin${data.count > 1 ? "s" : ""} successfully.`,
      });
      queryClient.invalidateQueries({ queryKey: ["chat-messages"] });
      queryClient.invalidateQueries({ queryKey: ["chat-contacts"] });
      setIsOpen(false);
      setMessage("");
      setSelectedAdmins(new Set());
      setSelectAll(false);
    },
    onError: (error) => {
      toast({
        title: "Failed to send",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const getInitials = (name: string | null | undefined, email: string) => {
    if (name) {
      return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
    }
    return email.slice(0, 2).toUpperCase();
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        {variant === "icon" ? (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 text-primary-foreground hover:bg-primary-foreground/20 rounded-full"
            title="Broadcast Message"
          >
            <Megaphone className="h-4 w-4" />
          </Button>
        ) : (
          <Button variant="outline" size="sm" className="gap-2">
            <Megaphone className="h-4 w-4" />
            Broadcast
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-primary" />
            Broadcast Message
          </DialogTitle>
          <DialogDescription>
            Send a support message to all admins or select specific recipients.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Message Input */}
          <div className="space-y-2">
            <Label htmlFor="broadcast-message">Message</Label>
            <Textarea
              id="broadcast-message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your message here..."
              rows={3}
              className="resize-none"
            />
          </div>

          {/* Recipient Selection */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Recipients</Label>
              <Badge variant="secondary" className="text-xs">
                {selectedAdmins.size} selected
              </Badge>
            </div>

            {/* Search */}
            <div className="relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search admins..."
                className="pl-9 h-9"
              />
            </div>

            {/* Select All */}
            <div className="flex items-center gap-2 p-2 rounded-lg bg-muted/50 border">
              <Checkbox
                id="select-all"
                checked={selectAll}
                onCheckedChange={handleSelectAll}
              />
              <label
                htmlFor="select-all"
                className="flex items-center gap-2 text-sm font-medium cursor-pointer flex-1"
              >
                <Users className="h-4 w-4 text-muted-foreground" />
                Select All Admins
                {admins && (
                  <Badge variant="outline" className="text-xs">
                    {admins.length}
                  </Badge>
                )}
              </label>
            </div>

            {/* Admin List */}
            <ScrollArea className="h-48 border rounded-lg">
              {adminsLoading ? (
                <div className="flex items-center justify-center h-full">
                  <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
                </div>
              ) : filteredAdmins && filteredAdmins.length > 0 ? (
                <div className="p-2 space-y-1">
                  {filteredAdmins.map((admin) => (
                    <div
                      key={admin.id}
                      className={`flex items-center gap-3 p-2 rounded-lg transition-colors ${
                        selectedAdmins.has(admin.id) ? "bg-primary/10" : "hover:bg-muted"
                      }`}
                    >
                      <Checkbox
                        id={`admin-${admin.id}`}
                        checked={selectedAdmins.has(admin.id)}
                        onCheckedChange={(checked) => handleSelectAdmin(admin.id, !!checked)}
                      />
                      <Avatar className="h-8 w-8">
                        <AvatarImage src={admin.avatar_url || undefined} />
                        <AvatarFallback className="text-xs bg-muted">
                          {getInitials(admin.full_name, admin.email)}
                        </AvatarFallback>
                      </Avatar>
                      <label
                        htmlFor={`admin-${admin.id}`}
                        className="flex-1 min-w-0 cursor-pointer"
                      >
                        <p className="text-sm font-medium truncate">
                          {admin.full_name || admin.email.split("@")[0]}
                        </p>
                        <p className="text-xs text-muted-foreground truncate">
                          {admin.email}
                        </p>
                      </label>
                      {selectedAdmins.has(admin.id) && (
                        <UserCheck className="h-4 w-4 text-primary shrink-0" />
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="flex items-center justify-center h-full text-sm text-muted-foreground">
                  {searchQuery ? "No admins found" : "No admins available"}
                </div>
              )}
            </ScrollArea>
          </div>

          {/* Send Button */}
          <Button
            onClick={() => broadcastMutation.mutate()}
            disabled={!message.trim() || selectedAdmins.size === 0 || broadcastMutation.isPending}
            className="w-full gap-2"
          >
            {broadcastMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Megaphone className="h-4 w-4" />
                Send to {selectedAdmins.size} Admin{selectedAdmins.size !== 1 ? "s" : ""}
              </>
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
