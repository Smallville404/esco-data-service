import { useQuery } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { 
  Server, 
  CheckCircle, 
  XCircle, 
  Clock, 
  AlertTriangle,
  RefreshCw,
  Activity
} from "lucide-react";
import { cn } from "@/lib/utils";
import { formatDistanceToNow } from "date-fns";

interface ExternalProvider {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  cron_enabled: boolean;
  last_run_at: string | null;
  last_run_status: string | null;
  last_run_message: string | null;
  orders_processed: number;
  orders_failed: number;
}

export function SystemHealthWidget() {
  const { data: providers, isLoading, refetch } = useQuery({
    queryKey: ["external-api-health"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("external_api_providers")
        .select("id, name, slug, is_active, cron_enabled, last_run_at, last_run_status, last_run_message, orders_processed, orders_failed")
        .order("name");
      if (error) throw error;
      return data as ExternalProvider[];
    },
    refetchInterval: useVisibilityPolling(300000), // 5 min, visibility-aware
  });

  const { data: cronStatus } = useQuery({
    queryKey: ["cron-health"],
    queryFn: async () => {
      // Check the most recent cron execution based on external_api_logs
      const { data, error } = await supabase
        .from("external_api_logs")
        .select("created_at, status")
        .order("created_at", { ascending: false })
        .limit(1);
      if (error) throw error;
      
      if (data && data.length > 0) {
        const lastRun = new Date(data[0].created_at);
        const now = new Date();
        const diffMinutes = (now.getTime() - lastRun.getTime()) / 1000 / 60;
        
        return {
          lastRun: data[0].created_at,
          healthy: diffMinutes < 5, // Cron should run every minute
          status: diffMinutes < 5 ? "healthy" : diffMinutes < 10 ? "delayed" : "stale"
        };
      }
      return { lastRun: null, healthy: false, status: "unknown" };
    },
    refetchInterval: useVisibilityPolling(300000),
  });

  const activeProviders = providers?.filter(p => p.is_active && p.cron_enabled) || [];
  const totalProcessed = providers?.reduce((acc, p) => acc + (p.orders_processed || 0), 0) || 0;
  const totalFailed = providers?.reduce((acc, p) => acc + (p.orders_failed || 0), 0) || 0;
  const successRate = totalProcessed > 0 ? ((totalProcessed - totalFailed) / totalProcessed * 100).toFixed(1) : "0";

  const getStatusColor = (status: string | null) => {
    switch (status) {
      case "success": return "text-success";
      case "error": 
      case "failed": return "text-destructive";
      default: return "text-muted-foreground";
    }
  };

  const getStatusIcon = (status: string | null) => {
    switch (status) {
      case "success": return <CheckCircle className="h-4 w-4 text-success" />;
      case "error":
      case "failed": return <XCircle className="h-4 w-4 text-destructive" />;
      default: return <Clock className="h-4 w-4 text-muted-foreground" />;
    }
  };

  return (
    <Card className="glass">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-lg font-semibold flex items-center gap-2">
          <Server className="h-5 w-5" />
          System Health
        </CardTitle>
        <Button variant="ghost" size="icon" onClick={() => refetch()} disabled={isLoading}>
          <RefreshCw className={cn("h-4 w-4", isLoading && "animate-spin")} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Cron Status */}
        <div className="flex items-center justify-between p-3 rounded-lg bg-card border border-border">
          <div className="flex items-center gap-3">
            <div className={cn(
              "h-10 w-10 rounded-full flex items-center justify-center",
              cronStatus?.healthy ? "bg-success/10" : "bg-warning/10"
            )}>
              <Activity className={cn(
                "h-5 w-5",
                cronStatus?.healthy ? "text-success" : "text-warning"
              )} />
            </div>
            <div>
              <p className="font-medium text-foreground">Order Processing Cron</p>
              <p className="text-xs text-muted-foreground">
                {cronStatus?.lastRun 
                  ? `Last run ${formatDistanceToNow(new Date(cronStatus.lastRun), { addSuffix: true })}`
                  : "No recent activity"
                }
              </p>
            </div>
          </div>
          <Badge variant={cronStatus?.healthy ? "default" : "secondary"} className={cn(
            cronStatus?.healthy ? "bg-success/10 text-success" : "bg-warning/10 text-warning"
          )}>
            {cronStatus?.status || "Unknown"}
          </Badge>
        </div>

        {/* Success Rate */}
        <div className="grid grid-cols-3 gap-3">
          <div className="text-center p-3 rounded-lg bg-success/5 border border-success/20">
            <p className="text-2xl font-bold text-success">{successRate}%</p>
            <p className="text-xs text-muted-foreground">Success Rate</p>
          </div>
          <div className="text-center p-3 rounded-lg bg-sky-500/5 border border-sky-500/20">
            <p className="text-2xl font-bold text-sky-600 dark:text-sky-400">{totalProcessed.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">Processed</p>
          </div>
          <div className="text-center p-3 rounded-lg bg-destructive/5 border border-destructive/20">
            <p className="text-2xl font-bold text-destructive">{totalFailed.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">Failed</p>
          </div>
        </div>

        {/* Active Providers */}
        <div className="space-y-2">
          <p className="text-sm font-medium text-muted-foreground">Active API Providers ({activeProviders.length})</p>
          {activeProviders.length === 0 ? (
            <div className="flex items-center gap-2 p-3 rounded-lg bg-warning/5 border border-warning/20">
              <AlertTriangle className="h-4 w-4 text-warning" />
              <p className="text-sm text-warning">No active providers configured</p>
            </div>
          ) : (
            <div className="space-y-2 max-h-48 overflow-y-auto">
              {activeProviders.map((provider) => (
                <div
                  key={provider.id}
                  className="flex items-center justify-between p-2 rounded-lg bg-card border border-border"
                >
                  <div className="flex items-center gap-2">
                    {getStatusIcon(provider.last_run_status)}
                    <div>
                      <p className="text-sm font-medium text-foreground">{provider.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {provider.last_run_at 
                          ? formatDistanceToNow(new Date(provider.last_run_at), { addSuffix: true })
                          : "Never run"
                        }
                      </p>
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-xs">
                      <span className="text-success">{provider.orders_processed || 0}</span>
                      {" / "}
                      <span className="text-destructive">{provider.orders_failed || 0}</span>
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
