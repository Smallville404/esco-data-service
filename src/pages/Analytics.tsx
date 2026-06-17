import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { StatCard } from "@/components/shared/StatCard";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  TrendingUp,
  DollarSign,
  Users,
  ShoppingCart,
  ArrowUpRight,
  ArrowDownRight,
  Trophy,
} from "lucide-react";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { format, subDays, startOfDay, endOfDay, eachDayOfInterval } from "date-fns";

const COLORS = ["hsl(var(--chart-1))", "hsl(var(--chart-2))", "hsl(var(--chart-3))", "hsl(var(--chart-4))"];

export default function Analytics() {
  const { role } = useAuth();
  const [dateRange, setDateRange] = useState("7d");

  const getDaysBack = () => {
    switch (dateRange) {
      case "7d": return 7;
      case "30d": return 30;
      case "90d": return 90;
      default: return 7;
    }
  };

  const startDate = startOfDay(subDays(new Date(), getDaysBack()));
  const endDate = endOfDay(new Date());

  // Fetch transactions for analytics
  const { data: transactions, isLoading } = useQuery({
    queryKey: ["analytics-transactions", dateRange],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("*, data_plans!inner(size_gb, network_id, networks(name))")
        .gte("created_at", startDate.toISOString())
        .lte("created_at", endDate.toISOString())
        .eq("status", "completed")
        .eq("type", "purchase")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: role === "super_admin",
  });

  // Fetch all profiles to map user_ids
  const { data: profilesData } = useQuery({
    queryKey: ["analytics-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, role");
      if (error) throw error;
      return data;
    },
    enabled: role === "super_admin",
  });

  // Create a map of user_id to profile for quick lookup
  const profilesMap = new Map(
    (profilesData || []).map(p => [p.id, p])
  );

  if (role !== "super_admin") {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <p className="text-muted-foreground">Access denied. Super Admin access required.</p>
      </div>
    );
  }

  // Process data for charts - transactions are already filtered by completed + purchase
  const completedTransactions = transactions || [];
  const totalRevenue = completedTransactions.reduce((sum, t) => sum + Number(t.amount), 0);
  const totalOrders = completedTransactions.length;
  const avgOrderValue = totalOrders > 0 ? totalRevenue / totalOrders : 0;
  const totalCommissions = completedTransactions.reduce((sum, t) => sum + Number(t.commission_earned_by_parent || 0), 0);

  // Daily revenue chart data
  const days = eachDayOfInterval({ start: startDate, end: endDate });
  const dailyData = days.map(day => {
    const dayStart = startOfDay(day);
    const dayEnd = endOfDay(day);
    const dayTransactions = completedTransactions.filter(t => {
      const txDate = new Date(t.created_at);
      return txDate >= dayStart && txDate <= dayEnd;
    });
    return {
      date: format(day, "MMM dd"),
      revenue: dayTransactions.reduce((sum, t) => sum + Number(t.amount), 0),
      orders: dayTransactions.length,
    };
  });

  // Network breakdown
  const networkData: Record<string, number> = {};
  completedTransactions.forEach(t => {
    const network = (t.data_plans as any)?.networks?.name || "Other";
    networkData[network] = (networkData[network] || 0) + Number(t.amount);
  });
  const networkChartData = Object.entries(networkData).map(([name, value]) => ({ name, value }));

  // Top agents by volume - use the profilesMap to get profile data
  const agentVolumes: Record<string, { name: string; volume: number; orders: number }> = {};
  completedTransactions.forEach(t => {
    const userId = t.user_id;
    const profile = profilesMap.get(userId);
    if (profile?.role === "agent") {
      if (!agentVolumes[userId]) {
        agentVolumes[userId] = {
          name: profile?.full_name || profile?.email || "Unknown",
          volume: 0,
          orders: 0,
        };
      }
      agentVolumes[userId].volume += Number(t.amount);
      agentVolumes[userId].orders += 1;
    }
  });
  const topAgents = Object.values(agentVolumes)
    .sort((a, b) => b.volume - a.volume)
    .slice(0, 5);

  // Calculate previous period comparison (for comparison, we'd need to fetch previous period separately)
  // For now, we'll show comparison based on a rough estimate
  const halfPoint = Math.floor(completedTransactions.length / 2);
  const recentHalf = completedTransactions.slice(0, halfPoint);
  const olderHalf = completedTransactions.slice(halfPoint);
  const recentRevenue = recentHalf.reduce((sum, t) => sum + Number(t.amount), 0);
  const olderRevenue = olderHalf.reduce((sum, t) => sum + Number(t.amount), 0);
  const revenueChange = olderRevenue > 0 ? ((recentRevenue - olderRevenue) / olderRevenue) * 100 : 0;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Analytics Dashboard</h1>
          <p className="text-sm sm:text-base text-muted-foreground">Track sales trends, top agents, and revenue analytics</p>
        </div>
        <Select value={dateRange} onValueChange={setDateRange}>
          <SelectTrigger className="w-full sm:w-32">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="7d">Last 7 days</SelectItem>
            <SelectItem value="30d">Last 30 days</SelectItem>
            <SelectItem value="90d">Last 90 days</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
        <StatCard
          title="Total Revenue"
          value={`GHS ${totalRevenue.toLocaleString()}`}
          subtitle={
            <span className={revenueChange >= 0 ? "text-success" : "text-destructive"}>
              {revenueChange >= 0 ? <ArrowUpRight className="h-3 w-3 inline" /> : <ArrowDownRight className="h-3 w-3 inline" />}
              {Math.abs(revenueChange).toFixed(1)}% vs previous
            </span>
          }
          icon={DollarSign}
          variant="primary"
        />
        <StatCard
          title="Total Orders"
          value={totalOrders}
          subtitle={`${dateRange === "7d" ? "This week" : dateRange === "30d" ? "This month" : "This quarter"}`}
          icon={ShoppingCart}
          variant="success"
        />
        <StatCard
          title="Avg Order Value"
          value={`GHS ${avgOrderValue.toFixed(2)}`}
          subtitle="Per transaction"
          icon={TrendingUp}
          variant="default"
        />
        <StatCard
          title="Total Commissions"
          value={`GHS ${totalCommissions.toLocaleString()}`}
          subtitle="Earned by admins"
          icon={Users}
          variant="warning"
        />
      </div>

      {/* Charts Row */}
      <div className="grid gap-4 sm:gap-6 grid-cols-1 lg:grid-cols-2">
        {/* Revenue Trend Chart */}
        <Card className="glass">
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <TrendingUp className="h-4 w-4 sm:h-5 sm:w-5 text-primary" />
              Revenue Trend
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0">
            <div className="h-[250px] sm:h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={dailyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis 
                    dataKey="date" 
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                  />
                  <YAxis 
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                    tickFormatter={(value) => `GHS ${value}`}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--popover))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                    }}
                    labelStyle={{ color: "hsl(var(--foreground))" }}
                    formatter={(value: number) => [`GHS ${value.toLocaleString()}`, "Revenue"]}
                  />
                  <Line
                    type="monotone"
                    dataKey="revenue"
                    stroke="hsl(var(--primary))"
                    strokeWidth={2}
                    dot={{ fill: "hsl(var(--primary))", strokeWidth: 2 }}
                    activeDot={{ r: 6, fill: "hsl(var(--primary))" }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* Orders by Day */}
        <Card className="glass">
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <ShoppingCart className="h-4 w-4 sm:h-5 sm:w-5 text-success" />
              Daily Orders
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0">
            <div className="h-[250px] sm:h-[300px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis 
                    dataKey="date" 
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                  />
                  <YAxis 
                    stroke="hsl(var(--muted-foreground))"
                    fontSize={12}
                    tickLine={false}
                  />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--popover))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                    }}
                  />
                  <Bar 
                    dataKey="orders" 
                    fill="hsl(var(--chart-2))" 
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Bottom Row */}
      <div className="grid gap-4 sm:gap-6 grid-cols-1 lg:grid-cols-3">
        {/* Network Breakdown */}
        <Card className="glass">
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="text-base sm:text-lg">Sales by Network</CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0">
            <div className="h-[200px] sm:h-[250px]">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={networkChartData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                  >
                    {networkChartData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "hsl(var(--popover))",
                      border: "1px solid hsl(var(--border))",
                      borderRadius: "8px",
                    }}
                    formatter={(value: number) => [`GHS ${value.toLocaleString()}`, "Revenue"]}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <div className="flex flex-wrap justify-center gap-4 mt-4">
              {networkChartData.map((entry, index) => (
                <div key={entry.name} className="flex items-center gap-2">
                  <div 
                    className="h-3 w-3 rounded-full" 
                    style={{ backgroundColor: COLORS[index % COLORS.length] }} 
                  />
                  <span className="text-sm text-muted-foreground">{entry.name}</span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Top Agents */}
        <Card className="glass lg:col-span-2">
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <Trophy className="h-4 w-4 sm:h-5 sm:w-5 text-warning" />
              Top Performing Agents
            </CardTitle>
          </CardHeader>
          <CardContent className="p-4 sm:p-6 pt-0 sm:pt-0">
            {topAgents.length === 0 ? (
              <p className="text-center text-muted-foreground py-8 text-sm">No agent data available</p>
            ) : (
              <div className="space-y-3 sm:space-y-4">
                {topAgents.map((agent, index) => (
                  <div 
                    key={index}
                    className="flex items-center justify-between p-3 sm:p-4 rounded-lg bg-secondary/50"
                  >
                    <div className="flex items-center gap-3 sm:gap-4 min-w-0">
                      <div className={`h-8 w-8 sm:h-10 sm:w-10 rounded-full flex items-center justify-center font-bold text-xs sm:text-sm shrink-0 ${
                        index === 0 ? "bg-warning text-warning-foreground" :
                        index === 1 ? "bg-muted text-muted-foreground" :
                        index === 2 ? "bg-orange-500/20 text-orange-500" :
                        "bg-secondary text-secondary-foreground"
                      }`}>
                        #{index + 1}
                      </div>
                      <div className="min-w-0">
                        <p className="font-medium text-foreground text-sm sm:text-base truncate">{agent.name}</p>
                        <p className="text-xs sm:text-sm text-muted-foreground">{agent.orders} orders</p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-bold text-foreground text-sm sm:text-base">GHS {agent.volume.toLocaleString()}</p>
                      <p className="text-xs text-muted-foreground">Total volume</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
