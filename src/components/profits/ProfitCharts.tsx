import { Skeleton } from "@/components/ui/skeleton";
import type { ReactNode } from "react";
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
  RadialBarChart,
  RadialBar,
} from "recharts";
import { TrendingUp, PieChart as PieIcon, BarChart3 } from "lucide-react";
import { cn } from "@/lib/utils";

interface NetworkData {
  revenue: number;
  cost: number;
  profit: number;
  count: number;
}

interface ProfitChartsProps {
  byNetwork: Record<string, NetworkData>;
  bySize: Record<string, NetworkData>;
  isLoading: boolean;
}

// Modern gradient color palette
const GRADIENT_COLORS = [
  { start: "#6366f1", end: "#8b5cf6" }, // Indigo to Purple
  { start: "#f59e0b", end: "#fbbf24" }, // Amber gradient
  { start: "#10b981", end: "#34d399" }, // Emerald gradient
  { start: "#ec4899", end: "#f472b6" }, // Pink gradient
  { start: "#3b82f6", end: "#60a5fa" }, // Blue gradient
];

const SOLID_COLORS = ["#6366f1", "#f59e0b", "#10b981", "#ec4899", "#3b82f6", "#8b5cf6", "#14b8a6"];

// Custom tooltip component
const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <div className="rounded-xl border border-border/50 bg-background/95 backdrop-blur-sm p-3 shadow-xl">
        <p className="font-semibold text-foreground mb-2">{label}</p>
        {payload.map((entry: any, index: number) => (
          <div key={index} className="flex items-center gap-2 text-sm">
            <div 
              className="w-3 h-3 rounded-full" 
              style={{ backgroundColor: entry.color }}
            />
            <span className="text-muted-foreground">{entry.name}:</span>
            <span className="font-medium text-foreground">
              GH₵{Number(entry.value).toFixed(2)}
            </span>
          </div>
        ))}
      </div>
    );
  }
  return null;
};

// Custom pie tooltip
const PieTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const data = payload[0];
    return (
      <div className="rounded-xl border border-border/50 bg-background/95 backdrop-blur-sm p-3 shadow-xl">
        <p className="font-semibold text-foreground">{data.name}</p>
        <p className="text-lg font-bold text-primary">GH₵{Number(data.value).toFixed(2)}</p>
        <p className="text-sm text-muted-foreground">
          {((data.percent || 0) * 100).toFixed(1)}% of total
        </p>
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

export function ProfitCharts({ byNetwork, bySize, isLoading }: ProfitChartsProps) {
  if (isLoading) {
    return (
      <div className="grid md:grid-cols-2 gap-4">
        {Array.from({ length: 3 }).map((_, i) => (
          <Skeleton key={i} className={cn("h-80 rounded-xl", i === 2 && "md:col-span-2")} />
        ))}
      </div>
    );
  }

  // Prepare data for network profit bar chart with improved formatting
  const networkChartData = Object.entries(byNetwork)
    .map(([name, data]) => ({
      name: name.length > 15 ? name.slice(0, 15) + "..." : name,
      fullName: name,
      Revenue: data.revenue,
      Cost: data.cost,
      Profit: data.profit,
      orders: data.count,
    }))
    .sort((a, b) => b.Revenue - a.Revenue);

  // Prepare data for profit distribution pie chart
  const profitPieData = Object.entries(byNetwork)
    .filter(([_, data]) => data.profit > 0)
    .map(([name, data], index) => ({
      name: name.length > 12 ? name.slice(0, 12) + "..." : name,
      fullName: name,
      value: data.profit,
      fill: SOLID_COLORS[index % SOLID_COLORS.length],
    }))
    .sort((a, b) => b.value - a.value);

  // Prepare data for size breakdown with gradient effect
  const sizeChartData = Object.entries(bySize)
    .sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]))
    .map(([size, data]) => ({
      name: size,
      Revenue: data.revenue,
      Cost: data.cost,
      Profit: data.profit,
      orders: data.count,
    }));

  // Calculate total for percentage in radial chart
  const totalProfit = Object.values(byNetwork).reduce((sum, d) => sum + Math.max(0, d.profit), 0);
  
  // Radial bar data for top performers
  const radialData = Object.entries(byNetwork)
    .filter(([_, data]) => data.profit > 0)
    .map(([name, data], index) => ({
      name: name.length > 10 ? name.slice(0, 10) + "..." : name,
      value: totalProfit > 0 ? (data.profit / totalProfit) * 100 : 0,
      profit: data.profit,
      fill: SOLID_COLORS[index % SOLID_COLORS.length],
    }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 5);

  return (
    <div className="grid md:grid-cols-2 gap-4">
      <ChartPanel
        title="Revenue by Network"
        description="Compare revenue, cost & profit per network"
        icon={BarChart3}
        iconClass="bg-[#f97316]/10 text-[#f97316]"
      >
        {networkChartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
              <BarChart data={networkChartData} layout="vertical" barGap={2}>
                <defs>
                  <linearGradient id="revenueGradient" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#6366f1" />
                    <stop offset="100%" stopColor="#8b5cf6" />
                  </linearGradient>
                  <linearGradient id="costGradient" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#f97316" />
                    <stop offset="100%" stopColor="#fb923c" />
                  </linearGradient>
                  <linearGradient id="profitGradient" x1="0" y1="0" x2="1" y2="0">
                    <stop offset="0%" stopColor="#10b981" />
                    <stop offset="100%" stopColor="#34d399" />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--muted-foreground) / 0.1)" horizontal={true} vertical={false} />
                <XAxis 
                  type="number" 
                  tickFormatter={(v) => `₵${v}`} 
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis 
                  type="category" 
                  dataKey="name" 
                  width={90} 
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<CustomTooltip />} cursor={{ fill: 'hsl(var(--muted) / 0.3)' }} />
                <Bar dataKey="Revenue" fill="url(#revenueGradient)" radius={[0, 4, 4, 0]} />
                <Bar dataKey="Cost" fill="url(#costGradient)" radius={[0, 4, 4, 0]} />
                <Bar dataKey="Profit" fill="url(#profitGradient)" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : (
            <div className="check-profits-chart-empty">
              <BarChart3 className="h-10 w-10 text-[#697a8d]/30" />
              <p>No data available</p>
            </div>
          )}
      </ChartPanel>

      <ChartPanel
        title="Profit Distribution"
        description="Share of profit by network"
        icon={PieIcon}
        iconClass="bg-emerald-500/10 text-emerald-600"
      >
        {profitPieData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
              <PieChart>
                <defs>
                  {profitPieData.map((entry, index) => (
                    <linearGradient key={`pieGrad-${index}`} id={`pieGradient${index}`} x1="0" y1="0" x2="1" y2="1">
                      <stop offset="0%" stopColor={GRADIENT_COLORS[index % GRADIENT_COLORS.length].start} />
                      <stop offset="100%" stopColor={GRADIENT_COLORS[index % GRADIENT_COLORS.length].end} />
                    </linearGradient>
                  ))}
                </defs>
                <Pie
                  data={profitPieData}
                  cx="50%"
                  cy="50%"
                  innerRadius={60}
                  outerRadius={100}
                  paddingAngle={3}
                  dataKey="value"
                  stroke="none"
                >
                  {profitPieData.map((_, index) => (
                    <Cell key={`cell-${index}`} fill={`url(#pieGradient${index})`} />
                  ))}
                </Pie>
                <Tooltip content={<PieTooltip />} />
                <Legend 
                  verticalAlign="bottom" 
                  height={36}
                  formatter={(value) => <span className="text-sm text-foreground">{value}</span>}
                />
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
        title="Profit by Data Size"
        description="Revenue and profit breakdown by bundle size"
        icon={TrendingUp}
        iconClass="bg-sky-500/10 text-sky-600"
        className="md:col-span-2"
      >
        {sizeChartData.length > 0 ? (
          <ResponsiveContainer width="100%" height={300}>
              <AreaChart data={sizeChartData}>
                <defs>
                  <linearGradient id="areaRevenue" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#6366f1" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#6366f1" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="areaCost" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#f97316" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#f97316" stopOpacity={0}/>
                  </linearGradient>
                  <linearGradient id="areaProfit" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.4}/>
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--muted-foreground) / 0.1)" />
                <XAxis 
                  dataKey="name" 
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <YAxis 
                  tickFormatter={(v) => `₵${v}`}
                  stroke="hsl(var(--muted-foreground))"
                  fontSize={12}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip content={<CustomTooltip />} />
                <Area 
                  type="monotone" 
                  dataKey="Revenue" 
                  stroke="#6366f1" 
                  strokeWidth={2}
                  fill="url(#areaRevenue)" 
                />
                <Area 
                  type="monotone" 
                  dataKey="Cost" 
                  stroke="#f97316" 
                  strokeWidth={2}
                  fill="url(#areaCost)" 
                />
                <Area 
                  type="monotone" 
                  dataKey="Profit" 
                  stroke="#10b981" 
                  strokeWidth={2}
                  fill="url(#areaProfit)" 
                />
                <Legend 
                  verticalAlign="top" 
                  height={36}
                  formatter={(value) => <span className="text-sm text-foreground">{value}</span>}
                />
              </AreaChart>
            </ResponsiveContainer>
          ) : (
            <div className="check-profits-chart-empty">
              <TrendingUp className="h-10 w-10 text-[#697a8d]/30" />
              <p>No data bundle orders available</p>
            </div>
          )}
      </ChartPanel>
    </div>
  );
}
