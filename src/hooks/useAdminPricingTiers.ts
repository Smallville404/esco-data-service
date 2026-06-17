import { useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { ADMIN_PRICING_TIERS } from "@/lib/constants";
import { toast } from "@/hooks/use-toast";

export interface AdminPricingTierRow {
  id: string;
  value: string;
  label: string;
  description: string | null;
  color: string;
  is_system: boolean;
  sort_order: number;
  userCount: number;
}

function slugifyTierValue(label: string) {
  return label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

const FALLBACK_TIERS: AdminPricingTierRow[] = ADMIN_PRICING_TIERS.map((tier, index) => ({
  id: tier.value,
  value: tier.value,
  label: tier.label,
  description: tier.description,
  color: tier.color,
  is_system: true,
  sort_order: index + 1,
  userCount: 0,
}));

export function useAdminPricingTiers(enabled = true) {
  const queryClient = useQueryClient();

  const { data: tiers = FALLBACK_TIERS, isLoading } = useQuery({
    queryKey: ["admin-pricing-tiers"],
    enabled,
    queryFn: async () => {
      const [{ data: tierRows, error: tierError }, { data: profileRows, error: profileError }] =
        await Promise.all([
          supabase
            .from("admin_pricing_tiers")
            .select("id, value, label, description, color, is_system, sort_order")
            .order("sort_order", { ascending: true }),
          supabase.from("profiles").select("pricing_tier"),
        ]);

      if (tierError) {
        if (tierError.code === "42P01" || tierError.message.includes("does not exist")) {
          return FALLBACK_TIERS;
        }
        throw tierError;
      }
      if (profileError) throw profileError;

      const userCounts = (profileRows ?? []).reduce<Record<string, number>>((acc, row) => {
        const tier = row.pricing_tier || "customer";
        acc[tier] = (acc[tier] ?? 0) + 1;
        return acc;
      }, {});

      return (tierRows ?? []).map((row) => ({
        id: row.id,
        value: row.value,
        label: row.label,
        description: row.description,
        color: row.color,
        is_system: row.is_system,
        sort_order: row.sort_order,
        userCount: userCounts[row.value] ?? 0,
      }));
    },
  });

  const tierValues = useMemo(() => tiers.map((t) => t.value), [tiers]);

  const getTierLabel = (value: string) =>
    tiers.find((t) => t.value === value)?.label ?? value;

  const addTierMutation = useMutation({
    mutationFn: async ({
      label,
      description,
      color,
    }: {
      label: string;
      description?: string;
      color?: string;
    }) => {
      const value = slugifyTierValue(label);
      if (!value) {
        throw new Error("Enter a valid tier name");
      }

      const { data: existingTier, error: existingError } = await supabase
        .from("admin_pricing_tiers")
        .select("id")
        .eq("value", value)
        .maybeSingle();

      if (existingError) throw existingError;
      if (existingTier) {
        throw new Error("A tier with this name already exists");
      }

      const { error: insertError } = await supabase.from("admin_pricing_tiers").insert({
        value,
        label: label.trim(),
        description: description?.trim() || null,
        color: color || "bg-gray-500/10 text-gray-600",
        is_system: false,
        sort_order: tiers.length + 1,
      });

      if (insertError) throw insertError;

      const { error: afaError } = await supabase.from("afa_tier_pricing").upsert(
        { pricing_tier: value, price: 0, is_active: true },
        { onConflict: "pricing_tier" }
      );
      if (afaError) throw afaError;

      const { data: plans, error: plansError } = await supabase
        .from("data_plans")
        .select("id, base_price");

      if (plansError) throw plansError;

      if (plans && plans.length > 0) {
        const inserts = plans.map((plan) => ({
          plan_id: plan.id,
          pricing_tier: value,
          price: plan.base_price ?? 0,
          is_out_of_stock: false,
        }));

        const { error: tierPricingError } = await supabase
          .from("data_plan_tier_pricing")
          .upsert(inserts, { onConflict: "plan_id,pricing_tier" });

        if (tierPricingError) throw tierPricingError;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-pricing-tiers"] });
      queryClient.invalidateQueries({ queryKey: ["afa-tier-pricing"] });
      queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-console-stats"] });
      toast({ title: "Pricing tier added" });
    },
    onError: (error: Error) => {
      toast({
        title: "Could not add tier",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deleteTierMutation = useMutation({
    mutationFn: async (tier: AdminPricingTierRow) => {
      if (tier.is_system) {
        throw new Error("Built-in tiers cannot be removed");
      }

      const { count, error: countError } = await supabase
        .from("profiles")
        .select("id", { count: "exact", head: true })
        .eq("pricing_tier", tier.value);

      if (countError) throw countError;
      if ((count ?? 0) > 0) {
        throw new Error(
          `${count} user${count === 1 ? "" : "s"} still assigned to "${tier.label}". Reassign them first.`
        );
      }

      const { error: packagePricingError } = await supabase
        .from("data_plan_tier_pricing")
        .delete()
        .eq("pricing_tier", tier.value);
      if (packagePricingError) throw packagePricingError;

      const { error: afaPricingError } = await supabase
        .from("afa_tier_pricing")
        .delete()
        .eq("pricing_tier", tier.value);
      if (afaPricingError) throw afaPricingError;

      const { error: tierDeleteError } = await supabase
        .from("admin_pricing_tiers")
        .delete()
        .eq("id", tier.id);

      if (tierDeleteError) throw tierDeleteError;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-pricing-tiers"] });
      queryClient.invalidateQueries({ queryKey: ["afa-tier-pricing"] });
      queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-console-stats"] });
      toast({ title: "Pricing tier removed" });
    },
    onError: (error: Error) => {
      toast({
        title: "Could not remove tier",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  return {
    tiers,
    tierValues,
    isLoading,
    getTierLabel,
    addTier: addTierMutation.mutate,
    isAddingTier: addTierMutation.isPending,
    deleteTier: deleteTierMutation.mutate,
    isDeletingTier: deleteTierMutation.isPending,
  };
}
