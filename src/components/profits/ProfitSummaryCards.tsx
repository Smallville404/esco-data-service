import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Package,
  AlertTriangle,
  Percent,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface ProfitSummaryCardsProps {
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  avgProfitMargin: number;
  orderCount: number;
  ordersWithoutCost: number;
  isLoading: boolean;
}

const formatGhs = (amount: number) =>
  `GHS ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function ProfitSummaryCards({
  totalRevenue,
  totalCost,
  totalProfit,
  avgProfitMargin,
  orderCount,
  ordersWithoutCost,
  isLoading,
}: ProfitSummaryCardsProps) {
  if (isLoading) {
    return (
      <div className="wallet-topups-stat-grid">
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" />
        ))}
      </div>
    );
  }

  const cards = [
    {
      label: "Total Revenue",
      value: formatGhs(totalRevenue),
      meta: "Order sales",
      icon: DollarSign,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "Sales",
    },
    {
      label: "Total Cost",
      value: formatGhs(totalCost),
      meta: "Provider & tier costs",
      icon: TrendingDown,
      cardClass: "border-orange-200 from-orange-50 to-white",
      accentClass: "bg-orange-500",
      chip: "Cost",
    },
    {
      label: "Net Profit",
      value: formatGhs(totalProfit),
      meta: totalProfit >= 0 ? "Positive margin" : "Review pricing",
      icon: totalProfit >= 0 ? TrendingUp : TrendingDown,
      cardClass:
        totalProfit >= 0
          ? "border-emerald-200 from-emerald-50 to-white"
          : "border-rose-200 from-rose-50 to-white",
      accentClass: totalProfit >= 0 ? "bg-emerald-500" : "bg-rose-500",
      chip: "Profit",
    },
    {
      label: "Profit Margin",
      value: `${avgProfitMargin.toFixed(1)}%`,
      meta: "Average across orders",
      icon: Percent,
      cardClass: "border-violet-200 from-violet-50 to-white",
      accentClass: "bg-violet-500",
      chip: "Margin",
    },
    {
      label: "Total Orders",
      value: String(orderCount),
      meta:
        ordersWithoutCost > 0
          ? `${ordersWithoutCost} missing cost data`
          : "In selected period",
      icon: Package,
      cardClass: "border-sky-200 from-sky-50 to-white",
      accentClass: "bg-sky-500",
      chip: "Orders",
      warn: ordersWithoutCost > 0,
    },
  ];

  return (
    <div className="wallet-topups-stat-grid">
      {cards.map((stat) => {
        const Icon = stat.icon;
        return (
          <div
            key={stat.label}
            className={cn("wallet-topups-stat-card bg-gradient-to-br", stat.cardClass)}
          >
            <div className={cn("stat-accent", stat.accentClass)} />
            <div className="flex items-center justify-between gap-3">
              <div className={cn("stat-icon", stat.accentClass)}>
                <Icon className="h-5 w-5" />
              </div>
              <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/80 text-[#697a8d]">
                {stat.chip}
              </span>
            </div>
            <span>{stat.label}</span>
            <strong>{stat.value}</strong>
            <p
              className={cn(
                "mt-1 text-xs font-medium",
                stat.warn ? "text-amber-600 flex items-center gap-1" : "text-[#697a8d]"
              )}
            >
              {stat.warn && <AlertTriangle className="h-3 w-3 shrink-0" />}
              {stat.meta}
            </p>
          </div>
        );
      })}
    </div>
  );
}
