import { TrendingUp, TrendingDown, Users, Store, Percent } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface AdminProfitSummaryCardsProps {
  totalRevenue: number;
  totalCost: number;
  totalProfit: number;
  avgProfitMargin: number;
  agentSalesProfit: number;
  storefrontProfit: number;
  agentOrderCount: number;
  storefrontOrderCount: number;
  orderCount: number;
  isLoading: boolean;
  dateLabel: string;
}

const formatGhs = (amount: number) =>
  `GHS ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function AdminProfitSummaryCards({
  totalProfit,
  avgProfitMargin,
  agentSalesProfit,
  storefrontProfit,
  agentOrderCount,
  storefrontOrderCount,
  orderCount,
  isLoading,
  dateLabel,
}: AdminProfitSummaryCardsProps) {
  if (isLoading) {
    return (
      <div className="wallet-topups-stat-grid">
        {Array.from({ length: 4 }).map((_, i) => (
          <Skeleton key={i} className="h-32 rounded-2xl" />
        ))}
      </div>
    );
  }

  const cards = [
    {
      label: "Total Profit",
      value: formatGhs(totalProfit),
      meta: dateLabel,
      icon: totalProfit >= 0 ? TrendingUp : TrendingDown,
      cardClass:
        totalProfit >= 0
          ? "border-emerald-200 from-emerald-50 to-white"
          : "border-rose-200 from-rose-50 to-white",
      accentClass: totalProfit >= 0 ? "bg-emerald-500" : "bg-rose-500",
      chip: "Net",
    },
    {
      label: "Agent Sales Profit",
      value: formatGhs(agentSalesProfit),
      meta: `${agentOrderCount} agent orders`,
      icon: Users,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "Agents",
    },
    {
      label: "Storefront Profit",
      value: formatGhs(storefrontProfit),
      meta: `${storefrontOrderCount} storefront orders`,
      icon: Store,
      cardClass: "border-violet-200 from-violet-50 to-white",
      accentClass: "bg-violet-500",
      chip: "Store",
    },
    {
      label: "Profit Margin",
      value: `${avgProfitMargin.toFixed(1)}%`,
      meta: `${orderCount} total orders`,
      icon: Percent,
      cardClass: "border-amber-200 from-amber-50 to-white",
      accentClass: "bg-amber-500",
      chip: "Margin",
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
            <p className="mt-1 text-xs font-medium text-[#697a8d]">{stat.meta}</p>
          </div>
        );
      })}
    </div>
  );
}
