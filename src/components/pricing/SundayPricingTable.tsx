import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { useSundayPricing } from "@/hooks/useSundayPricing";
import { ADMIN_PRICING_TIERS } from "@/lib/constants";
import { Save, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";

export function SundayPricingTable() {
  const {
    mtnPlans,
    getSundayPrice,
    getRegularPrice,
    bulkUpdateSundayPrices,
    isUpdating,
  } = useSundayPricing();

  // Track edited prices: { planId_tier: price }
  const [editedPrices, setEditedPrices] = useState<Record<string, number>>({});
  const [hasChanges, setHasChanges] = useState(false);

  const handlePriceChange = (planId: string, tier: string, value: string) => {
    const key = `${planId}_${tier}`;
    const numValue = parseFloat(value) || 0;
    setEditedPrices((prev) => ({ ...prev, [key]: numValue }));
    setHasChanges(true);
  };

  const getDisplayPrice = (planId: string, tier: string): string => {
    const key = `${planId}_${tier}`;
    if (editedPrices[key] !== undefined) {
      return String(editedPrices[key]);
    }
    const sundayPrice = getSundayPrice(planId, tier);
    if (sundayPrice !== null) {
      return String(sundayPrice);
    }
    return String(getRegularPrice(planId, tier));
  };

  const isDifferentFromRegular = (planId: string, tier: string): boolean => {
    const key = `${planId}_${tier}`;
    const currentPrice = editedPrices[key] ?? getSundayPrice(planId, tier);
    const regularPrice = getRegularPrice(planId, tier);
    return currentPrice !== null && currentPrice !== regularPrice;
  };

  const handleSaveAll = () => {
    if (!mtnPlans?.length) return;

    const prices: { plan_id: string; pricing_tier: string; sunday_price: number }[] = [];

    for (const plan of mtnPlans) {
      for (const tier of ADMIN_PRICING_TIERS) {
        const key = `${plan.id}_${tier.value}`;
        const editedPrice = editedPrices[key];
        const existingSundayPrice = getSundayPrice(plan.id, tier.value);
        const regularPrice = getRegularPrice(plan.id, tier.value);

        // Use edited price, or existing Sunday price, or regular price
        const price = editedPrice ?? existingSundayPrice ?? regularPrice;

        prices.push({
          plan_id: plan.id,
          pricing_tier: tier.value,
          sunday_price: price,
        });
      }
    }

    bulkUpdateSundayPrices(prices);
    setEditedPrices({});
    setHasChanges(false);
  };

  if (!mtnPlans?.length) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        No MTN plans found
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header with save button */}
      <div className="flex items-center justify-between">
        <div className="text-sm text-muted-foreground">
          Set Sunday prices for each plan and tier. Prices different from regular are highlighted.
        </div>
        <Button
          size="sm"
          onClick={handleSaveAll}
          disabled={isUpdating || !hasChanges}
          className="gap-1"
        >
          {isUpdating ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Save className="h-4 w-4" />
          )}
          Save All
        </Button>
      </div>

      {/* Scrollable table */}
      <ScrollArea className="w-full">
        <div className="min-w-[800px]">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="text-left py-2 px-3 font-medium sticky left-0 bg-background z-10">
                  Plan
                </th>
                {ADMIN_PRICING_TIERS.map((tier) => (
                  <th key={tier.value} className="text-center py-2 px-2 font-medium">
                    <Badge variant="outline" className={cn("text-xs", tier.color)}>
                      {tier.label}
                    </Badge>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {mtnPlans.map((plan) => (
                <tr key={plan.id} className="border-b border-border/50 hover:bg-muted/30">
                  <td className="py-2 px-3 font-medium sticky left-0 bg-background z-10">
                    <div className="flex items-center gap-2">
                      <span className="text-mtn font-bold">{plan.size_gb}GB</span>
                      <span className="text-xs text-muted-foreground">
                        (Base: GH₵{plan.base_price})
                      </span>
                    </div>
                  </td>
                  {ADMIN_PRICING_TIERS.map((tier) => {
                    const isDifferent = isDifferentFromRegular(plan.id, tier.value);
                    return (
                      <td key={tier.value} className="py-2 px-2">
                        <Input
                          type="number"
                          step="0.01"
                          value={getDisplayPrice(plan.id, tier.value)}
                          onChange={(e) =>
                            handlePriceChange(plan.id, tier.value, e.target.value)
                          }
                          className={cn(
                            "h-8 text-center text-sm w-20",
                            isDifferent && "border-mtn bg-mtn/5"
                          )}
                        />
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ScrollBar orientation="horizontal" />
      </ScrollArea>

      {/* Legend */}
      <div className="flex items-center gap-4 text-xs text-muted-foreground">
        <div className="flex items-center gap-1">
          <div className="w-3 h-3 rounded border-mtn border bg-mtn/5" />
          <span>Different from regular price</span>
        </div>
      </div>
    </div>
  );
}
