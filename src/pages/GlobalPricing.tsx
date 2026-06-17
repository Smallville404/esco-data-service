import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { toast } from "@/hooks/use-toast";
import { Save, Loader2, Plus, Trash2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { ADMIN_PRICING_TIERS } from "@/lib/constants";
import { SundayPricingCard } from "@/components/pricing/SundayPricingCard";
import mtnIcon from "@/assets/networks/mtn.svg";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";

interface DataPlan {
  id: string;
  network_id: string;
  size_gb: number;
  base_price: number;
  is_active: boolean;
  networks: {
    id: string;
    name: string;
  };
}

interface TierPricing {
  id: string;
  plan_id: string;
  pricing_tier: string;
  price: number;
}

export default function GlobalPricing() {
  const queryClient = useQueryClient();
  const [editedPrices, setEditedPrices] = useState<Record<string, number>>({});
  const [hasChanges, setHasChanges] = useState(false);
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [newPlanSize, setNewPlanSize] = useState("");
  const [newPlanBasePrice, setNewPlanBasePrice] = useState("");

  // Fetch MTN network
  const { data: mtnNetwork } = useQuery({
    queryKey: ["mtn-network"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("networks")
        .select("id, name")
        .ilike("name", "%mtn%")
        .single();
      if (error) throw error;
      return data;
    },
  });

  // Fetch MTN plans only
  const { data: mtnPlans, isLoading } = useQuery({
    queryKey: ["mtn-data-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plans")
        .select("*, networks(id, name)")
        .eq("is_active", true)
        .order("size_gb");
      if (error) throw error;
      // Filter for MTN only
      return (data as DataPlan[]).filter((plan) =>
        plan.networks.name.toLowerCase().includes("mtn")
      );
    },
  });

  // Fetch tier pricing for all plans
  const { data: tierPricing } = useQuery({
    queryKey: ["data-plan-tier-pricing"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plan_tier_pricing")
        .select("*");
      if (error) throw error;
      return data as TierPricing[];
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (
      prices: { plan_id: string; pricing_tier: string; price: number }[]
    ) => {
      for (const p of prices) {
        const { error } = await supabase
          .from("data_plan_tier_pricing")
          .upsert(
            { plan_id: p.plan_id, pricing_tier: p.pricing_tier, price: p.price },
            { onConflict: "plan_id,pricing_tier" }
          );
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast({ title: "Prices saved successfully" });
      queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
      setEditedPrices({});
      setHasChanges(false);
    },
    onError: (error) => {
      toast({
        title: "Error saving prices",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const createPlanMutation = useMutation({
    mutationFn: async (plan: { network_id: string; size_gb: number; base_price: number }) => {
      const { data: newPlan, error } = await supabase
        .from("data_plans")
        .insert(plan)
        .select()
        .single();
      if (error) throw error;

      // Create tier pricing for all tiers with base price as Master price
      for (const tier of ADMIN_PRICING_TIERS) {
        await supabase.from("data_plan_tier_pricing").insert({
          plan_id: newPlan.id,
          pricing_tier: tier.value,
          price: plan.base_price,
        });
      }
      return newPlan;
    },
    onSuccess: () => {
      toast({ title: "MTN plan created successfully" });
      queryClient.invalidateQueries({ queryKey: ["mtn-data-plans"] });
      queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
      setIsAddDialogOpen(false);
      setNewPlanSize("");
      setNewPlanBasePrice("");
    },
    onError: (error) => {
      toast({
        title: "Error creating plan",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const deletePlanMutation = useMutation({
    mutationFn: async (planId: string) => {
      const { error } = await supabase.from("data_plans").delete().eq("id", planId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Plan deleted" });
      queryClient.invalidateQueries({ queryKey: ["mtn-data-plans"] });
    },
    onError: (error) => {
      toast({
        title: "Error deleting plan",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const getTierPrice = (planId: string, tier: string): number => {
    const key = `${planId}_${tier}`;
    if (editedPrices[key] !== undefined) return editedPrices[key];
    const existing = tierPricing?.find(
      (p) => p.plan_id === planId && p.pricing_tier === tier
    );
    if (existing) return Number(existing.price);
    // Fallback to base price
    const plan = mtnPlans?.find((p) => p.id === planId);
    return plan?.base_price ?? 0;
  };

  const handlePriceChange = (planId: string, tier: string, value: string) => {
    const key = `${planId}_${tier}`;
    const numValue = parseFloat(value) || 0;
    setEditedPrices((prev) => ({ ...prev, [key]: numValue }));
    setHasChanges(true);
  };

  const handleSaveAll = () => {
    if (!mtnPlans?.length) return;

    const prices: { plan_id: string; pricing_tier: string; price: number }[] = [];

    for (const plan of mtnPlans) {
      for (const tier of ADMIN_PRICING_TIERS) {
        const price = getTierPrice(plan.id, tier.value);
        prices.push({
          plan_id: plan.id,
          pricing_tier: tier.value,
          price,
        });
      }
    }

    saveMutation.mutate(prices);
  };

  const handleAddPlan = () => {
    if (!mtnNetwork || !newPlanSize || !newPlanBasePrice) return;
    createPlanMutation.mutate({
      network_id: mtnNetwork.id,
      size_gb: parseFloat(newPlanSize),
      base_price: parseFloat(newPlanBasePrice),
    });
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="flex items-center gap-3">
            <div className="h-10 w-10 rounded-xl bg-mtn flex items-center justify-center">
              <img src={mtnIcon} alt="MTN" className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
                MTN Global Pricing
              </h1>
              <p className="text-sm sm:text-base text-muted-foreground">
                Set tier-based prices for MTN data plans
              </p>
            </div>
          </div>
        </div>
        <div className="flex gap-2">
          <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
            <DialogTrigger asChild>
              <Button variant="outline">
                <Plus className="h-4 w-4" />
                Add Plan
              </Button>
            </DialogTrigger>
            <DialogContent className="glass">
              <DialogHeader>
                <DialogTitle>Add New MTN Plan</DialogTitle>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Data Size (GB)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="e.g., 5"
                    value={newPlanSize}
                    onChange={(e) => setNewPlanSize(e.target.value)}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Master Price (GH₵)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="e.g., 20.00"
                    value={newPlanBasePrice}
                    onChange={(e) => setNewPlanBasePrice(e.target.value)}
                  />
                </div>
                <Button
                  onClick={handleAddPlan}
                  disabled={createPlanMutation.isPending}
                  className="w-full"
                  variant="glow"
                >
                  {createPlanMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    "Create Plan"
                  )}
                </Button>
              </div>
            </DialogContent>
          </Dialog>
          <Button
            variant="glow"
            onClick={handleSaveAll}
            disabled={saveMutation.isPending || !hasChanges}
          >
            {saveMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Save className="h-4 w-4" />
            )}
            Save All
          </Button>
        </div>
      </div>

      {/* Sunday Pricing Card */}
      <SundayPricingCard />

      {/* MTN Tier Pricing Table */}
      <Card className="glass">
        <CardHeader className="pb-3">
          <CardTitle className="flex items-center gap-2">
            <span className="text-mtn font-bold">MTN</span> Tier Pricing
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : !mtnPlans?.length ? (
            <div className="text-center py-8 text-muted-foreground">
              No MTN plans found. Add your first plan to get started.
            </div>
          ) : (
            <ScrollArea className="w-full">
              <div className="min-w-[900px]">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-border">
                      <th className="text-left py-3 px-3 font-semibold sticky left-0 bg-background z-10">
                        Plan
                      </th>
                      {ADMIN_PRICING_TIERS.map((tier) => (
                        <th key={tier.value} className="text-center py-3 px-2 font-medium">
                          <Badge variant="outline" className={cn("text-xs", tier.color)}>
                            {tier.label}
                          </Badge>
                        </th>
                      ))}
                      <th className="w-12"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {mtnPlans.map((plan) => (
                      <tr
                        key={plan.id}
                        className="border-b border-border/50 hover:bg-muted/30"
                      >
                        <td className="py-3 px-3 font-semibold sticky left-0 bg-background z-10">
                          <div className="flex items-center gap-2">
                            <div className="h-8 w-8 rounded-lg bg-mtn flex items-center justify-center">
                              <img src={mtnIcon} alt="" className="h-5 w-5" />
                            </div>
                            <span className="text-mtn">{plan.size_gb}GB</span>
                          </div>
                        </td>
                        {ADMIN_PRICING_TIERS.map((tier) => (
                          <td key={tier.value} className="py-3 px-2">
                            <Input
                              type="number"
                              step="0.01"
                              value={getTierPrice(plan.id, tier.value)}
                              onChange={(e) =>
                                handlePriceChange(plan.id, tier.value, e.target.value)
                              }
                              className="h-8 text-center text-sm w-20 mx-auto"
                            />
                          </td>
                        ))}
                        <td className="py-3 px-2">
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-muted-foreground hover:text-destructive"
                            onClick={() => {
                              if (confirm("Delete this plan?")) {
                                deletePlanMutation.mutate(plan.id);
                              }
                            }}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ScrollBar orientation="horizontal" />
            </ScrollArea>
          )}
        </CardContent>
      </Card>

      {/* Legend */}
      <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
        {ADMIN_PRICING_TIERS.map((tier) => (
          <div key={tier.value} className="flex items-center gap-1.5">
            <Badge variant="outline" className={cn("text-[10px]", tier.color)}>
              {tier.label}
            </Badge>
            <span>{tier.description}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
