import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { AGENT_PRICING_TIERS } from "@/lib/constants";
import { toast } from "@/hooks/use-toast";

export interface AgentTier {
  value: string;
  label: string;
  description: string;
  color: string;
  isCustom?: boolean;
  id?: string; // DB id for custom tiers
}

const DEFAULT_TIERS: AgentTier[] = AGENT_PRICING_TIERS.map(t => ({
  value: t.value,
  label: t.label,
  description: t.description,
  color: t.color,
  isCustom: false,
}));

export function useCustomAgentTiers() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();

  const { data: customTiers, isLoading } = useQuery({
    queryKey: ["custom-agent-tiers", user?.id],
    queryFn: async () => {
      // For admins: fetch global tiers + own tiers
      // For super_admin: fetch all
      // For agents: fetch global + parent admin's tiers (handled by RLS)
      const { data, error } = await supabase
        .from("custom_agent_pricing_tiers")
        .select("*")
        .eq("is_active", true)
        .order("created_at");
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  // Combine default + custom tiers
  const allTiers: AgentTier[] = [
    ...DEFAULT_TIERS,
    ...(customTiers?.map(t => ({
      value: t.value,
      label: t.label,
      description: t.description || "",
      color: t.color,
      isCustom: true,
      id: t.id,
    })) || []),
  ];

  const addTierMutation = useMutation({
    mutationFn: async ({ value, label, description, color }: { value: string; label: string; description?: string; color?: string }) => {
      const { error } = await supabase
        .from("custom_agent_pricing_tiers")
        .insert({
          value: value.toLowerCase().replace(/\s+/g, "_"),
          label,
          description: description || null,
          color: color || "bg-gray-500/10 text-gray-600",
          created_by: role === "super_admin" ? null : user?.id,
        });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["custom-agent-tiers"] });
      toast({ title: "Tier added successfully" });
    },
    onError: (error: any) => {
      const msg = error.message?.includes("duplicate") ? "A tier with this name already exists" : error.message;
      toast({ title: "Error adding tier", description: msg, variant: "destructive" });
    },
  });

  const deleteTierMutation = useMutation({
    mutationFn: async (tierId: string) => {
      const tier = customTiers?.find((t) => t.id === tierId);
      if (!tier) throw new Error("Tier not found");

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

      const { error } = await supabase
        .from("custom_agent_pricing_tiers")
        .delete()
        .eq("id", tierId);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["custom-agent-tiers"] });
      toast({ title: "Tier removed" });
    },
    onError: (error) => {
      toast({ title: "Error removing tier", description: error.message, variant: "destructive" });
    },
  });

  // Helper: find tier info by value (works for both default and custom)
  const getTierInfo = (tierValue: string | null) => {
    const defaultTier = allTiers.find(t => t.value === "customer") || allTiers[allTiers.length - 1];
    return allTiers.find(t => t.value === tierValue) || defaultTier;
  };

  return {
    allTiers,
    customTiers: customTiers || [],
    isLoading,
    addTier: addTierMutation.mutate,
    isAdding: addTierMutation.isPending,
    deleteTier: deleteTierMutation.mutate,
    isDeleting: deleteTierMutation.isPending,
    getTierInfo,
  };
}
