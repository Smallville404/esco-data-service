import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { Loader2, Send, Users, Megaphone } from "lucide-react";

interface AdminAnnouncementModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const TEMPLATES = [
  { id: "price_update", title: "Price Update", message: "We have updated our data bundle prices. Please check the new rates in the Purchase section." },
  { id: "maintenance", title: "Scheduled Maintenance", message: "We will be performing scheduled maintenance on [DATE]. Service may be temporarily unavailable." },
  { id: "new_feature", title: "New Feature Available", message: "We're excited to announce a new feature! Check out [FEATURE] in your dashboard." },
  { id: "promo", title: "Special Promotion", message: "Limited time offer! Get [DISCOUNT]% off on all transactions until [DATE]." },
];

export function AdminAnnouncementModal({ open, onOpenChange }: AdminAnnouncementModalProps) {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [targetType, setTargetType] = useState<"all" | "role" | "selected">("all");
  const [targetRole, setTargetRole] = useState<"agent" | "admin">("agent");
  const [selectedUsers, setSelectedUsers] = useState<string[]>([]);

  // Fetch agents linked to this admin, or all users for super admin
  const { data: users } = useQuery({
    queryKey: ["announcement-targets", user?.id, role],
    queryFn: async () => {
      if (role === "super_admin") {
        // Super admin can target all users except themselves
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, email, role")
          .neq("id", user?.id);
        if (error) throw error;
        return data;
      } else if (role === "admin") {
        // Admins can ONLY send to their linked agents (parent_id = admin's id)
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, email, role")
          .eq("parent_id", user?.id)
          .eq("role", "agent");
        if (error) throw error;
        return data;
      }
      return [];
    },
    enabled: open && !!user?.id,
  });

  const sendAnnouncementMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error("Not authenticated");
      
      let targetUserIds: string[] = [];
      
      if (targetType === "selected") {
        targetUserIds = selectedUsers;
      } else if (targetType === "all" && users) {
        targetUserIds = users.map(u => u.id);
      } else if (targetType === "role" && users) {
        targetUserIds = users.filter(u => u.role === targetRole).map(u => u.id);
      }

      if (targetUserIds.length === 0) {
        throw new Error("No recipients selected");
      }

      // Create announcement record
      const { error: announcementError } = await supabase
        .from("admin_announcements")
        .insert({
          sender_id: user.id,
          title,
          message,
          target_role: targetType === "role" ? targetRole : null,
          target_user_ids: targetUserIds,
        });

      if (announcementError) throw announcementError;

      // Create notifications for each target user
      const notifications = targetUserIds.map(userId => ({
        user_id: userId,
        type: "system",
        title,
        message,
        data: { sender_id: user.id, announcement: true },
      }));

      const { error: notifError } = await supabase
        .from("notifications")
        .insert(notifications);

      if (notifError) throw notifError;

      return { count: targetUserIds.length };
    },
    onSuccess: ({ count }) => {
      toast({
        title: "Announcement sent",
        description: `Successfully notified ${count} users`,
      });
      queryClient.invalidateQueries({ queryKey: ["notifications"] });
      onOpenChange(false);
      resetForm();
    },
    onError: (error) => {
      toast({
        title: "Failed to send announcement",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const resetForm = () => {
    setTitle("");
    setMessage("");
    setTargetType("all");
    setSelectedUsers([]);
  };

  const applyTemplate = (templateId: string) => {
    const template = TEMPLATES.find(t => t.id === templateId);
    if (template) {
      setTitle(template.title);
      setMessage(template.message);
    }
  };

  const toggleUserSelection = (userId: string) => {
    setSelectedUsers(prev => 
      prev.includes(userId) 
        ? prev.filter(id => id !== userId)
        : [...prev, userId]
    );
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Megaphone className="h-5 w-5 text-primary" />
            Send Announcement
          </DialogTitle>
          <DialogDescription>
            {role === "admin" 
              ? `Send a notification to your linked agents (${users?.length || 0} agents)`
              : "Send a notification to users across the platform"}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => { e.preventDefault(); sendAnnouncementMutation.mutate(); }}>
        <div className="space-y-4">
          {/* Templates */}
          <div>
            <Label>Quick Templates</Label>
            <div className="flex flex-wrap gap-2 mt-2">
              {TEMPLATES.map(template => (
                <Button
                  key={template.id}
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => applyTemplate(template.id)}
                >
                  {template.title}
                </Button>
              ))}
            </div>
          </div>

          {/* Title */}
          <div>
            <Label htmlFor="title">Title *</Label>
            <Input
              id="title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Announcement title"
              className="mt-1"
            />
          </div>

          {/* Message */}
          <div>
            <Label htmlFor="message">Message *</Label>
            <Textarea
              id="message"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write your announcement..."
              rows={4}
              className="mt-1"
            />
          </div>

          {/* Target Selection */}
          <div>
            <Label>Send To</Label>
            <Select value={targetType} onValueChange={(v) => setTargetType(v as typeof targetType)}>
              <SelectTrigger className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">
                  {role === "admin" ? `All My Agents (${users?.length || 0})` : "All Users"}
                </SelectItem>
                {role === "super_admin" && <SelectItem value="role">By Role</SelectItem>}
                <SelectItem value="selected">Select Specific {role === "admin" ? "Agents" : "Users"}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Role Selection */}
          {targetType === "role" && role === "super_admin" && (
            <div>
              <Label>Target Role</Label>
              <Select value={targetRole} onValueChange={(v) => setTargetRole(v as typeof targetRole)}>
                <SelectTrigger className="mt-1">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="agent">Agents</SelectItem>
                  <SelectItem value="admin">Admins</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {/* User Selection */}
          {targetType === "selected" && (
            <div>
              <Label className="flex items-center gap-2">
                <Users className="h-4 w-4" />
                Select Recipients ({selectedUsers.length} selected)
              </Label>
              <ScrollArea className="h-40 border rounded-md mt-2 p-2">
                {users?.map(u => (
                  <div
                    key={u.id}
                    className="flex items-center gap-2 p-2 hover:bg-muted rounded cursor-pointer"
                    onClick={() => toggleUserSelection(u.id)}
                  >
                    <Checkbox checked={selectedUsers.includes(u.id)} />
                    <span className="text-sm">{u.full_name || u.email}</span>
                    <span className="text-xs text-muted-foreground ml-auto capitalize">{u.role}</span>
                  </div>
                ))}
                {(!users || users.length === 0) && (
                  <p className="text-sm text-muted-foreground text-center py-4">No users available</p>
                )}
              </ScrollArea>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button
            type="submit"
            disabled={!title.trim() || !message.trim() || sendAnnouncementMutation.isPending}
          >
            {sendAnnouncementMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Sending...
              </>
            ) : (
              <>
                <Send className="h-4 w-4 mr-2" />
                Send Announcement
              </>
            )}
          </Button>
        </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
