import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { TicketIcon, Plus, Loader2, MessageSquare, Clock, CheckCircle, AlertCircle, Send } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { ScrollArea } from "@/components/ui/scroll-area";

interface Ticket {
  id: string;
  user_id: string;
  assigned_to: string | null;
  subject: string;
  description: string;
  status: string;
  priority: string;
  created_at: string;
  updated_at: string;
  profiles?: {
    email: string;
    full_name: string | null;
  };
}

interface TicketMessage {
  id: string;
  ticket_id: string;
  user_id: string;
  message: string;
  created_at: string;
  profiles?: {
    full_name: string | null;
    email: string;
  };
}

export default function Support() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<Ticket | null>(null);
  const [newSubject, setNewSubject] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [newPriority, setNewPriority] = useState("medium");
  const [replyMessage, setReplyMessage] = useState("");

  const isAgent = role === "agent";
  const isAdmin = role === "admin";
  const isSuperAdmin = role === "super_admin";

  // Fetch tickets based on role
  const { data: tickets, isLoading } = useQuery({
    queryKey: ["support-tickets", user?.id, role],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("support_tickets")
        .select("*")
        .order("updated_at", { ascending: false });

      if (error) throw error;
      
      // Fetch profiles separately
      const userIds = [...new Set(data.map(t => t.user_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, email, full_name")
        .in("id", userIds);
      
      return data.map(ticket => ({
        ...ticket,
        profiles: profiles?.find(p => p.id === ticket.user_id),
      })) as Ticket[];
    },
    enabled: !!user?.id,
  });

  // Fetch messages for selected ticket
  const { data: messages, isLoading: messagesLoading } = useQuery({
    queryKey: ["ticket-messages", selectedTicket?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("ticket_messages")
        .select("*")
        .eq("ticket_id", selectedTicket?.id)
        .order("created_at", { ascending: true });
      if (error) throw error;
      
      const userIds = [...new Set(data.map(m => m.user_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, email, full_name")
        .in("id", userIds);
      
      return data.map(msg => ({
        ...msg,
        profiles: profiles?.find(p => p.id === msg.user_id),
      })) as TicketMessage[];
    },
    enabled: !!selectedTicket?.id,
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.from("support_tickets").insert({
        user_id: user?.id,
        subject: newSubject,
        description: newDescription,
        priority: newPriority,
      }).select().single();
      if (error) throw error;

      // Add initial message
      await supabase.from("ticket_messages").insert({
        ticket_id: data.id,
        user_id: user?.id,
        message: newDescription,
      });

      return data;
    },
    onSuccess: () => {
      toast({ title: "Ticket created", description: "Your support request has been submitted." });
      queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
      setIsCreateOpen(false);
      setNewSubject("");
      setNewDescription("");
      setNewPriority("medium");
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const replyMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("ticket_messages").insert({
        ticket_id: selectedTicket?.id,
        user_id: user?.id,
        message: replyMessage,
      });
      if (error) throw error;

      // Update ticket timestamp
      await supabase
        .from("support_tickets")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", selectedTicket?.id);
    },
    onSuccess: () => {
      toast({ title: "Reply sent" });
      queryClient.invalidateQueries({ queryKey: ["ticket-messages"] });
      queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
      setReplyMessage("");
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ ticketId, status }: { ticketId: string; status: string }) => {
      const { error } = await supabase
        .from("support_tickets")
        .update({ status })
        .eq("id", ticketId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Status updated" });
      queryClient.invalidateQueries({ queryKey: ["support-tickets"] });
      if (selectedTicket) {
        setSelectedTicket({ ...selectedTicket, status: updateStatusMutation.variables?.status || selectedTicket.status });
      }
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const getStatusBadge = (status: string) => {
    const config: Record<string, { color: string; icon: React.ReactNode }> = {
      open: { color: "bg-warning/10 text-warning border-warning/20", icon: <Clock className="h-3 w-3" /> },
      in_progress: { color: "bg-primary/10 text-primary border-primary/20", icon: <Loader2 className="h-3 w-3" /> },
      resolved: { color: "bg-success/10 text-success border-success/20", icon: <CheckCircle className="h-3 w-3" /> },
      closed: { color: "bg-muted text-muted-foreground", icon: <AlertCircle className="h-3 w-3" /> },
    };
    const { color, icon } = config[status] || config.open;
    return (
      <Badge className={`${color} flex items-center gap-1`}>
        {icon}
        {status.replace("_", " ")}
      </Badge>
    );
  };

  const getPriorityBadge = (priority: string) => {
    const colors: Record<string, string> = {
      low: "bg-muted text-muted-foreground",
      medium: "bg-primary/10 text-primary",
      high: "bg-warning/10 text-warning",
      urgent: "bg-destructive/10 text-destructive",
    };
    return <Badge className={colors[priority] || colors.medium}>{priority}</Badge>;
  };

  const myTickets = tickets?.filter((t) => t.user_id === user?.id) || [];
  const assignedTickets = tickets?.filter((t) => t.user_id !== user?.id) || [];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Support</h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            {isAgent ? "Get help from your admin" : "Manage support requests"}
          </p>
        </div>
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button className="w-full sm:w-auto">
              <Plus className="h-4 w-4 mr-2" />
              New Ticket
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create Support Ticket</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="subject">Subject</Label>
                <Input
                  id="subject"
                  value={newSubject}
                  onChange={(e) => setNewSubject(e.target.value)}
                  placeholder="Brief description of your issue"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="priority">Priority</Label>
                <Select value={newPriority} onValueChange={setNewPriority}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                  placeholder="Describe your issue in detail..."
                  rows={4}
                />
              </div>
              <Button
                className="w-full"
                onClick={() => createMutation.mutate()}
                disabled={!newSubject || !newDescription || createMutation.isPending}
              >
                {createMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Submit Ticket
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-6">
        {/* Ticket List */}
        <div className="lg:col-span-1">
          <Card className="glass">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center gap-2">
                <TicketIcon className="h-5 w-5" />
                Tickets
              </CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <Tabs defaultValue="my" className="w-full">
                <TabsList className="w-full justify-start rounded-none border-b px-4">
                  <TabsTrigger value="my">My Tickets ({myTickets.length})</TabsTrigger>
                  {(isAdmin || isSuperAdmin) && (
                    <TabsTrigger value="assigned">Assigned ({assignedTickets.length})</TabsTrigger>
                  )}
                </TabsList>
                <TabsContent value="my" className="m-0">
                  <ScrollArea className="h-[400px]">
                    {isLoading ? (
                      <div className="flex justify-center py-8">
                        <Loader2 className="h-6 w-6 animate-spin" />
                      </div>
                    ) : myTickets.length === 0 ? (
                      <div className="text-center py-8 text-muted-foreground">
                        <TicketIcon className="h-8 w-8 mx-auto mb-2 opacity-50" />
                        <p>No tickets yet</p>
                      </div>
                    ) : (
                      myTickets.map((ticket) => (
                        <div
                          key={ticket.id}
                          className={`p-4 border-b cursor-pointer hover:bg-muted/30 transition-colors ${
                            selectedTicket?.id === ticket.id ? "bg-primary/5" : ""
                          }`}
                          onClick={() => setSelectedTicket(ticket)}
                        >
                          <div className="flex items-start justify-between gap-2 mb-2">
                            <h4 className="font-medium text-sm line-clamp-1">{ticket.subject}</h4>
                            {getStatusBadge(ticket.status)}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {formatDistanceToNow(new Date(ticket.updated_at), { addSuffix: true })}
                          </p>
                        </div>
                      ))
                    )}
                  </ScrollArea>
                </TabsContent>
                {(isAdmin || isSuperAdmin) && (
                  <TabsContent value="assigned" className="m-0">
                    <ScrollArea className="h-[400px]">
                      {assignedTickets.length === 0 ? (
                        <div className="text-center py-8 text-muted-foreground">
                          <TicketIcon className="h-8 w-8 mx-auto mb-2 opacity-50" />
                          <p>No tickets from agents</p>
                        </div>
                      ) : (
                        assignedTickets.map((ticket) => (
                          <div
                            key={ticket.id}
                            className={`p-4 border-b cursor-pointer hover:bg-muted/30 transition-colors ${
                              selectedTicket?.id === ticket.id ? "bg-primary/5" : ""
                            }`}
                            onClick={() => setSelectedTicket(ticket)}
                          >
                            <div className="flex items-start justify-between gap-2 mb-1">
                              <h4 className="font-medium text-sm line-clamp-1">{ticket.subject}</h4>
                              {getStatusBadge(ticket.status)}
                            </div>
                            <p className="text-xs text-muted-foreground mb-1">
                              From: {ticket.profiles?.full_name || ticket.profiles?.email}
                            </p>
                            <div className="flex items-center gap-2">
                              {getPriorityBadge(ticket.priority)}
                              <span className="text-xs text-muted-foreground">
                                {formatDistanceToNow(new Date(ticket.updated_at), { addSuffix: true })}
                              </span>
                            </div>
                          </div>
                        ))
                      )}
                    </ScrollArea>
                  </TabsContent>
                )}
              </Tabs>
            </CardContent>
          </Card>
        </div>

        {/* Ticket Details */}
        <div className="lg:col-span-2">
          {selectedTicket ? (
            <Card className="glass">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <CardTitle className="text-lg">{selectedTicket.subject}</CardTitle>
                    <CardDescription>
                      Created {format(new Date(selectedTicket.created_at), "MMM dd, yyyy 'at' HH:mm")}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    {getPriorityBadge(selectedTicket.priority)}
                    {(isAdmin || isSuperAdmin) && selectedTicket.user_id !== user?.id && (
                      <Select
                        value={selectedTicket.status}
                        onValueChange={(status) => updateStatusMutation.mutate({ ticketId: selectedTicket.id, status })}
                      >
                        <SelectTrigger className="w-32">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="open">Open</SelectItem>
                          <SelectItem value="in_progress">In Progress</SelectItem>
                          <SelectItem value="resolved">Resolved</SelectItem>
                          <SelectItem value="closed">Closed</SelectItem>
                        </SelectContent>
                      </Select>
                    )}
                    {selectedTicket.user_id === user?.id && getStatusBadge(selectedTicket.status)}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {/* Messages */}
                <ScrollArea className="h-[300px] border rounded-lg p-4">
                  {messagesLoading ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin" />
                    </div>
                  ) : (
                    <div className="space-y-4">
                      {messages?.map((msg) => (
                        <div
                          key={msg.id}
                          className={`flex ${msg.user_id === user?.id ? "justify-end" : "justify-start"}`}
                        >
                          <div
                            className={`max-w-[80%] p-3 rounded-lg ${
                              msg.user_id === user?.id
                                ? "bg-primary text-primary-foreground"
                                : "bg-muted"
                            }`}
                          >
                            <p className="text-xs font-medium mb-1 opacity-75">
                              {msg.profiles?.full_name || msg.profiles?.email}
                            </p>
                            <p className="text-sm">{msg.message}</p>
                            <p className="text-xs opacity-50 mt-1">
                              {format(new Date(msg.created_at), "MMM dd, HH:mm")}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>

                {/* Reply */}
                {selectedTicket.status !== "closed" && (
                  <div className="flex gap-2">
                    <Textarea
                      value={replyMessage}
                      onChange={(e) => setReplyMessage(e.target.value)}
                      placeholder="Type your reply..."
                      rows={2}
                      className="flex-1"
                    />
                    <Button
                      onClick={() => replyMutation.mutate()}
                      disabled={!replyMessage.trim() || replyMutation.isPending}
                    >
                      {replyMutation.isPending ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Send className="h-4 w-4" />
                      )}
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
          ) : (
            <Card className="glass h-[500px] flex items-center justify-center">
              <div className="text-center text-muted-foreground">
                <MessageSquare className="h-12 w-12 mx-auto mb-3 opacity-30" />
                <p>Select a ticket to view details</p>
              </div>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
