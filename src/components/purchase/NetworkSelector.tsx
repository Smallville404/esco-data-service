import { cn } from "@/lib/utils";
import { NETWORK_TABS } from "./types";
import { Badge } from "@/components/ui/badge";
import { Sun } from "lucide-react";
import { useSundayPricingStatus } from "@/hooks/useEffectiveMtnPrice";

interface NetworkSelectorProps {
  selectedNetworkTab: string;
  onNetworkTabChange: (tabId: string) => void;
}

export function NetworkSelector({
  selectedNetworkTab,
  onNetworkTabChange,
}: NetworkSelectorProps) {
  const { data: isSundayPricingActive } = useSundayPricingStatus();

  return (
    <div className="w-full mb-4 sm:mb-6">
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-2 sm:gap-3 w-full">
        {NETWORK_TABS.map((network) => {
          const isMtn = network.id === "mtn";
          const showSundayBadge = isMtn && isSundayPricingActive;

          return (
            <button
              key={network.id}
              onClick={() => onNetworkTabChange(network.id)}
              className={cn(
                "relative flex items-center justify-between gap-2 px-3 sm:px-4 py-3 sm:py-4 rounded-xl transition-all border",
                selectedNetworkTab === network.id
                  ? "bg-card border-primary shadow-md"
                  : "bg-muted/30 border-border hover:bg-muted"
              )}
            >
              {showSundayBadge && (
                <Badge className="absolute -top-2 -right-2 bg-mtn text-primary-foreground text-[10px] px-1.5 py-0.5 gap-0.5">
                  <Sun className="h-2.5 w-2.5" />
                  Sunday
                </Badge>
              )}
              <div className="flex items-center gap-2">
                <img
                  src={network.icon}
                  alt={network.name}
                  className="h-6 w-6 sm:h-8 sm:w-8"
                />
                <span className="text-sm sm:text-base font-medium text-foreground">
                  {network.name}
                </span>
              </div>
              <span
                className={cn(
                  "relative flex h-3 w-3 shrink-0 rounded-full border border-transparent",
                  selectedNetworkTab === network.id ? "" : "opacity-50"
                )}
              >
                {selectedNetworkTab === network.id && (
                  <>
                    <span className="absolute inset-0 rounded-full bg-primary/50 animate-ping" />
                    <span className="absolute inset-1 rounded-full bg-primary/70 animate-pulse" />
                    <span className="relative block h-2 w-2 rounded-full bg-primary" />
                  </>
                )}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
