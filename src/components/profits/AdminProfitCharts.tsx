import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
  Area,
  AreaChart,
} from "recharts";
import { TrendingUp, PieChart as PieIcon, BarChart3, Activity } from "lucide-react";
import { cn } from "@/lib/utils";

interface NetworkData {
  revenue: number;
  cost: number;
  profit: number;
  count: number;
}

interface AdminProfitChartsProps {
  byNetwork: Record<string, NetworkData>;
  bySource: Record<string, NetworkData>;
  byDate: Record<string, NetworkData>;
  isLoading: boolean;
}

const GRADIENT_COLORS = [
  { start: "#6366f1", end: "#8b5cf6" },
  { start: "#10b981", end: "#34d399" },
  { start: "#f59e0b", end: "#fbbf24" },
  { start: "#ec4899", end: "#f472b6" },
  { start: "#3b82f6", end: "#60a5fa" },
];

const SOLID_COLORS = ["#6366f1", "#10b981", "#f59e0b", "#ec4899", "#3b82f6", "#8b5cf6", "#14b8a6"];

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-xl border border-border/50 bg-background/95 backdrop-blur-sm p-3 shadow-xl">
        <p className="font-semibold text-foreground mb-2">{label}</p>
        {payload.map((entry: any, index: number) => (
          <div key={index} className="flex items-center gap-2 text-sm">
            <div className="w-3 h-3 rounded-full" style={{ backgroundColor: entry.color }} />
            <span className="text-muted-foreground">{entry.name}:</span>
            <span className="font-medium text-foreground">GH₵{Number(entry.value).toFixed(2)}</span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

const PieTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0];
    return (
      <div className="rounded-xl border border-border/50 bg-background/95 backdrop-blur-sm p-3 shadow-xl">
        <p className="font-semibold text-foreground">{data.name}</p>
        <p className="text-lg font-bold text-primary">GH₵{Number(data.value).toFixed(2)}</p>
        <p className="text-sm text-muted-foreground">{((data.percent || 0) * 100).toFixed(1)}% of total</p>
      </div>
    );
  }
  return null;
};

function ChartPanel({
  title,
  description,
  icon: Icon,
  iconClass,
  children,
  className,
}: {
  title: string;
  description: string;
  icon: typeof BarChart3;
  iconClass: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("wallet-history-card overflow-hidden", className)}>
      <div className="orders-table-toolbar">
        <div className="flex items-start gap-3">
          <div className={cn("flex h-10 w-10 shrink-0 items-center justify-center rounded-xl", iconClass)}>
            <Icon className="h-5 w-5" />
          </div>
          <div>
            <h5>{title}</h5>
            <small>{description}</small>
          </div>
        </div>
      </div>
      <div className="p-4 sm:p-6">{children}</div>
    </div>
  );
}

export function AdminProfitCharts({ byNetwork, bySource, byDate, isLoading }: AdminProfitChartsProps) {
  if (isLoading) {
    return (
      <div className="grid md:grid-cols-2 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-80 rounded-xl" />
        ))}
      </div>
    );
  }

  const networkChartData = Object.entries(byNetwork)
    .map(([name, data]) => ({
      name: name.length > 12 ? name.slice(0, 12) + "..." : name,
      fullName: name,
      Profit: data.profit,
      Orders: data.count,
    }))
    .sort((a, b) => b.Profit - a.Profit);

  const sourcePieData = Object.entries(bySource)
    .filter(([_, data]) => data.profit > 0)
    .map(([name, data], index) => ({
      name,
      value: data.profit,
      fill: SOLID_COLORS[index % SOLID_COLORS.length],
    }))
    .sort((a, b) => b.value - a.value);

  const dateChartData = Object.entries(byDate)
    .map(([date, data]) => ({
      name: date,
      Profit: data.profit,
      Orders: data.count,
    }))
    .slice(-14);

  const revenueVsCostData = Object.entries(byNetwork)
    .map(([name, data]) => ({
      name: name.length > 10 ? name.slice(0, 10) + "..." : name,
      Revenue: data.revenue,
      Cost: data.cost,
      Profit: data.profit,
    }))
    .sort((a, b) => b.Revenue - a.Revenue);

  return (
    <div className="grid md:grid-cols-2 gap-4">
      <ChartPanel
        title="Profit by Network"
        description="Your earnings per network"
        icon={BarChart3}
        iconClass="bg-[#f97316]/10 text-[#f97316]"
      >
        {networkChartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={networkChartData}>
              <defs>
                <linearGradient id="adminProfitBarGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="#10b981" />
                  <stop offset="100%" stopColor="#059669" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--muted-foreground) / 0.1)" vertical={false} />
              <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis tickFormatter={(v) => `₵${v}`} stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.3)" }} />
              <Bar dataKey="Profit" fill="url(#adminProfitBarGradient)" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="check-profits-chart-empty">
            <BarChart3 className="h-10 w-10 text-[#697a8d]/30" />
            <p>No profit data available</p>
          </div>
        )}
      </ChartPanel>

      <ChartPanel
        title="Profit by Source"
        description="Agent sales vs storefront earnings"
        icon={PieIcon}
        iconClass="bg-emerald-500/10 text-emerald-600"
      >
        {sourcePieData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <PieChart>
              <defs>
                {sourcePieData.map((_, index) => (
                  <linearGradient key={`pieGrad-${index}`} id={`adminPieGradient${index}`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor={GRADIENT_COLORS[index % GRADIENT_COLORS.length].start} />
                    <stop offset="100%" stopColor={GRADIENT_COLORS[index % GRADIENT_COLORS.length].end} />
                  </linearGradient>
                ))}
              </defs>
              <Pie data={sourcePieData} cx="50%" cy="50%" innerRadius={55} outerRadius={90} paddingAngle={3} dataKey="value" stroke="none">
                {sourcePieData.map((_, index) => (
                  <Cell key={`cell-${index}`} fill={`url(#adminPieGradient${index})`} />
                ))}
              </Pie>
              <Tooltip content={<PieTooltip />} />
              <Legend verticalAlign="bottom" height={36} formatter={(value) => <span className="text-sm text-foreground">{value}</span>} />
            </PieChart>
          </ResponsiveContainer>
        ) : (
          <div className="check-profits-chart-empty">
            <PieIcon className="h-10 w-10 text-[#697a8d]/30" />
            <p>No profit data available</p>
          </div>
        )}
      </ChartPanel>

      <ChartPanel
        title="Profit Trend"
        description="Daily profit over time"
        icon={Activity}
        iconClass="bg-sky-500/10 text-sky-600"
      >
        {dateChartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={dateChartData}>
              <defs>
                <linearGradient id="adminProfitAreaGradient" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#10b981" stopOpacity={0.4} />
                  <stop offset="95%" stopColor="#10b981" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--muted-foreground) / 0.1)" />
              <XAxis dataKey="name" stroke="hsl(var(--muted-foreground))" fontSize={11} tickLine={false} axisLine={false} />
              <YAxis tickFormatter={(v) => `₵${v}`} stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="Profit" stroke="#10b981" strokeWidth={2} fill="url(#adminProfitAreaGradient)" />
            </AreaChart>
          </ResponsiveContainer>
        ) : (
          <div className="check-profits-chart-empty">
            <Activity className="h-10 w-10 text-[#697a8d]/30" />
            <p>No trend data available</p>
          </div>
        )}
      </ChartPanel>

      <ChartPanel
        title="Revenue vs Cost"
        description="Compare earnings and expenses"
        icon={TrendingUp}
        iconClass="bg-amber-500/10 text-amber-600"
      >
        {revenueVsCostData.length > 0 ? (
          <ResponsiveContainer width="100%" height={280}>
            <BarChart data={revenueVsCostData} layout="vertical" barGap={2}>
              <defs>
                <linearGradient id="revenueGradientAdmin" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#6366f1" />
                  <stop offset="100%" stopColor="#8b5cf6" />
                </linearGradient>
                <linearGradient id="costGradientAdmin" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#f97316" />
                  <stop offset="100%" stopColor="#fb923c" />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--muted-foreground) / 0.1)" horizontal vertical={false} />
              <XAxis type="number" tickFormatter={(v) => `₵${v}`} stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
              <YAxis type="category" dataKey="name" width={80} stroke="hsl(var(--muted-foreground))" fontSize={12} tickLine={false} axisLine={false} />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: "hsl(var(--muted) / 0.3)" }} />
              <Bar dataKey="Revenue" fill="url(#revenueGradientAdmin)" radius={[0, 4, 4, 0]} />
              <Bar dataKey="Cost" fill="url(#costGradientAdmin)" radius={[0, 4, 4, 0]} />
            </BarChart>
          </ResponsiveContainer>
        ) : (
          <div className="check-profits-chart-empty">
            <TrendingUp className="h-10 w-10 text-[#697a8d]/30" />
            <p>No data available</p>
          </div>
        )}
      </ChartPanel>
    </div>
  );
}
