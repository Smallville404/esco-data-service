import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Bell, Mail, MessageSquare, Smartphone, Loader2 } from "lucide-react";
import { Separator } from "@/components/ui/separator";

interface NotificationPrefs {
  id: string;
  user_id: string;
  email_enabled: boolean;
  sms_enabled: boolean;
  push_enabled: boolean;
  order_updates: boolean;
  wallet_alerts: boolean;
  commission_alerts: boolean;
  promotional: boolean;
}

export function NotificationPreferences() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const { data: prefs, isLoading } = useQuery({
    queryKey: ["notification-preferences", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("notification_preferences")
        .select("*")
        .eq("user_id", user?.id)
        .maybeSingle();
      
      if (error) throw error;
      
      // Return existing or defaults
      return data || {
        email_enabled: true,
        sms_enabled: true,
        push_enabled: true,
        order_updates: true,
        wallet_alerts: true,
        commission_alerts: true,
        promotional: false,
      };
    },
    enabled: !!user?.id,
  });

  const updateMutation = useMutation({
    mutationFn: async (updates: Partial<NotificationPrefs>) => {
      const { data: existing } = await supabase
        .from("notification_preferences")
        .select("id")
        .eq("user_id", user?.id)
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from("notification_preferences")
          .update(updates)
          .eq("user_id", user?.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("notification_preferences")
          .insert({ user_id: user?.id, ...updates });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["notification-preferences"] });
      toast({ title: "Preferences updated" });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const handleToggle = (key: keyof NotificationPrefs, value: boolean) => {
    updateMutation.mutate({ [key]: value });
  };

  if (isLoading) {
    return (
      <Card className="glass">
        <CardContent className="pt-6 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="h-5 w-5" />
          Notification Preferences
        </CardTitle>
        <CardDescription>
          Choose how you want to receive notifications
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Channels */}
        <div className="space-y-4">
          <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
            Notification Channels
          </h4>
          
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Mail className="h-4 w-4 text-muted-foreground" />
              <Label htmlFor="email">Email Notifications</Label>
            </div>
            <Switch
              id="email"
              checked={prefs?.email_enabled ?? true}
              onCheckedChange={(v) => handleToggle("email_enabled", v)}
              disabled={updateMutation.isPending}
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <MessageSquare className="h-4 w-4 text-muted-foreground" />
              <Label htmlFor="sms">SMS Notifications</Label>
            </div>
            <Switch
              id="sms"
              checked={prefs?.sms_enabled ?? true}
              onCheckedChange={(v) => handleToggle("sms_enabled", v)}
              disabled={updateMutation.isPending}
            />
          </div>

          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Smartphone className="h-4 w-4 text-muted-foreground" />
              <Label htmlFor="push">Push Notifications</Label>
            </div>
            <Switch
              id="push"
              checked={prefs?.push_enabled ?? true}
              onCheckedChange={(v) => handleToggle("push_enabled", v)}
              disabled={updateMutation.isPending}
            />
          </div>
        </div>

        <Separator />

        {/* Categories */}
        <div className="space-y-4">
          <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">
            Notification Types
          </h4>

          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="orders">Order Updates</Label>
              <p className="text-xs text-muted-foreground">Transaction confirmations and status changes</p>
            </div>
            <Switch
              id="orders"
              checked={prefs?.order_updates ?? true}
              onCheckedChange={(v) => handleToggle("order_updates", v)}
              disabled={updateMutation.isPending}
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="wallet">Wallet Alerts</Label>
              <p className="text-xs text-muted-foreground">Credits, debits, and low balance warnings</p>
            </div>
            <Switch
              id="wallet"
              checked={prefs?.wallet_alerts ?? true}
              onCheckedChange={(v) => handleToggle("wallet_alerts", v)}
              disabled={updateMutation.isPending}
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="commission">Commission Alerts</Label>
              <p className="text-xs text-muted-foreground">Earnings from agent transactions</p>
            </div>
            <Switch
              id="commission"
              checked={prefs?.commission_alerts ?? true}
              onCheckedChange={(v) => handleToggle("commission_alerts", v)}
              disabled={updateMutation.isPending}
            />
          </div>

          <div className="flex items-center justify-between">
            <div>
              <Label htmlFor="promo">Promotional</Label>
              <p className="text-xs text-muted-foreground">Special offers and platform updates</p>
            </div>
            <Switch
              id="promo"
              checked={prefs?.promotional ?? false}
              onCheckedChange={(v) => handleToggle("promotional", v)}
              disabled={updateMutation.isPending}
            />
          </div>
        </div>
      </CardContent>
    </Card>
  );
}