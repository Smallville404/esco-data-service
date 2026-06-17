import { useQuery } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { 
  ShoppingCart, 
  Clock, 
  Loader2, 
  CheckCircle, 
  XCircle,
  ArrowRight,
  RefreshCw
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Link } from "react-router-dom";
import { useEffect, useState } from "react";

interface OrderStats {
  pending: number;
  processing: number;
  completed: number;
  failed: number;
  todayTotal: number;
  todayVolume: number;
}

export function OrderMonitorWidget() {
  const [isRefreshing, setIsRefreshing] = useState(false);

  const { data: stats, refetch } = useQuery({
    queryKey: ["order-stats-realtime"],
    queryFn: async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);

      // Get counts by status - only count orders with plan_id (valid data bundle orders)
      const [pending, processing, completed, failed, todayOrders] = await Promise.all([
        supabase.from("transactions").select("id", { count: "exact", head: true }).eq("status", "pending").eq("type", "purchase").not("plan_id", "is", null),
        supabase.from("transactions").select("id", { count: "exact", head: true }).eq("status", "processing").eq("type", "purchase").not("plan_id", "is", null),
        supabase.from("transactions").select("id", { count: "exact", head: true }).eq("status", "completed").eq("type", "purchase").not("plan_id", "is", null).gte("created_at", today.toISOString()),
        supabase.from("transactions").select("id", { count: "exact", head: true }).eq("status", "failed").eq("type", "purchase").not("plan_id", "is", null).gte("created_at", today.toISOString()),
        supabase.from("transactions").select("amount").eq("type", "purchase").not("plan_id", "is", null).gte("created_at", today.toISOString()),
      ]);

      const todayVolume = todayOrders.data?.reduce((acc, t) => acc + Number(t.amount), 0) || 0;

      return {
        pending: pending.count || 0,
        processing: processing.count || 0,
        completed: completed.count || 0,
        failed: failed.count || 0,
        todayTotal: todayOrders.data?.length || 0,
        todayVolume,
      } as OrderStats;
    },
    refetchInterval: useVisibilityPolling(120000), // 2 min, visibility-aware
  });

  // Subscribe to realtime updates
  useEffect(() => {
    const channel = supabase
      .channel("order-monitor")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "transactions" },
        () => {
          refetch();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [refetch]);

  const handleRefresh = async () => {
    setIsRefreshing(true);
    await refetch();
    setIsRefreshing(false);
  };

  const statusCards = [
    { 
      label: "Pending", 
      count: stats?.pending || 0, 
      icon: Clock, 
      color: "text-blue-500",
      bgColor: "bg-blue-500/10",
      borderColor: "border-blue-500/20",
      animate: (stats?.pending || 0) > 0
    },
    { 
      label: "Processing", 
      count: stats?.processing || 0, 
      icon: Loader2, 
      color: "text-warning",
      bgColor: "bg-warning/10",
      borderColor: "border-warning/20",
      animate: (stats?.processing || 0) > 0
    },
    { 
      label: "Completed Today", 
      count: stats?.completed || 0, 
      icon: CheckCircle, 
      color: "text-success",
      bgColor: "bg-success/10",
      borderColor: "border-success/20",
      animate: false
    },
    { 
      label: "Failed Today", 
      count: stats?.failed || 0, 
      icon: XCircle, 
      color: "text-destructive",
      bgColor: "bg-destructive/10",
      borderColor: "border-destructive/20",
      animate: false
    },
  ];

  return (
    <Card className="glass">
      <CardHeader className="flex flex-row items-center justify-between pb-2">
        <CardTitle className="text-lg font-semibold flex items-center gap-2">
          <ShoppingCart className="h-5 w-5" />
          Order Monitor
          {(stats?.pending || 0) + (stats?.processing || 0) > 0 && (
            <Badge variant="secondary" className="bg-primary/10 text-primary animate-pulse">
              {(stats?.pending || 0) + (stats?.processing || 0)} active
            </Badge>
          )}
        </CardTitle>
        <Button variant="ghost" size="icon" onClick={handleRefresh} disabled={isRefreshing}>
          <RefreshCw className={cn("h-4 w-4", isRefreshing && "animate-spin")} />
        </Button>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Status Grid */}
        <div className="grid grid-cols-2 gap-3">
          {statusCards.map((status) => (
            <div
              key={status.label}
              className={cn(
                "p-3 rounded-lg border transition-all",
                status.bgColor,
                status.borderColor
              )}
            >
              <div className="flex items-center gap-2">
                <status.icon className={cn(
                  "h-5 w-5",
                  status.color,
                  status.animate && status.label === "Processing" && "animate-spin"
                )} />
                <div>
                  <p className={cn("text-2xl font-bold", status.color)}>
                    {status.count.toLocaleString()}
                  </p>
                  <p className="text-xs text-muted-foreground">{status.label}</p>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Today's Summary */}
        <div className="p-4 rounded-lg bg-gradient-to-r from-primary/10 to-primary/5 border border-primary/20">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">Today's Volume</p>
              <p className="text-2xl font-bold text-foreground">
                GH₵ {(stats?.todayVolume || 0).toLocaleString()}
              </p>
              <p className="text-xs text-muted-foreground">
                {stats?.todayTotal || 0} orders processed
              </p>
            </div>
          </div>
        </div>

        {/* Quick Actions */}
        <div className="flex gap-2">
          <Button asChild variant="outline" size="sm" className="flex-1">
            <Link to="/orders">
              View Active Orders
              <ArrowRight className="h-4 w-4 ml-1" />
            </Link>
          </Button>
          <Button asChild variant="outline" size="sm" className="flex-1">
            <Link to="/order-history">
              Order History
              <ArrowRight className="h-4 w-4 ml-1" />
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
