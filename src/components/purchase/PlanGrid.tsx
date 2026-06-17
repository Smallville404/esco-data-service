import { cn } from "@/lib/utils";
import { DataPlanWithNetwork, getNetworkIcon } from "./types";

interface Network {
  id: string;
  name: string;
  is_active: boolean;
}

interface PlanGridProps {
  dataPlans: DataPlanWithNetwork[] | undefined;
  networks: Network[] | undefined;
  selectedPlan: string;
  selectedNetwork: string;
  selectedNetworkTab: string;
  getPrice: (planId: string) => number;
  onPlanSelect: (planId: string) => void;
}

export function PlanGrid({
  dataPlans,
  networks,
  selectedPlan,
  selectedNetwork,
  selectedNetworkTab,
  getPrice,
  onPlanSelect,
}: PlanGridProps) {
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3">
        {dataPlans?.map((plan) => {
          const price = getPrice(plan.id);
          const net = networks?.find((n) => n.id === plan.network_id);
          const icon = net
            ? getNetworkIcon(net, selectedNetworkTab)
            : getNetworkIcon({ name: selectedNetworkTab }, selectedNetworkTab);
          const isSelected = selectedPlan === plan.id;
          return (
            <button
              key={plan.id}
              onClick={() => onPlanSelect(plan.id)}
              className={cn(
                "flex items-center gap-2.5 w-full rounded-lg border p-2.5 text-left transition-all bg-white",
                isSelected
                  ? "border-[#f97316] bg-[#fff7ed] shadow-[0_0.35rem_0.9rem_rgba(105,108,255,0.12)]"
                  : "border-slate-200 hover:border-[#f97316]/40 hover:bg-slate-50"
              )}
            >
              <div className="h-7 w-7 rounded bg-slate-50 flex items-center justify-center border border-slate-200/70 shrink-0">
                {icon && (
                  <img src={icon} alt={net?.name || "Network"} className="h-5 w-5" />
                )}
              </div>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-slate-800 leading-tight">{plan.size_gb} GB</p>
                <p className="text-xs text-slate-500">
                  GHS {Number(price).toLocaleString()}
                </p>
              </div>
              {isSelected && (
                <div className="h-2.5 w-2.5 rounded-full bg-[#f97316] animate-pulse" />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
