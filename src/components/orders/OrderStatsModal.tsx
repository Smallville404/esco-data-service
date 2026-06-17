import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Loader2, BarChart3, Calendar, TrendingUp, Package } from "lucide-react";
import { format, startOfDay, subDays } from "date-fns";

// Network icons
import mtnIcon from "@/assets/networks/mtn.svg";
import telecelIcon from "@/assets/networks/telecel.svg";
import atIcon from "@/assets/networks/at.svg";

const networkIcons: Record<string, string> = {
  mtn: mtnIcon,
  telecel: telecelIcon,
  ishare: atIcon,
  bigtime: atIcon,
};

interface OrderStatsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

type DatePreset = "today" | "yesterday" | "custom";

export function OrderStatsModal({ open, onOpenChange }: OrderStatsModalProps) {
  const [datePreset, setDatePreset] = useState<DatePreset>("today");
  const [customDateFrom, setCustomDateFrom] = useState("");
  const [customDateTo, setCustomDateTo] = useState("");

  // Calculate date range based on preset
  const dateRange = useMemo(() => {
    const today = startOfDay(new Date());
    
    if (datePreset === "today") {
      return {
        from: format(today, "yyyy-MM-dd"),
        to: format(today, "yyyy-MM-dd"),
      };
    } else if (datePreset === "yesterday") {
      const yesterday = subDays(today, 1);
      return {
        from: format(yesterday, "yyyy-MM-dd"),
        to: format(yesterday, "yyyy-MM-dd"),
      };
    } else {
      return {
        from: customDateFrom,
        to: customDateTo,
      };
    }
  }, [datePreset, customDateFrom, customDateTo]);

  // Fetch orders for the selected date range
  const { data: orders, isLoading } = useQuery({
    queryKey: ["order-stats", dateRange.from, dateRange.to],
    queryFn: async () => {
      if (!dateRange.from || !dateRange.to) return [];

      const { data, error } = await supabase
        .from("transactions")
        .select(`
          id,
          amount,
          status,
          created_at,
          data_plans(size_gb, networks(name))
        `)
        .eq("type", "purchase")
        .not("plan_id", "is", null)
        .gte("created_at", dateRange.from)
        .lte("created_at", `${dateRange.to}T23:59:59`);

      if (error) throw error;
      return data || [];
    },
    enabled: open && !!dateRange.from && !!dateRange.to,
  });

  // Calculate stats by network
  const stats = useMemo(() => {
    const networks = ["mtn", "telecel", "ishare", "bigtime"];
    const networkStats: Record<string, { total: number; completed: number; pending: number; failed: number; amount: number }> = {};

    networks.forEach((network) => {
      networkStats[network] = { total: 0, completed: 0, pending: 0, failed: 0, amount: 0 };
    });

    (orders || []).forEach((order) => {
      const networkName = order.data_plans?.networks?.name?.toLowerCase() || "";
      const matchedNetwork = networks.find((n) => networkName.includes(n));
      
      if (matchedNetwork) {
        networkStats[matchedNetwork].total++;
        networkStats[matchedNetwork].amount += Number(order.amount);
        
        if (order.status === "completed") {
          networkStats[matchedNetwork].completed++;
        } else if (order.status === "pending" || order.status === "processing" || order.status === "initiated") {
          networkStats[matchedNetwork].pending++;
        } else if (order.status === "failed" || order.status === "cancelled") {
          networkStats[matchedNetwork].failed++;
        }
      }
    });

    const totalOrders = networks.reduce((sum, n) => sum + networkStats[n].total, 0);
    const totalAmount = networks.reduce((sum, n) => sum + networkStats[n].amount, 0);
    const totalCompleted = networks.reduce((sum, n) => sum + networkStats[n].completed, 0);
    const totalPending = networks.reduce((sum, n) => sum + networkStats[n].pending, 0);

    return { networkStats, totalOrders, totalAmount, totalCompleted, totalPending };
  }, [orders]);

  const getNetworkDisplayName = (network: string) => {
    const names: Record<string, string> = {
      mtn: "MTN",
      telecel: "Telecel",
      ishare: "iShare",
      bigtime: "BigTime",
    };
    return names[network] || network;
  };

  const getNetworkColor = (network: string) => {
    const colors: Record<string, string> = {
      mtn: "bg-yellow-500/10 border-yellow-500/30 text-yellow-600",
      telecel: "bg-red-500/10 border-red-500/30 text-red-600",
      ishare: "bg-blue-500/10 border-blue-500/30 text-blue-600",
      bigtime: "bg-purple-500/10 border-purple-500/30 text-purple-600",
    };
    return colors[network] || "bg-muted";
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" />
            Order Statistics
          </DialogTitle>
        </DialogHeader>

        {/* Date Presets */}
        <div className="flex flex-wrap gap-2 mb-4">
          <Button
            variant={datePreset === "today" ? "default" : "outline"}
            size="sm"
            onClick={() => setDatePreset("today")}
          >
            Today
          </Button>
          <Button
            variant={datePreset === "yesterday" ? "default" : "outline"}
            size="sm"
            onClick={() => setDatePreset("yesterday")}
          >
            Yesterday
          </Button>
          <Button
            variant={datePreset === "custom" ? "default" : "outline"}
            size="sm"
            onClick={() => setDatePreset("custom")}
          >
            Date Range
          </Button>
        </div>

        {/* Custom Date Range */}
        {datePreset === "custom" && (
          <div className="flex items-center gap-3 mb-4">
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <Input
                type="date"
                value={customDateFrom}
                onChange={(e) => setCustomDateFrom(e.target.value)}
                className="w-36"
                placeholder="From"
              />
            </div>
            <span className="text-muted-foreground">to</span>
            <div className="flex items-center gap-2">
              <Calendar className="h-4 w-4 text-muted-foreground" />
              <Input
                type="date"
                value={customDateTo}
                onChange={(e) => setCustomDateTo(e.target.value)}
                className="w-36"
                placeholder="To"
              />
            </div>
          </div>
        )}

        {/* Loading State */}
        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        ) : (
          <>
            {/* Summary Cards */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-6">
              <Card className="glass">
                <CardContent className="p-4 text-center">
                  <Package className="h-5 w-5 mx-auto mb-1 text-primary" />
                  <p className="text-2xl font-bold">{stats.totalOrders}</p>
                  <p className="text-xs text-muted-foreground">Total Orders</p>
                </CardContent>
              </Card>
              <Card className="glass">
                <CardContent className="p-4 text-center">
                  <TrendingUp className="h-5 w-5 mx-auto mb-1 text-green-500" />
                  <p className="text-2xl font-bold">{stats.totalCompleted}</p>
                  <p className="text-xs text-muted-foreground">Completed</p>
                </CardContent>
              </Card>
              <Card className="glass">
                <CardContent className="p-4 text-center">
                  <Loader2 className="h-5 w-5 mx-auto mb-1 text-yellow-500" />
                  <p className="text-2xl font-bold">{stats.totalPending}</p>
                  <p className="text-xs text-muted-foreground">Pending</p>
                </CardContent>
              </Card>
              <Card className="glass">
                <CardContent className="p-4 text-center">
                  <span className="text-lg">₵</span>
                  <p className="text-2xl font-bold">{stats.totalAmount.toFixed(2)}</p>
                  <p className="text-xs text-muted-foreground">Total Value</p>
                </CardContent>
              </Card>
            </div>

            {/* Network Breakdown */}
            <div className="space-y-3">
              <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wide">
                By Network
              </h3>
              <div className="grid gap-3">
                {["mtn", "telecel", "ishare", "bigtime"].map((network) => {
                  const networkData = stats.networkStats[network];
                  return (
                    <Card key={network} className={`border ${getNetworkColor(network)}`}>
                      <CardContent className="p-4">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-3">
                            <img
                              src={networkIcons[network]}
                              alt={network}
                              className="h-8 w-8 rounded-lg object-contain bg-white p-1"
                            />
                            <div>
                              <p className="font-semibold">{getNetworkDisplayName(network)}</p>
                              <p className="text-xs text-muted-foreground">
                                {networkData.total} orders • ₵{networkData.amount.toFixed(2)}
                              </p>
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant="secondary" className="bg-green-500/10 text-green-600">
                              {networkData.completed} ✓
                            </Badge>
                            <Badge variant="secondary" className="bg-yellow-500/10 text-yellow-600">
                              {networkData.pending} ⏳
                            </Badge>
                            {networkData.failed > 0 && (
                              <Badge variant="secondary" className="bg-red-500/10 text-red-600">
                                {networkData.failed} ✗
                              </Badge>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
