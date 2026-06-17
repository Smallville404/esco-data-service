import { useQuery } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { supabase } from "@/integrations/supabase/client";

interface EffectivePriceParams {
  planId: string;
  pricingTier: string;
  networkName?: string;
}

// Hook to get effective price considering Sunday pricing
export function useEffectiveMtnPrice(planId: string | undefined, pricingTier: string | undefined, networkName: string | undefined) {
  return useQuery({
    queryKey: ["effective-mtn-price", planId, pricingTier],
    queryFn: async () => {
      if (!planId || !pricingTier) return null;
      
      const { data, error } = await supabase.rpc("get_effective_mtn_price", {
        p_plan_id: planId,
        p_pricing_tier: pricingTier,
      });
      
      if (error) {
        console.error("Error fetching effective MTN price:", error);
        return null;
      }
      
      return data as number | null;
    },
    enabled: !!planId && !!pricingTier && networkName?.toLowerCase().includes("mtn"),
    staleTime: 30000, // Cache for 30 seconds
  });
}

// Hook to check if Sunday pricing is currently active
export function useSundayPricingStatus() {
  return useQuery({
    queryKey: ["sunday-pricing-active"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("is_sunday_pricing_active");
      if (error) {
        console.error("Error checking Sunday pricing status:", error);
        return false;
      }
      return data as boolean;
    },
    refetchInterval: useVisibilityPolling(120000), // 2 min, visibility-aware
    staleTime: 30000,
  });
}

// Batch fetch effective prices for multiple MTN plans
export function useEffectiveMtnPrices(planIds: string[], pricingTier: string | undefined, isMtnNetwork: boolean) {
  const { data: isSundayActive } = useSundayPricingStatus();
  
  return useQuery({
    queryKey: ["effective-mtn-prices-batch", planIds.sort().join(","), pricingTier, isSundayActive],
    queryFn: async () => {
      if (!pricingTier || planIds.length === 0) return {};
      
      const priceMap: Record<string, number> = {};
      
      // Fetch prices in parallel
      const results = await Promise.all(
        planIds.map(async (planId) => {
          const { data, error } = await supabase.rpc("get_effective_mtn_price", {
            p_plan_id: planId,
            p_pricing_tier: pricingTier,
          });
          
          if (error) {
            console.error(`Error fetching effective price for plan ${planId}:`, error);
            return { planId, price: null };
          }
          
          return { planId, price: data as number | null };
        })
      );
      
      results.forEach(({ planId, price }) => {
        if (price !== null) {
          priceMap[planId] = price;
        }
      });
      
      return priceMap;
    },
    enabled: isMtnNetwork && !!pricingTier && planIds.length > 0,
    staleTime: 30000,
  });
}
