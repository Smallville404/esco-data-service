import { useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { Monitor, Smartphone, Loader2, Trash2, MapPin, Clock } from "lucide-react";
import { format, formatDistanceToNow } from "date-fns";
import { Badge } from "@/components/ui/badge";

interface Session {
  id: string;
  user_id: string;
  device_info: string | null;
  ip_address: string | null;
  location: string | null;
  last_active_at: string;
  created_at: string;
  is_current: boolean;
}

export function SessionManager() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  // Create/update current session on mount
  useEffect(() => {
    if (!user?.id) return;

    const createOrUpdateSession = async () => {
      const deviceInfo = getDeviceInfo();
      
      // Check if a current session exists
      const { data: existing } = await supabase
        .from("user_sessions")
        .select("id")
        .eq("user_id", user.id)
        .eq("is_current", true)
        .maybeSingle();

      if (existing) {
        await supabase
          .from("user_sessions")
          .update({ 
            last_active_at: new Date().toISOString(),
            device_info: deviceInfo,
          })
          .eq("id", existing.id);
      } else {
        await supabase.from("user_sessions").insert({
          user_id: user.id,
          device_info: deviceInfo,
          is_current: true,
        });
      }
    };

    createOrUpdateSession();
  }, [user?.id]);

  const { data: sessions, isLoading } = useQuery({
    queryKey: ["user-sessions", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_sessions")
        .select("*")
        .eq("user_id", user?.id)
        .order("last_active_at", { ascending: false });
      if (error) throw error;
      return data as Session[];
    },
    enabled: !!user?.id,
  });

  const revokeMutation = useMutation({
    mutationFn: async (sessionId: string) => {
      const { error } = await supabase
        .from("user_sessions")
        .delete()
        .eq("id", sessionId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Session revoked" });
      queryClient.invalidateQueries({ queryKey: ["user-sessions"] });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const revokeAllMutation = useMutation({
    mutationFn: async () => {
      const { error } = await supabase
        .from("user_sessions")
        .delete()
        .eq("user_id", user?.id)
        .neq("is_current", true);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "All other sessions revoked" });
      queryClient.invalidateQueries({ queryKey: ["user-sessions"] });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const getDeviceInfo = () => {
    const ua = navigator.userAgent;
    const isMobile = /iPhone|iPad|iPod|Android/i.test(ua);
    const browser = ua.match(/(Chrome|Firefox|Safari|Edge|Opera)/)?.[0] || "Unknown";
    const os = ua.match(/(Windows|Mac|Linux|Android|iOS)/i)?.[0] || "Unknown";
    return `${browser} on ${os}${isMobile ? " (Mobile)" : " (Desktop)"}`;
  };

  const getDeviceIcon = (info: string | null) => {
    if (!info) return <Monitor className="h-5 w-5" />;
    return info.toLowerCase().includes("mobile") ? (
      <Smartphone className="h-5 w-5" />
    ) : (
      <Monitor className="h-5 w-5" />
    );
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

  const otherSessions = sessions?.filter((s) => !s.is_current) || [];

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Monitor className="h-5 w-5" />
          Active Sessions
        </CardTitle>
        <CardDescription>
          Manage your active sessions across devices
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Current Session */}
        {sessions?.find((s) => s.is_current) && (
          <div className="p-4 bg-primary/5 border border-primary/20 rounded-lg">
            <div className="flex items-start gap-3">
              {getDeviceIcon(sessions.find((s) => s.is_current)?.device_info || null)}
              <div className="flex-1">
                <div className="flex items-center gap-2">
                  <span className="font-medium">Current Session</span>
                  <Badge className="bg-success/10 text-success border-success/20">Active</Badge>
                </div>
                <p className="text-sm text-muted-foreground">
                  {sessions.find((s) => s.is_current)?.device_info || "Unknown device"}
                </p>
                <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <Clock className="h-3 w-3" />
                    Last active: {formatDistanceToNow(new Date(sessions.find((s) => s.is_current)?.last_active_at || ""), { addSuffix: true })}
                  </span>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Other Sessions */}
        {otherSessions.length > 0 && (
          <>
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-medium">Other Sessions ({otherSessions.length})</h4>
              <Button 
                size="sm" 
                variant="destructive"
                onClick={() => revokeAllMutation.mutate()}
                disabled={revokeAllMutation.isPending}
              >
                {revokeAllMutation.isPending && <Loader2 className="h-3 w-3 animate-spin mr-1" />}
                Revoke All
              </Button>
            </div>
            <div className="space-y-3">
              {otherSessions.map((session) => (
                <div key={session.id} className="flex items-start gap-3 p-3 bg-muted/30 rounded-lg">
                  {getDeviceIcon(session.device_info)}
                  <div className="flex-1">
                    <p className="font-medium text-sm">{session.device_info || "Unknown device"}</p>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground mt-1">
                      <span className="flex items-center gap-1">
                        <Clock className="h-3 w-3" />
                        {formatDistanceToNow(new Date(session.last_active_at), { addSuffix: true })}
                      </span>
                      {session.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="h-3 w-3" />
                          {session.location}
                        </span>
                      )}
                    </div>
                  </div>
                  <Button
                    size="icon"
                    variant="ghost"
                    className="text-destructive hover:bg-destructive/10"
                    onClick={() => revokeMutation.mutate(session.id)}
                    disabled={revokeMutation.isPending}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
            </div>
          </>
        )}

        {otherSessions.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-4">
            No other active sessions
          </p>
        )}
      </CardContent>
    </Card>
  );
}
