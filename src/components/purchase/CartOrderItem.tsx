import { Button } from "@/components/ui/button";
import { Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { BulkOrder, DataPlanWithNetwork, getNetworkIcon, networkIcons } from "./types";

interface Network {
  id: string;
  name: string;
  is_active?: boolean;
}

interface CartOrderItemProps {
  order: BulkOrder;
  allDataPlans?: DataPlanWithNetwork[];
  networks?: Network[];
  onRemove: (id: string) => void;
  compact?: boolean;
}

export function CartOrderItem({
  order,
  allDataPlans,
  networks,
  onRemove,
  compact = false,
}: CartOrderItemProps) {
  const planInfo = allDataPlans?.find((p) => p.id === order.planId);
  const planNetwork =
    planInfo?.networks ??
    networks?.find((n) => n.id === planInfo?.network_id) ??
    networks?.find((n) => n.id === order.networkId);
  const iconForOrder =
    getNetworkIcon(planNetwork, planInfo?.network_id || order.networkId) || networkIcons.mtn;

  return (
    <div
      className={cn(
        "flex items-center justify-between gap-2 rounded-lg border bg-white dark:bg-card",
        compact ? "px-3 py-2" : "gap-3 p-3 sm:p-4 rounded-xl",
        order.status === "valid"
          ? "border-[#e6e9ef] dark:border-border"
          : "border-red-200 bg-red-50/40 dark:border-destructive/30 dark:bg-destructive/5",
      )}
    >
      <div className="flex min-w-0 flex-1 items-center gap-2.5">
        <div
          className={cn(
            "flex shrink-0 items-center justify-center rounded-full border border-border/50 bg-white shadow-sm dark:bg-muted",
            compact ? "h-9 w-9" : "h-11 w-11",
          )}
        >
          <img
            src={iconForOrder}
            alt={planNetwork?.name || "Network"}
            className={cn("object-contain", compact ? "h-6 w-6" : "h-8 w-8")}
          />
        </div>
        <div className="min-w-0">
          <p
            className={cn(
              "truncate font-semibold text-slate-800 dark:text-foreground",
              compact ? "text-sm" : "text-base",
            )}
          >
            {order.phoneNumber}
          </p>
          <p className="text-xs text-slate-500 dark:text-muted-foreground">
            {order.sizeGb} GB
            {order.status === "invalid" && order.error ? ` • ${order.error}` : ""}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 items-center gap-1.5">
        <span
          className={cn(
            "font-bold tabular-nums",
            compact ? "text-xs text-[#f97316]" : "text-base text-primary bg-primary/10 px-3 py-1 rounded-lg",
          )}
        >
          GHS {order.price.toFixed(2)}
        </span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className={cn(
            "text-destructive hover:text-destructive hover:bg-destructive/10",
            compact ? "h-7 w-7" : "h-8 w-8",
          )}
          onClick={() => onRemove(order.id)}
          aria-label="Remove order"
        >
          <Trash2 className={compact ? "h-3.5 w-3.5" : "h-4 w-4"} />
        </Button>
      </div>
    </div>
  );
}
