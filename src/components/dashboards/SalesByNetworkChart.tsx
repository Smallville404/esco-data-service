import { useMemo, useState } from "react";
import { BarChart3, GraduationCap } from "lucide-react";
import { PieChart, Pie, Cell, ResponsiveContainer, Sector, Tooltip } from "recharts";
import { cn } from "@/lib/utils";

export interface NetworkSale {
  key: string;
  label: string;
  amount: number;
  barColor: string;
  icon?: string;
  iconBg: string;
  useLucideIcon?: "graduation";
}

interface SalesByNetworkChartProps {
  networks: NetworkSale[];
  totalSales: number;
  formatAmount: (amount: number) => string;
  className?: string;
}

type ChartRow = NetworkSale & {
  sharePct: number;
  value: number;
};

function NetworkIconBadge({ network, size = "md" }: { network: NetworkSale; size?: "sm" | "md" }) {
  const dim = size === "sm" ? "h-7 w-7" : "h-9 w-9";
  const imgDim = size === "sm" ? "h-4 w-4" : "h-5 w-5";

  return (
    <span
      className={cn(
        "flex shrink-0 items-center justify-center rounded-xl shadow-sm ring-1 ring-black/5 dark:ring-white/10",
        dim,
        network.iconBg,
      )}
    >
      {network.icon ? (
        <img src={network.icon} alt="" className={cn(imgDim, "object-contain")} />
      ) : network.useLucideIcon === "graduation" ? (
        <GraduationCap className={cn(size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4", "text-white")} />
      ) : (
        <span className="text-[10px] font-bold text-white">{network.label.slice(0, 2)}</span>
      )}
    </span>
  );
}

function DonutTooltip({
  active,
  payload,
  formatAmount,
}: {
  active?: boolean;
  payload?: Array<{ payload: ChartRow }>;
  formatAmount: (amount: number) => string;
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  return (
    <div className="rounded-xl border border-slate-200/80 bg-white/95 px-3 py-2 shadow-xl backdrop-blur-sm dark:border-border dark:bg-popover/95">
      <p className="text-xs font-semibold text-slate-800 dark:text-foreground">{row.label}</p>
      <p className="text-sm font-bold tabular-nums text-[#f97316] dark:text-primary">{formatAmount(row.amount)}</p>
      <p className="text-[10px] text-slate-500 dark:text-muted-foreground">{row.sharePct.toFixed(1)}% share</p>
    </div>
  );
}

function ActiveDonutSector(props: {
  cx: number;
  cy: number;
  innerRadius: number;
  outerRadius: number;
  startAngle: number;
  endAngle: number;
  fill: string;
}) {
  const { cx, cy, innerRadius, outerRadius, startAngle, endAngle, fill } = props;
  return (
    <Sector
      cx={cx}
      cy={cy}
      innerRadius={innerRadius - 2}
      outerRadius={outerRadius + 8}
      startAngle={startAngle}
      endAngle={endAngle}
      fill={fill}
      stroke="white"
      strokeWidth={3}
      className="dark:stroke-card"
    />
  );
}

export function SalesByNetworkChart({
  networks,
  totalSales,
  formatAmount,
  className,
}: SalesByNetworkChartProps) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [activeKey, setActiveKey] = useState<string | null>(null);

  const chartTotal = useMemo(() => networks.reduce((sum, n) => sum + n.amount, 0), [networks]);

  const rows = useMemo(
    () =>
      networks
        .map((n) => ({
          ...n,
          value: n.amount,
          sharePct: chartTotal > 0 ? (n.amount / chartTotal) * 100 : 0,
        }))
        .sort((a, b) => b.amount - a.amount),
    [networks, chartTotal],
  );

  const pieData = useMemo(() => rows.filter((n) => n.amount > 0), [rows]);

  const hasData = chartTotal > 0;
  const highlightedKey =
    activeKey ?? (activeIndex != null && pieData[activeIndex] ? pieData[activeIndex].key : null);

  const onPieEnter = (_: unknown, index: number) => {
    setActiveIndex(index);
    setActiveKey(pieData[index]?.key ?? null);
  };

  const onPieLeave = () => {
    setActiveIndex(null);
    setActiveKey(null);
  };

  return (
    <div
      className={cn(
        "overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm dark:border-border dark:bg-card",
        className,
      )}
    >
      <div className="border-b border-slate-100 bg-gradient-to-r from-[#f97316]/5 via-white to-amber-50/40 px-4 py-3.5 dark:border-border dark:from-primary/10 dark:via-card dark:to-amber-950/20 sm:px-5 sm:py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="flex items-center gap-2 text-base font-bold text-slate-800 dark:text-foreground sm:text-lg">
              <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#f97316]/10 text-[#f97316] dark:bg-primary/15 dark:text-primary">
                <BarChart3 className="h-4 w-4" />
              </span>
              Sales by Network
            </h2>
            <p className="mt-0.5 text-xs text-slate-500 dark:text-muted-foreground">
              Data bundles, AFA, and result checkers
            </p>
          </div>
          <div className="rounded-xl border border-slate-200/80 bg-white px-3 py-2 dark:border-border dark:bg-background/60 sm:px-4">
            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 dark:text-muted-foreground">
              Total sales
            </p>
            <p className="text-lg font-bold tabular-nums text-slate-800 dark:text-foreground sm:text-xl">
              {formatAmount(totalSales)}
            </p>
          </div>
        </div>
      </div>

      <div className="p-4 sm:p-5 md:p-6">
        {!hasData ? (
          <div className="flex min-h-[14rem] flex-col items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/50 px-4 py-10 text-center dark:border-border dark:bg-muted/30">
            <BarChart3 className="mb-2 h-8 w-8 text-slate-300 dark:text-muted-foreground" />
            <p className="text-sm font-medium text-slate-600 dark:text-muted-foreground">No sales data yet</p>
            <p className="mt-1 text-xs text-slate-400 dark:text-muted-foreground/80">
              Completed orders will appear here by network and product type.
            </p>
          </div>
        ) : (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] lg:items-center">
            {/* Donut chart — Sneat-style distribution ring */}
            <div className="relative mx-auto w-full max-w-[280px] sm:max-w-[320px]">
              <ResponsiveContainer width="100%" height={260}>
                <PieChart>
                  <defs>
                    {pieData.map((entry) => (
                      <linearGradient
                        key={`grad-${entry.key}`}
                        id={`salesGrad-${entry.key}`}
                        x1="0"
                        y1="0"
                        x2="1"
                        y2="1"
                      >
                        <stop offset="0%" stopColor={entry.barColor} stopOpacity={1} />
                        <stop offset="100%" stopColor={entry.barColor} stopOpacity={0.72} />
                      </linearGradient>
                    ))}
                  </defs>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius="62%"
                    outerRadius="88%"
                    paddingAngle={pieData.length > 1 ? 4 : 0}
                    dataKey="value"
                    stroke="none"
                    activeIndex={activeIndex ?? undefined}
                    activeShape={ActiveDonutSector}
                    onMouseEnter={onPieEnter}
                    onMouseLeave={onPieLeave}
                  >
                    {pieData.map((entry, index) => (
                      <Cell
                        key={entry.key}
                        fill={`url(#salesGrad-${entry.key})`}
                        opacity={highlightedKey && highlightedKey !== entry.key ? 0.45 : 1}
                        className="cursor-pointer outline-none transition-opacity duration-200"
                        onMouseEnter={() => {
                          setActiveIndex(index);
                          setActiveKey(entry.key);
                        }}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    content={<DonutTooltip formatAmount={formatAmount} />}
                    wrapperStyle={{ zIndex: 20 }}
                  />
                </PieChart>
              </ResponsiveContainer>

              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-muted-foreground">
                  Total
                </p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-slate-800 dark:text-foreground sm:text-2xl">
                  {formatAmount(totalSales)}
                </p>
                {highlightedKey && (
                  <p className="mt-1 text-xs font-medium text-[#f97316] dark:text-primary">
                    {rows.find((r) => r.key === highlightedKey)?.label}
                  </p>
                )}
              </div>
            </div>

            {/* Icon legend with progress bars — Sneat statistics list */}
            <div className="space-y-2.5">
              {rows.map((network) => {
                const isActive = highlightedKey === network.key;
                return (
                  <button
                    key={network.key}
                    type="button"
                    className={cn(
                      "group w-full rounded-xl border px-3 py-2.5 text-left transition-all duration-200 sm:px-3.5 sm:py-3",
                      isActive
                        ? "border-[#f97316]/35 bg-[#f97316]/5 shadow-sm dark:border-primary/40 dark:bg-primary/10"
                        : "border-slate-100 bg-slate-50/50 hover:border-slate-200 hover:bg-white dark:border-border/60 dark:bg-muted/20 dark:hover:bg-muted/40",
                    )}
                    onMouseEnter={() => {
                      setActiveKey(network.key);
                      const idx = pieData.findIndex((p) => p.key === network.key);
                      setActiveIndex(idx >= 0 ? idx : null);
                    }}
                    onMouseLeave={onPieLeave}
                    onFocus={() => {
                      setActiveKey(network.key);
                      const idx = pieData.findIndex((p) => p.key === network.key);
                      setActiveIndex(idx >= 0 ? idx : null);
                    }}
                    onBlur={onPieLeave}
                  >
                    <div className="flex items-center gap-3">
                      <NetworkIconBadge network={network} size="sm" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="truncate text-sm font-semibold text-slate-700 dark:text-foreground">
                            {network.label}
                          </p>
                          <p className="shrink-0 text-sm font-bold tabular-nums text-slate-800 dark:text-foreground">
                            {formatAmount(network.amount)}
                          </p>
                        </div>
                        <div className="mt-2 flex items-center gap-2.5">
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-200/70 dark:bg-muted">
                            <div
                              className="h-full rounded-full transition-all duration-500 ease-out"
                              style={{
                                width: `${Math.max(network.sharePct, network.amount > 0 ? 4 : 0)}%`,
                                background: `linear-gradient(90deg, ${network.barColor}, ${network.barColor}cc)`,
                                boxShadow: isActive ? `0 0 12px ${network.barColor}66` : undefined,
                              }}
                            />
                          </div>
                          <span className="w-9 shrink-0 text-right text-xs font-semibold tabular-nums text-slate-500 dark:text-muted-foreground">
                            {network.sharePct.toFixed(0)}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
