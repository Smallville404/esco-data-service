import { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { toast } from "@/hooks/use-toast";
import { sendBulkSms } from "@/lib/sms";
import { MessageSquare, Send, Users, User, Loader2, CheckCircle2 } from "lucide-react";

interface Admin {
  id: string;
  full_name: string | null;
  email: string;
  phone_number: string | null;
}

export default function BulkSms() {
  const { role } = useAuth();
  const [recipientType, setRecipientType] = useState<"all" | "individual">("all");
  const [selectedAdmins, setSelectedAdmins] = useState<string[]>([]);
  const [message, setMessage] = useState("");

  // Fetch all admins - must be called before any conditional returns
  const { data: admins = [], isLoading: loadingAdmins } = useQuery({
    queryKey: ["admins-for-sms"],
    queryFn: async () => {
      const allAdmins: Admin[] = [];
      const batchSize = 1000;
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, email, phone_number")
          .eq("role", "admin")
          .eq("is_approved", true)
          .order("full_name")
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
    enabled: role === "super_admin",
  });

  const adminsWithPhone = admins.filter((a) => a.phone_number);

  const sendMutation = useMutation({
    mutationFn: async () => {
      let recipients: { phone: string; name?: string }[] = [];

      if (recipientType === "all") {
        recipients = adminsWithPhone.map((a) => ({
          phone: a.phone_number!,
          name: a.full_name || undefined,
        }));
      } else {
        recipients = admins
          .filter((a) => selectedAdmins.includes(a.id) && a.phone_number)
          .map((a) => ({
            phone: a.phone_number!,
            name: a.full_name || undefined,
          }));
      }

      if (recipients.length === 0) {
        throw new Error("No recipients with phone numbers selected");
      }

      return sendBulkSms(recipients, message);
    },
    onSuccess: (result) => {
      toast({
        title: "SMS Sent",
        description: `Successfully sent to ${result.sent} recipient(s). ${result.failed > 0 ? `Failed: ${result.failed}` : ""}`,
      });
      setMessage("");
      setSelectedAdmins([]);
    },
    onError: (error) => {
      toast({
        title: "Failed to send SMS",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Only super_admin can access this page
  if (role !== "super_admin") {
    return (
      <div className="container mx-auto p-6">
        <Card>
          <CardContent className="p-8 text-center">
            <p className="text-muted-foreground">You don't have permission to access this page.</p>
          </CardContent>
        </Card>
      </div>
    );
  }


  const toggleAdmin = (adminId: string) => {
    setSelectedAdmins((prev) =>
      prev.includes(adminId) ? prev.filter((id) => id !== adminId) : [...prev, adminId]
    );
  };

  const selectAll = () => {
    setSelectedAdmins(adminsWithPhone.map((a) => a.id));
  };

  const deselectAll = () => {
    setSelectedAdmins([]);
  };

  const getRecipientCount = () => {
    if (recipientType === "all") {
      return adminsWithPhone.length;
    }
    return selectedAdmins.filter((id) => admins.find((a) => a.id === id)?.phone_number).length;
  };

  const canSend = message.trim().length > 0 && getRecipientCount() > 0;

  return (
    <div className="container mx-auto p-6 space-y-6">
      <div className="flex items-center gap-3">
        <div className="p-3 rounded-xl bg-primary/10">
          <MessageSquare className="h-6 w-6 text-primary" />
        </div>
        <div>
          <h1 className="text-2xl font-bold">Bulk SMS</h1>
          <p className="text-muted-foreground">Send SMS messages to admins</p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Recipients Selection */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Recipients
            </CardTitle>
            <CardDescription>Choose who to send the message to</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <RadioGroup
              value={recipientType}
              onValueChange={(value) => setRecipientType(value as "all" | "individual")}
            >
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="all" id="all" />
                <Label htmlFor="all" className="flex items-center gap-2 cursor-pointer">
                  <Users className="h-4 w-4" />
                  All Admins ({adminsWithPhone.length} with phone)
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="individual" id="individual" />
                <Label htmlFor="individual" className="flex items-center gap-2 cursor-pointer">
                  <User className="h-4 w-4" />
                  Select Individual Admins
                </Label>
              </div>
            </RadioGroup>

            {recipientType === "individual" && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm text-muted-foreground">
                    {selectedAdmins.length} selected
                  </span>
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" onClick={selectAll}>
                      Select All
                    </Button>
                    <Button variant="outline" size="sm" onClick={deselectAll}>
                      Deselect All
                    </Button>
                  </div>
                </div>

                <ScrollArea className="h-[300px] border rounded-lg p-3">
                  {loadingAdmins ? (
                    <div className="flex items-center justify-center h-full">
                      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {admins.map((admin) => (
                        <div
                          key={admin.id}
                          className={`flex items-center gap-3 p-3 rounded-lg border transition-colors ${
                            selectedAdmins.includes(admin.id)
                              ? "bg-primary/5 border-primary/30"
                              : "hover:bg-muted/50"
                          }`}
                        >
                          <Checkbox
                            id={admin.id}
                            checked={selectedAdmins.includes(admin.id)}
                            onCheckedChange={() => toggleAdmin(admin.id)}
                            disabled={!admin.phone_number}
                          />
                          <Label
                            htmlFor={admin.id}
                            className="flex-1 cursor-pointer flex items-center justify-between"
                          >
                            <div>
                              <p className="font-medium">
                                {admin.full_name || admin.email.split("@")[0]}
                              </p>
                              <p className="text-xs text-muted-foreground">{admin.email}</p>
                            </div>
                            {admin.phone_number ? (
                              <Badge variant="outline" className="text-xs">
                                {admin.phone_number}
                              </Badge>
                            ) : (
                              <Badge variant="secondary" className="text-xs">
                                No phone
                              </Badge>
                            )}
                          </Label>
                        </div>
                      ))}
                    </div>
                  )}
                </ScrollArea>
              </div>
            )}
          </CardContent>
        </Card>

        {/* Message Composer */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Send className="h-5 w-5" />
              Compose Message
            </CardTitle>
            <CardDescription>
              Use {"{{name}}"} to personalize with recipient's name
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="message">Message</Label>
              <Textarea
                id="message"
                placeholder="Hi {{name}}, we have exciting news for you..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={8}
                className="resize-none"
              />
              <p className="text-xs text-muted-foreground text-right">
                {message.length} characters
              </p>
            </div>

            <div className="p-4 rounded-lg bg-muted/50 space-y-2">
              <p className="text-sm font-medium">Summary</p>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Recipients:</span>
                <span className="font-medium">{getRecipientCount()}</span>
              </div>
              <div className="flex items-center justify-between text-sm">
                <span className="text-muted-foreground">Message length:</span>
                <span className="font-medium">{message.length} chars</span>
              </div>
            </div>

            <Button
              onClick={() => sendMutation.mutate()}
              disabled={!canSend || sendMutation.isPending}
              className="w-full"
              size="lg"
            >
              {sendMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Sending...
                </>
              ) : (
                <>
                  <Send className="h-4 w-4 mr-2" />
                  Send SMS to {getRecipientCount()} Recipient(s)
                </>
              )}
            </Button>

            {sendMutation.isSuccess && (
              <div className="flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
                <CheckCircle2 className="h-4 w-4" />
                Messages sent successfully!
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
