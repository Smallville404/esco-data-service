import { useState, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import {
  Save,
  Loader2,
  AlertTriangle,
  CheckCircle,
  FileCheck,
  Plus,
  Trash2,
  Package,
  ChevronDown,
  ShieldAlert,
  X,
} from "lucide-react";
import { PricingImportExport } from "@/components/pricing/PricingImportExport";
import { AdminPricingTierBar } from "@/components/pricing/AdminPricingTierBar";
import { useAdminPricingTiers, type AdminPricingTierRow } from "@/hooks/useAdminPricingTiers";
import { cn } from "@/lib/utils";
import mtnIcon from "@/assets/networks/mtn.svg";
import telecelIcon from "@/assets/networks/telecel.svg";
import atIcon from "@/assets/networks/at.svg";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

interface DataPlan {
  id: string;
  network_id: string;
  size_gb: number;
  base_price: number;
  is_active: boolean;
  created_at: string;
  networks: {
    id: string;
    name: string;
  };
}

interface Network {
  id: string;
  name: string;
  is_active: boolean;
}

const NETWORK_CONFIG = {
  mtn: { icon: mtnIcon, label: "MTN", color: "bg-mtn", textColor: "text-mtn" },
  telecel: {
    icon: telecelIcon,
    label: "Telecel",
    color: "bg-telecel",
    textColor: "text-telecel",
  },
  ishare: {
    icon: atIcon,
    label: "AT Ishare",
    color: "bg-airteltigo",
    textColor: "text-airteltigo",
  },
  bigtime: {
    icon: atIcon,
    label: "AT Bigtime",
    color: "bg-airteltigo",
    textColor: "text-airteltigo",
  },
};

function PricingConsoleTierTrigger({
  icon,
  iconAlt,
  title,
  subtitle,
  badge,
}: {
  icon: string;
  iconAlt: string;
  title: string;
  subtitle?: string;
  badge?: ReactNode;
}) {
  return (
    <AccordionTrigger className="pricing-console-tier-trigger">
      <div className="pricing-console-tier-icon">
        <img src={icon} alt={iconAlt} />
      </div>
      <div className="pricing-console-tier-text">
        <span className="pricing-console-tier-title">{title}</span>
        {subtitle ? <span className="pricing-console-tier-sub">{subtitle}</span> : null}
      </div>
      {badge}
      <ChevronDown className="pricing-console-tier-chevron" />
    </AccordionTrigger>
  );
}


// ============================================
// PACKAGE PRICING TAB
// ============================================
const PackagePricingTab = ({ tiers }: { tiers: AdminPricingTierRow[] }) => {
  const tierValues = tiers.map((t) => t.value);
  const getTierLabel = (value: string) =>
    tiers.find((t) => t.value === value)?.label ?? value;
  const queryClient = useQueryClient();
  const [activeNetwork, setActiveNetwork] = useState("mtn");
  const [editedPrices, setEditedPrices] = useState<
    Record<string, Record<string, string>>
  >({});
  const [stockStatus, setStockStatus] = useState<
    Record<string, Record<string, boolean>>
  >({});
  const [masterStockStatus, setMasterStockStatus] = useState<
    Record<string, boolean>
  >({});
  const [showSuccess, setShowSuccess] = useState(false);
  const [addPackageOpen, setAddPackageOpen] = useState(false);
  const [newPackage, setNewPackage] = useState<{ size: string; prices: Record<string, string> }>({
    size: "",
    prices: {},
  });

  const { data: networks } = useQuery({
    queryKey: ["networks"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("networks")
        .select("*")
        .order("name");
      if (error) throw error;
      return data as Network[];
    },
  });

  const { data: dataPlans, isLoading } = useQuery({
    queryKey: ["data-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plans")
        .select("*, networks(id, name)")
        .order("size_gb");
      if (error) throw error;
      return data as DataPlan[];
    },
  });

  const { data: tierPricing } = useQuery({
    queryKey: ["data-plan-tier-pricing"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plan_tier_pricing")
        .select("*");
      if (error) throw error;
      return data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (
      updates: {
        plan_id: string;
        pricing_tier: string;
        price: number;
        is_out_of_stock: boolean;
      }[]
    ) => {
      for (const update of updates) {
        const { error } = await supabase.from("data_plan_tier_pricing").upsert(
          {
            plan_id: update.plan_id,
            pricing_tier: update.pricing_tier,
            price: update.price,
            is_out_of_stock: update.is_out_of_stock,
          },
          { onConflict: "plan_id,pricing_tier" }
        );
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
      toast({ title: "Package pricing saved successfully" });
      queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
      queryClient.invalidateQueries({ queryKey: ["data-plans"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-console-stats"] });
      setEditedPrices({});
      setStockStatus({});
    },
    onError: (error) => {
      toast({
        title: "Error saving pricing",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const addPackageMutation = useMutation({
    mutationFn: async ({
      networkId,
      sizeGb,
      tierPrices,
    }: {
      networkId: string;
      sizeGb: number;
      tierPrices: Record<string, number>;
    }) => {
      const masterPrice = tierPrices.master || 0;
      const { data: newPlan, error: planError } = await supabase
        .from("data_plans")
        .insert({
          network_id: networkId,
          size_gb: sizeGb,
          base_price: masterPrice,
          is_active: true,
        })
        .select()
        .single();

      if (planError) throw planError;

      const tierInserts = Object.entries(tierPrices)
        .filter(([, price]) => price > 0)
        .map(([tier, price]) => ({
          plan_id: newPlan.id,
          pricing_tier: tier,
          price,
          is_out_of_stock: false,
        }));

      if (tierInserts.length > 0) {
        const { error: tierError } = await supabase
          .from("data_plan_tier_pricing")
          .insert(tierInserts);
        if (tierError) throw tierError;
      }
    },
    onSuccess: () => {
      toast({ title: "Package added successfully" });
      queryClient.invalidateQueries({ queryKey: ["data-plans"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-console-stats"] });
      queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
      setNewPackage({ size: "", prices: {} });
      setAddPackageOpen(false);
    },
    onError: (error) => {
      toast({
        title: "Error adding package",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const removePackageMutation = useMutation({
    mutationFn: async (planId: string) => {
      const { error } = await supabase.from("data_plans").delete().eq("id", planId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Package removed successfully" });
      queryClient.invalidateQueries({ queryKey: ["data-plans"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-console-stats"] });
      queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
    },
    onError: (error) => {
      toast({
        title: "Error removing package",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handlePriceChange = (
    planId: string,
    roleKey: string,
    value: string
  ) => {
    setEditedPrices((prev) => ({
      ...prev,
      [planId]: { ...prev[planId], [roleKey]: value },
    }));
  };

  const handleStockToggle = (
    planId: string,
    roleKey: string,
    isOutOfStock: boolean
  ) => {
    setStockStatus((prev) => ({
      ...prev,
      [planId]: { ...prev[planId], [roleKey]: isOutOfStock },
    }));
  };

  const handleMasterStockToggle = (networkKey: string) => {
    setMasterStockStatus((prev) => ({ ...prev, [networkKey]: !prev[networkKey] }));
  };

  const handleSave = () => {
    const updates: {
      plan_id: string;
      pricing_tier: string;
      price: number;
      is_out_of_stock: boolean;
    }[] = [];

    const validPlanIds = new Set(dataPlans?.map((p) => p.id) || []);

    Object.entries(editedPrices).forEach(([planId, rolesPrices]) => {
      if (!validPlanIds.has(planId)) return;

      Object.entries(rolesPrices).forEach(([roleKey, priceValue]) => {
        if (priceValue !== undefined && priceValue !== "") {
          const stockEntry = stockStatus[planId]?.[roleKey];
          const existingTierData = tierPricing?.find(
            (tp) => tp.plan_id === planId && tp.pricing_tier === roleKey
          );
          updates.push({
            plan_id: planId,
            pricing_tier: roleKey,
            price: parseFloat(priceValue),
            is_out_of_stock:
              stockEntry ?? existingTierData?.is_out_of_stock ?? false,
          });
        }
      });
    });

    Object.entries(stockStatus).forEach(([planId, rolesStock]) => {
      if (!validPlanIds.has(planId)) return;

      Object.entries(rolesStock).forEach(([roleKey, isOutOfStock]) => {
        const existing = updates.find(
          (u) => u.plan_id === planId && u.pricing_tier === roleKey
        );
        if (!existing) {
          const existingTierData = tierPricing?.find(
            (tp) => tp.plan_id === planId && tp.pricing_tier === roleKey
          );
          const plan = dataPlans?.find((p) => p.id === planId);
          updates.push({
            plan_id: planId,
            pricing_tier: roleKey,
            price: existingTierData?.price ?? plan?.base_price ?? 0,
            is_out_of_stock: isOutOfStock,
          });
        }
      });
    });

    if (updates.length > 0) {
      saveMutation.mutate(updates);
    } else {
      toast({ title: "No changes to save" });
    }
  };

  const handleAddPackage = () => {
    const size = parseFloat(newPackage.size);

    if (isNaN(size) || size <= 0) {
      toast({ title: "Enter a valid package size", variant: "destructive" });
      return;
    }

    const tierPrices: Record<string, number> = {};
    for (const tier of tierValues) {
      const priceStr = newPackage.prices[tier];
      if (priceStr && priceStr !== "") {
        const price = parseFloat(priceStr);
        if (!isNaN(price) && price > 0) {
          tierPrices[tier] = price;
        }
      }
    }

    if (!tierPrices.master || tierPrices.master <= 0) {
      toast({ title: "Enter at least the Master tier price", variant: "destructive" });
      return;
    }

    const network = networks?.find((n) => {
      const name = n.name.toLowerCase();
      if (activeNetwork === "mtn") return name.includes("mtn");
      if (activeNetwork === "telecel") return name.includes("telecel");
      if (activeNetwork === "ishare") return name.includes("ishare");
      if (activeNetwork === "bigtime") return name.includes("bigtime");
      return false;
    });

    if (!network) {
      toast({ title: "Network not found", variant: "destructive" });
      return;
    }

    addPackageMutation.mutate({ networkId: network.id, sizeGb: size, tierPrices });
  };

  const handleRemovePackage = (planId: string, sizeGb: number) => {
    const networkLabel =
      NETWORK_CONFIG[activeNetwork as keyof typeof NETWORK_CONFIG]?.label ?? "this network";
    if (
      confirm(
        `Remove ${sizeGb} GB from ${networkLabel}? This deletes the package for all pricing tiers.`
      )
    ) {
      removePackageMutation.mutate(planId);
    }
  };

  const getNetworkPlans = (networkKey: string) => {
    return (
      dataPlans
        ?.filter((plan) => {
          const networkName = plan.networks.name.toLowerCase();
          if (networkKey === "mtn") return networkName.includes("mtn");
          if (networkKey === "telecel") return networkName.includes("telecel");
          if (networkKey === "ishare") return networkName.includes("ishare");
          if (networkKey === "bigtime") return networkName.includes("bigtime");
          return false;
        })
        .sort((a, b) => a.size_gb - b.size_gb) || []
    );
  };

  const getPrice = (planId: string, roleKey: string, originalPrice: number) => {
    if (editedPrices[planId]?.[roleKey] !== undefined) {
      return editedPrices[planId][roleKey];
    }
    const tierPrice = tierPricing?.find(
      (tp) => tp.plan_id === planId && tp.pricing_tier === roleKey
    );
    if (tierPrice) {
      return String(tierPrice.price);
    }
    return originalPrice > 0 ? String(originalPrice) : "";
  };

  const isOutOfStockState = (
    planId: string,
    roleKey: string,
    isActive: boolean
  ) => {
    if (stockStatus[planId]?.[roleKey] !== undefined) {
      return stockStatus[planId][roleKey];
    }
    const tierPrice = tierPricing?.find(
      (tp) => tp.plan_id === planId && tp.pricing_tier === roleKey
    );
    if (tierPrice) {
      return tierPrice.is_out_of_stock;
    }
    return !isActive;
  };

  const hasChanges =
    Object.keys(editedPrices).length > 0 || Object.keys(stockStatus).length > 0;
  const currentNetworkPlans = getNetworkPlans(activeNetwork);
  const config = NETWORK_CONFIG[activeNetwork as keyof typeof NETWORK_CONFIG];

  return (
    <div className="space-y-4 sm:space-y-6">
      {showSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-3">
          <CheckCircle className="h-5 w-5 text-emerald-600 shrink-0" />
          <p className="text-sm font-semibold text-emerald-700">
            Package pricing saved successfully.
          </p>
        </div>
      )}

      <div className="wallet-history-card overflow-hidden">
        <div className="pricing-console-toolbar">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-[#233446]">Package Pricing</h3>
            <p className="text-sm text-[#697a8d]">
              Add sizes and set tier prices for {config?.label}
            </p>
          </div>
          <div className="pricing-console-toolbar-actions">
            <PricingImportExport
              onImportComplete={() => {
                queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
                queryClient.invalidateQueries({ queryKey: ["data-plans"] });
                queryClient.invalidateQueries({ queryKey: ["pricing-console-stats"] });
              }}
            />
            <button
              type="button"
              className="pricing-console-save-btn"
              onClick={handleSave}
              disabled={!hasChanges || saveMutation.isPending}
            >
              {saveMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save Changes
                </>
              )}
            </button>
          </div>
        </div>

        <div className="pricing-console-network-grid">
          {Object.entries(NETWORK_CONFIG).map(([key, { icon, label, color }]) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveNetwork(key)}
              className={cn(
                "pricing-console-network-btn",
                activeNetwork === key && "is-active",
                activeNetwork === key && color
              )}
            >
              <img src={icon} alt={label} className="h-5 w-5 shrink-0" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        <div className="p-3 sm:p-6">
          <div className="pricing-console-stock-banner">
            <label className="flex flex-1 cursor-pointer items-start gap-3 sm:items-center">
              <Switch
                checked={masterStockStatus[activeNetwork] || false}
                onCheckedChange={() => handleMasterStockToggle(activeNetwork)}
              />
              <span className="text-sm font-semibold text-[#233446]">
                Mark all{" "}
                <span className={config?.textColor}>{config?.label}</span> products as out of
                stock
              </span>
            </label>
            {masterStockStatus[activeNetwork] && (
              <Badge variant="destructive" className="w-fit shrink-0">
                All Out of Stock
              </Badge>
            )}
          </div>

          {!isLoading && (
            <div className="pricing-console-packages-bar">
              <div className="pricing-console-packages-bar-head">
                <div className="min-w-0">
                  <p className="pricing-console-packages-bar-title">Package sizes</p>
                  <p className="pricing-console-packages-bar-sub">
                    Add or remove bundle sizes for {config?.label}
                  </p>
                </div>
                <Dialog open={addPackageOpen} onOpenChange={setAddPackageOpen}>
                  <DialogTrigger asChild>
                    <button type="button" className="pricing-console-outline-btn shrink-0">
                      <Plus className="h-4 w-4" />
                      Add Package Size
                    </button>
                  </DialogTrigger>
                  <DialogContent className="sm:max-w-lg bg-background">
                    <DialogHeader>
                      <DialogTitle className="flex items-center gap-2">
                        <Package className="h-5 w-5" />
                        Add Package to {config?.label}
                      </DialogTitle>
                      <DialogDescription>
                        Create a new data package with tier prices. Master price is required.
                      </DialogDescription>
                    </DialogHeader>
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAddPackage();
                      }}
                    >
                      <div className="space-y-4 py-4">
                        <div className="space-y-2">
                          <Label htmlFor="package-size">Package Size (GB)</Label>
                          <Input
                            id="package-size"
                            type="number"
                            step="0.5"
                            min="0.5"
                            placeholder="e.g., 5"
                            value={newPackage.size}
                            onChange={(e) =>
                              setNewPackage((p) => ({ ...p, size: e.target.value }))
                            }
                            className="bg-input"
                          />
                        </div>
                        <div className="space-y-3">
                          <Label>Tier Pricing (GH?)</Label>
                          <div className="grid grid-cols-2 gap-3">
                            {tierValues.map((tier) => (
                              <div key={tier} className="space-y-1">
                                <Label
                                  htmlFor={`price-${tier}`}
                                  className="text-xs text-muted-foreground"
                                >
                                  {getTierLabel(tier)}
                                  {tier === "master" && (
                                    <span className="text-destructive"> *</span>
                                  )}
                                </Label>
                                <Input
                                  id={`price-${tier}`}
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  placeholder="0.00"
                                  value={newPackage.prices[tier] || ""}
                                  onChange={(e) =>
                                    setNewPackage((p) => ({
                                      ...p,
                                      prices: { ...p.prices, [tier]: e.target.value },
                                    }))
                                  }
                                  className={cn(
                                    "bg-input",
                                    tier === "master" && "border-primary/50"
                                  )}
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      </div>
                      <DialogFooter>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setAddPackageOpen(false);
                            setNewPackage({ size: "", prices: {} });
                          }}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" disabled={addPackageMutation.isPending}>
                          {addPackageMutation.isPending ? (
                            <>
                              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                              Adding...
                            </>
                          ) : (
                            <>
                              <Plus className="mr-2 h-4 w-4" />
                              Add Package
                            </>
                          )}
                        </Button>
                      </DialogFooter>
                    </form>
                  </DialogContent>
                </Dialog>
              </div>
              {currentNetworkPlans.length > 0 ? (
                <div className="pricing-console-packages-chips">
                  {currentNetworkPlans.map((plan) => (
                    <span key={plan.id} className="pricing-console-package-chip">
                      <img src={config.icon} alt="" className="h-4 w-4 shrink-0" />
                      {plan.size_gb} GB
                      <button
                        type="button"
                        className="pricing-console-package-chip-remove"
                        aria-label={`Remove ${plan.size_gb} GB package`}
                        onClick={() => handleRemovePackage(plan.id, plan.size_gb)}
                        disabled={removePackageMutation.isPending}
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  ))}
                </div>
              ) : (
                <p className="pricing-console-packages-empty">
                  No packages yet. Tap <strong>Add Package Size</strong> to create one.
                </p>
              )}
            </div>
          )}

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
            </div>
          ) : (
            <Accordion type="multiple" className="pricing-console-tier-accordion">
              {tierValues.map((roleKey) => (
                <AccordionItem
                  key={roleKey}
                  value={roleKey}
                  className="pricing-console-tier-item"
                >
                  <PricingConsoleTierTrigger
                    icon={config.icon}
                    iconAlt={config.label}
                    title={getTierLabel(roleKey)}
                    subtitle={`${config.label} � ${currentNetworkPlans.length} package${currentNetworkPlans.length === 1 ? "" : "s"}`}
                  />
                  <AccordionContent className="pricing-console-tier-body">
                    {currentNetworkPlans.length === 0 ? (
                      <p className="py-2 text-sm text-[#697a8d]">
                        No packages for {config.label} yet. Use <strong>Add Package Size</strong> above.
                      </p>
                    ) : (
                      <>
                        <div className="pricing-console-pkg-mobile">
                          {currentNetworkPlans.map((plan) => {
                            const isDisabled = masterStockStatus[activeNetwork];
                            return (
                              <div key={plan.id} className="pricing-console-pkg-card">
                                <div className="pricing-console-pkg-card-head">
                                  <div className="flex items-center gap-2">
                                    <img src={config.icon} alt="" className="h-5 w-5" />
                                    <strong className="text-sm font-extrabold text-[#233446]">
                                      {plan.size_gb} GB
                                    </strong>
                                  </div>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="h-8 w-8 text-destructive hover:bg-destructive/10"
                                    onClick={() => handleRemovePackage(plan.id, plan.size_gb)}
                                    disabled={removePackageMutation.isPending}
                                    title="Remove package"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </Button>
                                </div>
                                <div className="grid grid-cols-2 gap-3">
                                  <div>
                                    <Label className="text-[10px] uppercase tracking-wide text-[#697a8d]">
                                      Price (GH?)
                                    </Label>
                                    <Input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={getPrice(plan.id, roleKey, plan.base_price)}
                                      onChange={(e) =>
                                        handlePriceChange(plan.id, roleKey, e.target.value)
                                      }
                                      className="mt-1 bg-input"
                                      placeholder="0.00"
                                      disabled={isDisabled}
                                    />
                                  </div>
                                  <div className="flex flex-col justify-end">
                                    <Label className="text-[10px] uppercase tracking-wide text-[#697a8d]">
                                      Out of stock
                                    </Label>
                                    <div className="mt-2 flex h-10 items-center">
                                      <Switch
                                        checked={isOutOfStockState(
                                          plan.id,
                                          roleKey,
                                          plan.is_active
                                        )}
                                        onCheckedChange={(checked) =>
                                          handleStockToggle(plan.id, roleKey, checked)
                                        }
                                        disabled={isDisabled}
                                      />
                                    </div>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <div className="pricing-console-pkg-table-wrap">
                          <table className="pricing-console-table">
                            <thead>
                              <tr>
                                <th>Bundle Size</th>
                                <th>Price (GH?)</th>
                                <th className="text-center">Out of Stock?</th>
                                <th className="text-center">Remove</th>
                              </tr>
                            </thead>
                            <tbody>
                              {currentNetworkPlans.map((plan) => {
                                const isDisabled = masterStockStatus[activeNetwork];
                                return (
                                  <tr key={plan.id}>
                                    <td>
                                      <div className="flex items-center gap-2">
                                        <img src={config.icon} alt="" className="h-4 w-4" />
                                        <span className="font-semibold text-[#233446]">
                                          {plan.size_gb} GB
                                        </span>
                                      </div>
                                    </td>
                                    <td>
                                      <Input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={getPrice(plan.id, roleKey, plan.base_price)}
                                        onChange={(e) =>
                                          handlePriceChange(plan.id, roleKey, e.target.value)
                                        }
                                        className="w-28 bg-input"
                                        placeholder="0.00"
                                        disabled={isDisabled}
                                      />
                                    </td>
                                    <td className="text-center">
                                      <Switch
                                        checked={isOutOfStockState(
                                          plan.id,
                                          roleKey,
                                          plan.is_active
                                        )}
                                        onCheckedChange={(checked) =>
                                          handleStockToggle(plan.id, roleKey, checked)
                                        }
                                        disabled={isDisabled}
                                      />
                                    </td>
                                    <td className="text-center">
                                      <Button
                                        variant="ghost"
                                        size="icon"
                                        className="text-destructive hover:bg-destructive/10"
                                        onClick={() => handleRemovePackage(plan.id, plan.size_gb)}
                                        disabled={removePackageMutation.isPending}
                                        title="Remove package"
                                      >
                                        <Trash2 className="h-4 w-4" />
                                      </Button>
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </div>
                      </>
                    )}

                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </div>
      </div>

      {hasChanges && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-sm font-semibold text-amber-800">
            You have unsaved changes. Tap Save Changes to apply them.
          </p>
        </div>
      )}
    </div>
  );
};

// ============================================
// AFA PRICING TAB
// ============================================
const AfaPricingTab = ({ tiers }: { tiers: AdminPricingTierRow[] }) => {
  const tierValues = tiers.map((t) => t.value);
  const getTierLabel = (value: string) =>
    tiers.find((t) => t.value === value)?.label ?? value;
  const queryClient = useQueryClient();
  const [editedPrices, setEditedPrices] = useState<Record<string, string>>({});
  const [stockStatus, setStockStatus] = useState<Record<string, boolean>>({});
  const [showSuccess, setShowSuccess] = useState(false);

  const { data: afaTierPricing, isLoading } = useQuery({
    queryKey: ["afa-tier-pricing"],
    queryFn: async () => {
      const { data, error } = await supabase.from("afa_tier_pricing").select("*");
      if (error) throw error;
      return data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (
      updates: { pricing_tier: string; price: number; is_active: boolean }[]
    ) => {
      for (const update of updates) {
        const { error } = await supabase.from("afa_tier_pricing").upsert(
          {
            pricing_tier: update.pricing_tier,
            price: update.price,
            is_active: update.is_active,
          },
          { onConflict: "pricing_tier" }
        );
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
      toast({ title: "AFA tier pricing saved successfully" });
      queryClient.invalidateQueries({ queryKey: ["afa-tier-pricing"] });
      queryClient.invalidateQueries({ queryKey: ["pricing-console-stats"] });
      setEditedPrices({});
      setStockStatus({});
    },
    onError: (error) => {
      toast({
        title: "Error saving AFA pricing",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleSave = () => {
    const updates: { pricing_tier: string; price: number; is_active: boolean }[] =
      [];

    for (const tier of tierValues) {
      const priceValue = editedPrices[tier];
      const stockValue = stockStatus[tier];
      const existingTierData = afaTierPricing?.find(
        (t) => t.pricing_tier === tier
      );

      const hasChange = priceValue !== undefined || stockValue !== undefined;
      if (hasChange) {
        const price =
          priceValue !== undefined
            ? parseFloat(priceValue)
            : existingTierData?.price ?? 0;
        const isActive =
          stockValue !== undefined
            ? !stockValue
            : existingTierData?.is_active !== false;

        if (!isNaN(price) && price >= 0) {
          updates.push({ pricing_tier: tier, price, is_active: isActive });
        }
      }
    }

    if (updates.length > 0) {
      saveMutation.mutate(updates);
    } else {
      toast({ title: "No valid changes to save" });
    }
  };

  const getTierPrice = (tier: string) => {
    if (editedPrices[tier] !== undefined) return editedPrices[tier];
    const tierData = afaTierPricing?.find((t) => t.pricing_tier === tier);
    return tierData ? String(tierData.price) : "";
  };

  const isOutOfStock = (tier: string) => {
    if (stockStatus[tier] !== undefined) return stockStatus[tier];
    const tierData = afaTierPricing?.find((t) => t.pricing_tier === tier);
    return tierData?.is_active === false;
  };

  const hasChanges =
    Object.keys(editedPrices).length > 0 || Object.keys(stockStatus).length > 0;

  return (
    <div className="space-y-4 sm:space-y-6">
      {showSuccess && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 flex items-center gap-3">
          <CheckCircle className="h-5 w-5 text-emerald-600 shrink-0" />
          <p className="text-sm font-semibold text-emerald-700">
            AFA pricing saved successfully.
          </p>
        </div>
      )}

      <div className="wallet-history-card overflow-hidden">
        <div className="pricing-console-toolbar">
          <div className="min-w-0">
            <h3 className="text-base font-extrabold text-[#233446]">AFA Registration</h3>
            <p className="text-sm text-[#697a8d]">Set tier-based prices for MTN AFA registration</p>
          </div>
          <button
            type="button"
            className="pricing-console-save-btn"
            onClick={handleSave}
            disabled={!hasChanges || saveMutation.isPending}
          >
            {saveMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Save Changes
              </>
            )}
          </button>
        </div>

        <div className="p-3 sm:p-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
            </div>
          ) : (
            <Accordion type="multiple" className="pricing-console-tier-accordion">
              {tierValues.map((roleKey) => {
                const outOfStock = isOutOfStock(roleKey);

                return (
                  <AccordionItem
                    key={roleKey}
                    value={roleKey}
                    className="pricing-console-tier-item"
                  >
                    <PricingConsoleTierTrigger
                      icon={mtnIcon}
                      iconAlt="MTN"
                      title={getTierLabel(roleKey)}
                      subtitle="MTN AFA Registration"
                      badge={
                        outOfStock ? (
                          <Badge variant="destructive" className="mr-1 shrink-0">
                            Out of Stock
                          </Badge>
                        ) : null
                      }
                    />
                    <AccordionContent className="pricing-console-tier-body">
                      <div className="pricing-console-pkg-mobile">
                        <div className="pricing-console-pkg-card">
                          <div className="pricing-console-pkg-card-head">
                            <div className="flex items-center gap-2">
                              <img src={mtnIcon} alt="MTN" className="h-5 w-5" />
                              <strong className="text-sm font-extrabold text-[#233446]">
                                AFA Registration
                              </strong>
                            </div>
                          </div>
                          <div className="grid grid-cols-2 gap-3">
                            <div>
                              <Label className="text-[10px] uppercase tracking-wide text-[#697a8d]">
                                Price (GH?)
                              </Label>
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                value={getTierPrice(roleKey)}
                                onChange={(e) =>
                                  setEditedPrices((p) => ({
                                    ...p,
                                    [roleKey]: e.target.value,
                                  }))
                                }
                                className="mt-1 bg-input"
                                placeholder="0.00"
                                disabled={outOfStock}
                              />
                            </div>
                            <div className="flex flex-col justify-end">
                              <Label className="text-[10px] uppercase tracking-wide text-[#697a8d]">
                                Out of stock
                              </Label>
                              <div className="mt-2 flex h-10 items-center">
                                <Switch
                                  checked={outOfStock}
                                  onCheckedChange={(checked) =>
                                    setStockStatus((p) => ({
                                      ...p,
                                      [roleKey]: checked,
                                    }))
                                  }
                                />
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="pricing-console-pkg-table-wrap">
                        <table className="pricing-console-table">
                          <thead>
                            <tr>
                              <th>Product</th>
                              <th>Price (GH?)</th>
                              <th className="text-center">Out of Stock</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr>
                              <td>
                                <div className="flex items-center gap-2">
                                  <img src={mtnIcon} alt="MTN" className="h-4 w-4" />
                                  <span className="font-semibold text-[#233446]">
                                    AFA Registration
                                  </span>
                                </div>
                              </td>
                              <td>
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={getTierPrice(roleKey)}
                                  onChange={(e) =>
                                    setEditedPrices((p) => ({
                                      ...p,
                                      [roleKey]: e.target.value,
                                    }))
                                  }
                                  className="w-28 bg-input"
                                  placeholder="0.00"
                                  disabled={outOfStock}
                                />
                              </td>
                              <td className="text-center">
                                <Switch
                                  checked={outOfStock}
                                  onCheckedChange={(checked) =>
                                    setStockStatus((p) => ({
                                      ...p,
                                      [roleKey]: checked,
                                    }))
                                  }
                                />
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </AccordionContent>
                  </AccordionItem>
                );
              })}
            </Accordion>
          )}
        </div>
      </div>

      {hasChanges && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-sm font-semibold text-amber-800">
            You have unsaved changes. Tap Save Changes to apply them.
          </p>
        </div>
      )}
    </div>
  );
};

// ============================================
// MAIN PRICING CONSOLE
// ============================================
export default function PricingConsole() {
  const { role } = useAuth();
  const [mainTab, setMainTab] = useState<"package-pricing" | "afa-pricing">("package-pricing");
  const isSuperAdmin = role === "super_admin";
  const { tiers, isLoading: tiersLoading } = useAdminPricingTiers(isSuperAdmin);

  const { data: packageCount = 0 } = useQuery({
    queryKey: ["pricing-console-stats", "packages"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("data_plans")
        .select("id", { count: "exact", head: true })
        .eq("is_active", true);
      if (error) throw error;
      return count ?? 0;
    },
    enabled: isSuperAdmin,
  });

  const { data: afaCount = tiers.length } = useQuery({
    queryKey: ["pricing-console-stats", "afa"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("afa_tier_pricing")
        .select("id", { count: "exact", head: true });
      if (error) throw error;
      return count ?? tiers.length;
    },
    enabled: isSuperAdmin,
  });

  if (!isSuperAdmin) {
    return (
      <div className="orders-sneat-page pricing-console-page flex min-h-[400px] items-center justify-center pb-20 md:pb-8">
        <div className="max-w-md rounded-xl border border-[#e6e9ef] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-extrabold text-[#233446]">Access Denied</h2>
          <p className="mt-2 text-sm text-[#697a8d]">
            Only Super Admins can access the Pricing Console.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="orders-sneat-page wallet-topups-page pricing-console-page pb-20 md:pb-8">
      <div className="orders-heading">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f97316]/20 bg-[#f97316]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#f97316]">
            <Package className="h-3.5 w-3.5" />
            Pricing Admin
          </div>
          <p className="text-sm text-[#697a8d] mt-2">
            Manage data package and AFA registration pricing
          </p>
        </div>
      </div>

      <div className="sneat-line-tabs" role="tablist" aria-label="Pricing sections">
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === "package-pricing"}
          className={cn("sneat-line-tab", mainTab === "package-pricing" && "is-active")}
          onClick={() => setMainTab("package-pricing")}
        >
          <Package />
          Package Pricing
          <span className="sneat-line-tab-count">{packageCount}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mainTab === "afa-pricing"}
          className={cn("sneat-line-tab", mainTab === "afa-pricing" && "is-active")}
          onClick={() => setMainTab("afa-pricing")}
        >
          <FileCheck />
          AFA Registration
          <span className="sneat-line-tab-count">{afaCount}</span>
        </button>
      </div>

      <AdminPricingTierBar />

      <div className="mt-4 sm:mt-6">
        {tiersLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
          </div>
        ) : mainTab === "package-pricing" ? (
          <PackagePricingTab tiers={tiers} />
        ) : (
          <AfaPricingTab tiers={tiers} />
        )}
      </div>
    </div>
  );
}
