import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { History, Monitor, Smartphone, MapPin, Clock, Loader2, CheckCircle, XCircle } from "lucide-react";
import { formatDistanceToNow } from "date-fns";

interface LoginRecord {
  id: string;
  user_id: string;
  device_info: string | null;
  ip_address: string | null;
  location: string | null;
  login_method: string;
  status: string;
  created_at: string;
}

export function LoginHistory() {
  const { user } = useAuth();

  const { data: history, isLoading } = useQuery({
    queryKey: ["login-history", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("login_history")
        .select("*")
        .eq("user_id", user?.id)
        .order("created_at", { ascending: false })
        .limit(10);
      
      if (error) throw error;
      return data as LoginRecord[];
    },
    enabled: !!user?.id,
  });

  const getDeviceIcon = (info: string | null) => {
    if (!info) return <Monitor className="h-4 w-4" />;
    return info.toLowerCase().includes("mobile") ? (
      <Smartphone className="h-4 w-4" />
    ) : (
      <Monitor className="h-4 w-4" />
    );
  };

  const getMethodBadge = (method: string) => {
    const colors: Record<string, string> = {
      email: "bg-primary/10 text-primary",
      phone: "bg-success/10 text-success",
      pin: "bg-warning/10 text-warning",
    };
    return colors[method] || "bg-muted text-muted-foreground";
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
          <History className="h-5 w-5" />
          Login History
        </CardTitle>
        <CardDescription>
          Recent sign-in activity on your account
        </CardDescription>
      </CardHeader>
      <CardContent>
        {history && history.length > 0 ? (
          <div className="space-y-3">
            {history.map((record) => (
              <div
                key={record.id}
                className="flex items-start gap-3 p-3 rounded-lg bg-muted/30 border border-border/50"
              >
                <div className="mt-1 text-muted-foreground">
                  {getDeviceIcon(record.device_info)}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium truncate">
                      {record.device_info || "Unknown device"}
                    </span>
                    <Badge variant="outline" className={getMethodBadge(record.login_method)}>
                      {record.login_method}
                    </Badge>
                    {record.status === "success" ? (
                      <CheckCircle className="h-3.5 w-3.5 text-success" />
                    ) : (
                      <XCircle className="h-3.5 w-3.5 text-destructive" />
                    )}
                  </div>
                  <div className="flex items-center gap-4 mt-1 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <Clock className="h-3 w-3" />
                      {formatDistanceToNow(new Date(record.created_at), { addSuffix: true })}
                    </span>
                    {record.location && (
                      <span className="flex items-center gap-1">
                        <MapPin className="h-3 w-3" />
                        {record.location}
                      </span>
                    )}
                    {record.ip_address && (
                      <span className="font-mono text-[10px]">{record.ip_address}</span>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <p className="text-sm text-muted-foreground text-center py-8">
            No login history available yet
          </p>
        )}
      </CardContent>
    </Card>
  );
}