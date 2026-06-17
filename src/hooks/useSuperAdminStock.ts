import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

interface SuperAdminStockStatus {
  plan_id: string;
  pricing_tier: string;
  is_out_of_stock: boolean;
}

/**
 * Hook to fetch Super Admin stock status that overrides local admin/agent settings
 * When Super Admin marks a plan/tier as out of stock, it should affect all downstream users
 */
export function useSuperAdminStock(pricingTier?: string) {
  return useQuery({
    queryKey: ["super-admin-stock", pricingTier],
    queryFn: async () => {
      // Fetch all tier pricing with stock status
      const query = supabase
        .from("data_plan_tier_pricing")
        .select("plan_id, pricing_tier, is_out_of_stock");
      
      if (pricingTier) {
        query.eq("pricing_tier", pricingTier);
      }
      
      const { data, error } = await query;
      if (error) throw error;
      return data as SuperAdminStockStatus[];
    },
    staleTime: 30000, // Cache for 30 seconds
  });
}

/**
 * Check if a specific plan is out of stock at the Super Admin level
 */
export function isPlanOutOfStockBySuperAdmin(
  superAdminStock: SuperAdminStockStatus[] | undefined,
  planId: string,
  pricingTier?: string
): boolean {
  if (!superAdminStock) return false;
  
  if (pricingTier) {
    return superAdminStock.some(
      (s) => s.plan_id === planId && s.pricing_tier === pricingTier && s.is_out_of_stock
    );
  }
  
  // If no tier specified, check if ANY tier is out of stock
  return superAdminStock.some((s) => s.plan_id === planId && s.is_out_of_stock);
}

/**
 * Check if an entire network is out of stock at the Super Admin level
 * (all plans for the network are out of stock)
 */
export function isNetworkOutOfStockBySuperAdmin(
  superAdminStock: SuperAdminStockStatus[] | undefined,
  planIds: string[],
  pricingTier?: string
): boolean {
  if (!superAdminStock || planIds.length === 0) return false;
  
  // Check if ALL plans for this network are out of stock
  return planIds.every((planId) =>
    isPlanOutOfStockBySuperAdmin(superAdminStock, planId, pricingTier)
  );
}

/**
 * Hook to fetch AFA tier stock status from Super Admin
 */
export function useSuperAdminAfaStock(pricingTier?: string) {
  return useQuery({
    queryKey: ["super-admin-afa-stock", pricingTier],
    queryFn: async () => {
      const query = supabase
        .from("afa_tier_pricing")
        .select("pricing_tier, is_active");
      
      if (pricingTier) {
        query.eq("pricing_tier", pricingTier);
      }
      
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
    staleTime: 30000,
  });
}

/**
 * Check if AFA is out of stock at the Super Admin level
 */
export function isAfaOutOfStockBySuperAdmin(
  superAdminAfaStock: { pricing_tier: string; is_active: boolean | null }[] | undefined,
  pricingTier?: string
): boolean {
  if (!superAdminAfaStock) return false;
  
  if (pricingTier) {
    const tierData = superAdminAfaStock.find((s) => s.pricing_tier === pricingTier);
    return tierData?.is_active === false;
  }
  
  // If no tier specified, check if ANY tier is inactive
  return superAdminAfaStock.some((s) => s.is_active === false);
}
