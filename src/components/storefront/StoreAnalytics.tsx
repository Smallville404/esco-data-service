import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ChartContainer, ChartTooltip, ChartTooltipContent } from "@/components/ui/chart";
import { BarChart, Bar, XAxis, YAxis, LineChart, Line, PieChart, Pie, Cell, AreaChart, Area } from "recharts";
import {
  TrendingUp,
  ShoppingCart,
  DollarSign,
  Package,
  Users,
  Loader2,
  Activity,
  Coins,
  Star,
  PhoneCall,
} from "lucide-react";
import { format, subDays, startOfDay, endOfDay } from "date-fns";
import { STOREFRONT_COMMISSION_FILTER } from "@/lib/commissionFilters";

const COLORS = [
  "hsl(var(--primary))",
  "hsl(var(--chart-2))",
  "hsl(var(--chart-3))",
  "hsl(var(--chart-4))",
];

interface StorefrontOrder {
  id: string;
  agent_id: string;
  amount: number;
  customer_name: string | null;
  customer_phone: string;
  order_type: string;
  status: string | null;
  payment_status: string | null;
  product_details: Record<string, unknown>;
  created_at: string | null;
}

interface Transaction {
  id: string;
  amount: number;
  commission_earned_by_parent: number | null;
  source: string | null;
  status: string;
  plan_id: string | null;
  created_at: string;
  data_plans: {
    size_gb: number;
    networks: {
      name: string;
    };
  } | null;
}

export default function StoreAnalytics() {
  const { user } = useAuth();

  const { data: orders, isLoading } = useQuery({
    queryKey: ["store-analytics-orders", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("storefront_orders")
        .select("*")
        .eq("agent_id", user?.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as StorefrontOrder[];
    },
    enabled: !!user?.id,
  });

  const { data: storefrontTransactions } = useQuery({
    queryKey: ["storefront-transactions", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("*, data_plans(size_gb, networks(name))")
        .eq("user_id", user?.id)
        .eq("source", "storefront")
        .eq("type", "purchase")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Transaction[];
    },
    enabled: !!user?.id,
  });

  const { data: commissionTransactions } = useQuery({
    queryKey: ["commission-transactions", user?.id],
    queryFn: async () => {
      // Query for storefront commission credits - support both new and legacy formats
      // New: type='credit' with source='storefront'
      // Legacy: type='commission' with reference like 'SF_COMM_%'
      const { data, error } = await supabase
        .from("transactions")
        .select("*")
        .eq("user_id", user?.id)
        .or(STOREFRONT_COMMISSION_FILTER)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const { data: products } = useQuery({
    queryKey: ["store-analytics-products", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("store_products")
        .select("*")
        .eq("owner_id", user?.id);
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  const totalOrders = orders?.length || 0;
  const completedOrders =
    orders?.filter((o) => o.status === "completed" || o.payment_status === "completed") || [];
  const totalRevenue = completedOrders.reduce((sum, o) => sum + Number(o.amount), 0);
  const pendingOrders =
    orders?.filter((o) => o.status === "pending" || o.payment_status === "pending").length || 0;
  const uniqueCustomers = new Set(orders?.map((o) => o.customer_phone)).size;

  const totalCommissions = commissionTransactions?.reduce((sum, t) => sum + Number(t.amount), 0) || 0;

  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const date = subDays(new Date(), 6 - i);
    const dayOrders = orders?.filter((o) => {
      if (!o.created_at) return false;
      const orderDate = new Date(o.created_at);
      return orderDate >= startOfDay(date) && orderDate <= endOfDay(date);
    });
    const dayCommissions = commissionTransactions?.filter((t) => {
      const txDate = new Date(t.created_at);
      return txDate >= startOfDay(date) && txDate <= endOfDay(date);
    });
    return {
      date: format(date, "EEE"),
      fullDate: format(date, "MMM dd"),
      orders: dayOrders?.length || 0,
      revenue: dayOrders?.reduce((sum, o) => sum + Number(o.amount), 0) || 0,
      commission: dayCommissions?.reduce((sum, t) => sum + Number(t.amount), 0) || 0,
    };
  });

  const planSales: Record<string, { name: string; count: number; revenue: number }> = {};
  storefrontTransactions?.forEach((tx) => {
    if (tx.data_plans) {
      const planName = `${tx.data_plans.size_gb}GB ${tx.data_plans.networks?.name || ""}`;
      if (!planSales[planName]) {
        planSales[planName] = { name: planName, count: 0, revenue: 0 };
      }
      planSales[planName].count += 1;
      planSales[planName].revenue += Number(tx.amount);
    }
  });
  const topPlans = Object.values(planSales)
    .sort((a, b) => b.count - a.count)
    .slice(0, 5);

  const orderTypeData = orders?.reduce((acc, order) => {
    const type = order.order_type || "other";
    acc[type] = (acc[type] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const pieData = Object.entries(orderTypeData || {}).map(([name, value]) => ({
    name:
      name === "data_bundle"
        ? "Data"
        : name === "afa_registration"
        ? "AFA"
        : name === "product"
        ? "Market"
        : name,
    value,
  }));

  const customerFrequency: Record<string, number> = {};
  orders?.forEach((o) => {
    customerFrequency[o.customer_phone] = (customerFrequency[o.customer_phone] || 0) + 1;
  });
  const repeatCustomers = Object.values(customerFrequency).filter((count) => count > 1).length;
  const avgOrdersPerCustomer = uniqueCustomers > 0 ? (totalOrders / uniqueCustomers).toFixed(1) : "0";

  const statusData = orders?.reduce((acc, order) => {
    const status = order.status || order.payment_status || "pending";
    acc[status] = (acc[status] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const chartConfig = {
    orders: { label: "Orders", color: "hsl(var(--primary))" },
    revenue: { label: "Revenue", color: "hsl(var(--chart-2))" },
    commission: { label: "Commission", color: "hsl(142 72% 45%)" },
  };

  return (
    <div className="w-full space-y-6 overflow-x-hidden">
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-5">
        <Card className="glass min-w-0 border-0 bg-gradient-to-br from-slate-900 to-slate-800 text-white">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 sm:h-12 sm:w-12">
                <ShoppingCart className="h-5 w-5 text-primary sm:h-6 sm:w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-bold leading-tight sm:text-2xl">{totalOrders}</p>
                <p className="text-xs text-slate-300 sm:text-sm">Total Orders</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass min-w-0 border-0 bg-gradient-to-br from-emerald-600 to-emerald-500 text-white">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 sm:h-12 sm:w-12">
                <DollarSign className="h-5 w-5 text-white sm:h-6 sm:w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-bold leading-tight sm:text-2xl">
                  GH₵ {totalRevenue.toLocaleString()}
                </p>
                <p className="text-xs text-emerald-100 sm:text-sm">Total Revenue</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass min-w-0 border-0 bg-gradient-to-br from-primary to-amber-500 text-slate-900">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/40 sm:h-12 sm:w-12">
                <Coins className="h-5 w-5 text-slate-900 sm:h-6 sm:w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-bold leading-tight sm:text-2xl">
                  GH₵ {totalCommissions.toFixed(2)}
                </p>
                <p className="text-xs text-slate-800 sm:text-sm">Commissions Earned</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass min-w-0 border-0 bg-gradient-to-br from-blue-600 to-blue-500 text-white">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/20 sm:h-12 sm:w-12">
                <Users className="h-5 w-5 text-white sm:h-6 sm:w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-bold leading-tight sm:text-2xl">{uniqueCustomers}</p>
                <p className="text-xs text-blue-100 sm:text-sm">Unique Customers</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="glass min-w-0 border-0 bg-gradient-to-br from-amber-500 to-amber-400 text-slate-900">
          <CardContent className="p-4 sm:p-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:gap-4">
              <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/40 sm:h-12 sm:w-12">
                <Activity className="h-5 w-5 text-amber-700 sm:h-6 sm:w-6" />
              </div>
              <div className="min-w-0">
                <p className="text-xl font-bold leading-tight sm:text-2xl">{pendingOrders}</p>
                <p className="text-xs text-slate-800 sm:text-sm">Pending Orders</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="glass min-w-0 overflow-hidden lg:col-span-3">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <TrendingUp className="h-5 w-5 text-primary" />
              Commission Trends
            </CardTitle>
            <CardDescription>Last 7 days earnings overview.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={chartConfig} className="h-72 w-full">
              <AreaChart data={last7Days}>
                <defs>
                  <linearGradient id="commissionGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="hsl(142 72% 45%)" stopOpacity={0.3} />
                    <stop offset="95%" stopColor="hsl(142 72% 45%)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <XAxis dataKey="date" />
                <YAxis />
                <ChartTooltip
                  content={<ChartTooltipContent />}
                  formatter={(value) => [`GH₵ ${Number(value).toFixed(2)}`, "Commission"]}
                />
                <Area
                  type="monotone"
                  dataKey="commission"
                  stroke="hsl(142 72% 45%)"
                  strokeWidth={2}
                  fill="url(#commissionGradient)"
                />
              </AreaChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="glass min-w-0 overflow-hidden lg:col-span-2">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <Package className="h-5 w-5 text-primary" />
              Order Types
            </CardTitle>
          </CardHeader>
          <CardContent>
            {pieData.length > 0 ? (
              <ChartContainer config={chartConfig} className="h-64 w-full">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={60}
                    outerRadius={80}
                    paddingAngle={5}
                    dataKey="value"
                    labelLine={false}
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  >
                    {pieData.map((_, index) => (
                      <Cell key={`cell-${index}`} fill={COLORS[index % COLORS.length]} />
                    ))}
                  </Pie>
                  <ChartTooltip content={<ChartTooltipContent />} />
                </PieChart>
              </ChartContainer>
            ) : (
              <div className="flex h-64 items-center justify-center text-muted-foreground">
                No orders yet
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="glass min-w-0 overflow-hidden">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-primary" />
              Orders
            </CardTitle>
            <CardDescription>Last 7 days volume.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={chartConfig} className="h-64 w-full">
              <BarChart data={last7Days}>
                <XAxis dataKey="date" />
                <YAxis allowDecimals={false} />
                <ChartTooltip content={<ChartTooltipContent />} />
                <Bar dataKey="orders" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>

        <Card className="glass min-w-0 overflow-hidden">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <DollarSign className="h-5 w-5 text-emerald-500" />
              Revenue
            </CardTitle>
            <CardDescription>Last 7 days earnings.</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer config={chartConfig} className="h-64 w-full">
              <LineChart data={last7Days}>
                <XAxis dataKey="date" />
                <YAxis />
                <ChartTooltip
                  content={<ChartTooltipContent />}
                  formatter={(value) => [`GH₵ ${Number(value).toFixed(2)}`, "Revenue"]}
                />
                <Line
                  type="monotone"
                  dataKey="revenue"
                  stroke="hsl(var(--chart-2))"
                  strokeWidth={2}
                  dot={{ fill: "hsl(var(--chart-2))" }}
                />
              </LineChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="glass min-w-0">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <Star className="h-5 w-5 text-primary" />
              Top Selling Plans
            </CardTitle>
            <CardDescription>Best performing data packages.</CardDescription>
          </CardHeader>
          <CardContent>
            {topPlans.length > 0 ? (
              <div className="space-y-4">
                {topPlans.map((plan, index) => (
                  <div key={plan.name} className="flex items-center justify-between gap-3 rounded-lg bg-muted/50 p-3">
                    <div className="flex items-center gap-3">
                      <div
                        className={`flex h-9 w-9 items-center justify-center rounded-full text-sm font-bold ${
                          index === 0
                            ? "bg-primary text-primary-foreground"
                            : index === 1
                            ? "bg-slate-400 text-white"
                            : index === 2
                            ? "bg-amber-700 text-white"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {index + 1}
                      </div>
                      <div className="min-w-0">
                        <p className="break-words font-medium text-foreground">{plan.name}</p>
                        <p className="text-xs text-muted-foreground">{plan.count} sales</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <p className="font-semibold text-foreground">GH₵ {plan.revenue.toFixed(2)}</p>
                      <p className="text-xs text-muted-foreground">revenue</p>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="flex h-48 items-center justify-center text-muted-foreground">
                No sales data yet
              </div>
            )}
          </CardContent>
        </Card>

        <Card className="glass min-w-0">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5 text-blue-500" />
              Customer Insights
            </CardTitle>
            <CardDescription>Understanding your customer base.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-xl border border-blue-500/20 bg-gradient-to-br from-blue-500/10 to-blue-600/5 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Users className="h-4 w-4 text-blue-500" />
                  <span className="text-xs text-muted-foreground">Unique Customers</span>
                </div>
                <p className="text-2xl font-bold text-foreground">{uniqueCustomers}</p>
              </div>

              <div className="rounded-xl border border-emerald-500/20 bg-gradient-to-br from-emerald-500/10 to-emerald-600/5 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <Star className="h-4 w-4 text-emerald-500" />
                  <span className="text-xs text-muted-foreground">Repeat Customers</span>
                </div>
                <p className="text-2xl font-bold text-foreground">{repeatCustomers}</p>
              </div>

              <div className="rounded-xl border border-primary/20 bg-gradient-to-br from-primary/10 to-amber-600/5 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <ShoppingCart className="h-4 w-4 text-primary" />
                  <span className="text-xs text-muted-foreground">Avg Orders/Customer</span>
                </div>
                <p className="text-2xl font-bold text-foreground">{avgOrdersPerCustomer}</p>
              </div>

              <div className="rounded-xl border border-purple-500/20 bg-gradient-to-br from-purple-500/10 to-purple-600/5 p-4">
                <div className="mb-2 flex items-center gap-2">
                  <PhoneCall className="h-4 w-4 text-purple-500" />
                  <span className="text-xs text-muted-foreground">Retention Rate</span>
                </div>
                <p className="text-2xl font-bold text-foreground">
                  {uniqueCustomers > 0 ? Math.round((repeatCustomers / uniqueCustomers) * 100) : 0}%
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="glass min-w-0">
          <CardHeader className="pb-2">
            <CardTitle>Order Status Breakdown</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {Object.entries(statusData || {}).map(([status, count]) => {
                const total = totalOrders || 1;
                const percentage = Math.round((count / total) * 100);
                return (
                  <div key={status} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <Badge
                        variant={
                          status === "completed"
                            ? "default"
                            : status === "failed"
                            ? "destructive"
                            : "secondary"
                        }
                      >
                        {status}
                      </Badge>
                      <span className="text-sm font-medium">
                        {count} ({percentage}%)
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-muted">
                      <div
                        className={`h-full rounded-full ${
                          status === "completed"
                            ? "bg-emerald-500"
                            : status === "failed"
                            ? "bg-red-500"
                            : status === "pending"
                            ? "bg-amber-500"
                            : "bg-blue-500"
                        }`}
                        style={{ width: `${percentage}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              {Object.keys(statusData || {}).length === 0 && (
                <p className="py-8 text-center text-muted-foreground">No orders to display</p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card className="glass min-w-0">
          <CardHeader className="pb-2">
            <CardTitle>Products Overview</CardTitle>
            <CardDescription>Your marketplace products.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="rounded-lg bg-muted p-4 text-center">
                <p className="text-3xl font-bold text-primary">{products?.length || 0}</p>
                <p className="text-sm text-muted-foreground">Total Products</p>
              </div>
              <div className="rounded-lg bg-muted p-4 text-center">
                <p className="text-3xl font-bold text-emerald-500">
                  {products?.filter((p) => p.is_active).length || 0}
                </p>
                <p className="text-sm text-muted-foreground">Active</p>
              </div>
              <div className="rounded-lg bg-muted p-4 text-center">
                <p className="text-3xl font-bold text-muted-foreground">
                  {products?.filter((p) => !p.is_active).length || 0}
                </p>
                <p className="text-sm text-muted-foreground">Hidden</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
