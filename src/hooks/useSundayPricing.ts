import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { ADMIN_PRICING_TIERS } from "@/lib/constants";

interface SundayPricingSettings {
  id: string;
  is_active: boolean;
  force_override: boolean;
  force_override_value: boolean | null;
  force_override_by: string | null;
  force_override_at: string | null;
  switch_hour: number;
}

interface SundayMtnPricing {
  id: string;
  plan_id: string;
  pricing_tier: string;
  sunday_price: number;
}

interface MtnPlan {
  id: string;
  size_gb: number;
  base_price: number;
  network_id: string;
}

export function useSundayPricing() {
  const queryClient = useQueryClient();

  // Fetch Sunday pricing settings
  const { data: settings, isLoading: settingsLoading } = useQuery({
    queryKey: ["sunday-pricing-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sunday_pricing_settings")
        .select("*")
        .limit(1)
        .single();
      if (error) throw error;
      return data as SundayPricingSettings;
    },
  });

  // Check if Sunday pricing is currently active (considering day + override)
  const { data: isSundayPricingActive } = useQuery({
    queryKey: ["sunday-pricing-active"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("is_sunday_pricing_active");
      if (error) throw error;
      return data as boolean;
    },
    refetchInterval: useVisibilityPolling(120000), // 2 min, visibility-aware
  });

  // Fetch MTN network ID
  const { data: mtnNetwork } = useQuery({
    queryKey: ["mtn-network"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("networks")
        .select("id, name")
        .ilike("name", "%mtn%")
        .limit(1)
        .single();
      if (error) throw error;
      return data;
    },
  });

  // Fetch MTN plans
  const { data: mtnPlans, isLoading: plansLoading } = useQuery({
    queryKey: ["mtn-plans", mtnNetwork?.id],
    queryFn: async () => {
      if (!mtnNetwork?.id) return [];
      const { data, error } = await supabase
        .from("data_plans")
        .select("id, size_gb, base_price, network_id")
        .eq("network_id", mtnNetwork.id)
        .order("size_gb");
      if (error) throw error;
      return data as MtnPlan[];
    },
    enabled: !!mtnNetwork?.id,
  });

  // Fetch regular tier pricing for MTN
  const { data: regularTierPricing } = useQuery({
    queryKey: ["mtn-regular-tier-pricing", mtnNetwork?.id],
    queryFn: async () => {
      if (!mtnNetwork?.id || !mtnPlans?.length) return [];
      const planIds = mtnPlans.map((p) => p.id);
      const { data, error } = await supabase
        .from("data_plan_tier_pricing")
        .select("*")
        .in("plan_id", planIds);
      if (error) throw error;
      return data;
    },
    enabled: !!mtnNetwork?.id && !!mtnPlans?.length,
  });

  // Fetch Sunday pricing
  const { data: sundayPricing, isLoading: sundayPricingLoading } = useQuery({
    queryKey: ["sunday-mtn-pricing"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("sunday_mtn_pricing")
        .select("*");
      if (error) throw error;
      return data as SundayMtnPricing[];
    },
  });

  // Get Sunday price for a specific plan and tier
  const getSundayPrice = (planId: string, tier: string): number | null => {
    const pricing = sundayPricing?.find(
      (p) => p.plan_id === planId && p.pricing_tier === tier
    );
    return pricing?.sunday_price ?? null;
  };

  // Get regular price for a specific plan and tier
  const getRegularPrice = (planId: string, tier: string): number => {
    const tierPricing = regularTierPricing?.find(
      (p) => p.plan_id === planId && p.pricing_tier === tier
    );
    if (tierPricing) return tierPricing.price;
    const plan = mtnPlans?.find((p) => p.id === planId);
    return plan?.base_price ?? 0;
  };

  // Update Sunday price mutation
  const updateSundayPriceMutation = useMutation({
    mutationFn: async ({
      planId,
      tier,
      price,
    }: {
      planId: string;
      tier: string;
      price: number;
    }) => {
      const { error } = await supabase.from("sunday_mtn_pricing").upsert(
        {
          plan_id: planId,
          pricing_tier: tier,
          sunday_price: price,
        },
        { onConflict: "plan_id,pricing_tier" }
      );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sunday-mtn-pricing"] });
      toast({ title: "Sunday price updated" });
    },
    onError: (error) => {
      toast({
        title: "Error updating Sunday price",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Bulk update Sunday prices
  const bulkUpdateSundayPricesMutation = useMutation({
    mutationFn: async (
      prices: { plan_id: string; pricing_tier: string; sunday_price: number }[]
    ) => {
      const { error } = await supabase
        .from("sunday_mtn_pricing")
        .upsert(prices, { onConflict: "plan_id,pricing_tier" });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sunday-mtn-pricing"] });
      toast({ title: "Sunday prices updated" });
    },
    onError: (error) => {
      toast({
        title: "Error updating Sunday prices",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Toggle force override
  const toggleForceOverrideMutation = useMutation({
    mutationFn: async ({
      enabled,
      value,
      userId,
    }: {
      enabled: boolean;
      value: boolean | null;
      userId: string;
    }) => {
      const { error } = await supabase
        .from("sunday_pricing_settings")
        .update({
          force_override: enabled,
          force_override_value: value,
          force_override_by: enabled ? userId : null,
          force_override_at: enabled ? new Date().toISOString() : null,
        })
        .eq("id", settings?.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sunday-pricing-settings"] });
      queryClient.invalidateQueries({ queryKey: ["sunday-pricing-active"] });
      toast({ title: "Override setting updated" });
    },
    onError: (error) => {
      toast({
        title: "Error updating override",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Copy regular prices to Sunday prices
  const copyRegularToSundayMutation = useMutation({
    mutationFn: async () => {
      if (!mtnPlans?.length) throw new Error("No MTN plans found");

      const prices: { plan_id: string; pricing_tier: string; sunday_price: number }[] = [];

      for (const plan of mtnPlans) {
        for (const tier of ADMIN_PRICING_TIERS) {
          const regularPrice = getRegularPrice(plan.id, tier.value);
          prices.push({
            plan_id: plan.id,
            pricing_tier: tier.value,
            sunday_price: regularPrice,
          });
        }
      }

      const { error } = await supabase
        .from("sunday_mtn_pricing")
        .upsert(prices, { onConflict: "plan_id,pricing_tier" });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["sunday-mtn-pricing"] });
      toast({ title: "Copied regular prices to Sunday prices" });
    },
    onError: (error) => {
      toast({
        title: "Error copying prices",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  return {
    settings,
    settingsLoading,
    isSundayPricingActive,
    mtnNetwork,
    mtnPlans,
    plansLoading,
    regularTierPricing,
    sundayPricing,
    sundayPricingLoading,
    getSundayPrice,
    getRegularPrice,
    updateSundayPrice: updateSundayPriceMutation.mutate,
    bulkUpdateSundayPrices: bulkUpdateSundayPricesMutation.mutate,
    toggleForceOverride: toggleForceOverrideMutation.mutate,
    copyRegularToSunday: copyRegularToSundayMutation.mutate,
    isUpdating:
      updateSundayPriceMutation.isPending ||
      bulkUpdateSundayPricesMutation.isPending ||
      toggleForceOverrideMutation.isPending ||
      copyRegularToSundayMutation.isPending,
  };
}
