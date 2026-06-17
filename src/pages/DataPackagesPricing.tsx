import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { Save, Loader2, AlertTriangle, CheckCircle, FileCheck, Plus, Trash2, Package } from "lucide-react";
import { PricingImportExport } from "@/components/pricing/PricingImportExport";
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
import { ADMIN_PRICING_TIERS, type AdminPricingTier } from "@/lib/constants";

// User roles for pricing - derived from constants
const USER_ROLES = ADMIN_PRICING_TIERS.map(tier => tier.value);
type UserRole = AdminPricingTier;

const ROLE_LABELS: Record<string, string> = ADMIN_PRICING_TIERS.reduce((acc, tier) => {
  acc[tier.value] = tier.label;
  return acc;
}, {} as Record<string, string>);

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

interface Network {
  id: string;
  name: string;
  is_active: boolean;
}

const NETWORK_CONFIG = {
  mtn: { icon: mtnIcon, label: "MTN", color: "bg-mtn", textColor: "text-mtn" },
  telecel: { icon: telecelIcon, label: "Telecel", color: "bg-telecel", textColor: "text-telecel" },
  ishare: { icon: atIcon, label: "AT Ishare", color: "bg-airteltigo", textColor: "text-airteltigo" },
  bigtime: { icon: atIcon, label: "AT Bigtime", color: "bg-airteltigo", textColor: "text-airteltigo" },
};

const DataPackagesPricing = () => {
  const { role, user } = useAuth();
  const queryClient = useQueryClient();
  const [activeNetwork, setActiveNetwork] = useState("mtn");
  const [editedPrices, setEditedPrices] = useState<Record<string, Record<string, string>>>({});
  const [stockStatus, setStockStatus] = useState<Record<string, Record<string, boolean>>>({});
  const [masterStockStatus, setMasterStockStatus] = useState<Record<string, boolean>>({});
  const [showSuccess, setShowSuccess] = useState(false);
  const [addPackageOpen, setAddPackageOpen] = useState(false);
  const [newPackage, setNewPackage] = useState<{ size: string; prices: Record<string, string> }>({ 
    size: "", 
    prices: {} 
  });

  const isSuperAdmin = role === "super_admin";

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

  // Fetch tier-specific pricing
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
    mutationFn: async (updates: { plan_id: string; pricing_tier: string; price: number; is_out_of_stock: boolean }[]) => {
      for (const update of updates) {
        // Upsert tier pricing
        const { error } = await supabase
          .from("data_plan_tier_pricing")
          .upsert({
            plan_id: update.plan_id,
            pricing_tier: update.pricing_tier,
            price: update.price,
            is_out_of_stock: update.is_out_of_stock,
          }, { onConflict: "plan_id,pricing_tier" });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
      toast({ title: "Settings saved successfully" });
      queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
      queryClient.invalidateQueries({ queryKey: ["data-plans"] });
      setEditedPrices({});
      setStockStatus({});
    },
    onError: (error) => {
      toast({
        title: "Error saving settings",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const addPackageMutation = useMutation({
    mutationFn: async ({ networkId, sizeGb, tierPrices }: { networkId: string; sizeGb: number; tierPrices: Record<string, number> }) => {
      // First insert the data plan with master price as base
      const masterPrice = tierPrices["master"] || 0;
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
      
      // Now insert tier pricing for all tiers with prices
      const tierInserts = Object.entries(tierPrices)
        .filter(([_, price]) => price > 0)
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
      toast({ title: "Package added successfully", description: "All tier prices have been set." });
      queryClient.invalidateQueries({ queryKey: ["data-plans"] });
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
      const { error } = await supabase
        .from("data_plans")
        .delete()
        .eq("id", planId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Package removed successfully" });
      queryClient.invalidateQueries({ queryKey: ["data-plans"] });
    },
    onError: (error) => {
      toast({
        title: "Error removing package",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handlePriceChange = (planId: string, roleKey: string, value: string) => {
    setEditedPrices((prev) => ({
      ...prev,
      [planId]: { ...prev[planId], [roleKey]: value },
    }));
  };

  const handleStockToggle = (planId: string, roleKey: string, isOutOfStock: boolean) => {
    setStockStatus((prev) => ({
      ...prev,
      [planId]: { ...prev[planId], [roleKey]: isOutOfStock },
    }));
  };

  const handleMasterStockToggle = (networkKey: string) => {
    setMasterStockStatus((prev) => ({ ...prev, [networkKey]: !prev[networkKey] }));
  };

  const handleSave = () => {
    const updates: { plan_id: string; pricing_tier: string; price: number; is_out_of_stock: boolean }[] = [];

    // Get valid plan IDs from the loaded data
    const validPlanIds = new Set(dataPlans?.map(p => p.id) || []);

    // Collect all price changes
    Object.entries(editedPrices).forEach(([planId, rolesPrices]) => {
      // Skip if plan doesn't exist in the database
      if (!validPlanIds.has(planId)) {
        console.warn(`Skipping invalid plan_id: ${planId}`);
        return;
      }
      
      Object.entries(rolesPrices).forEach(([roleKey, priceValue]) => {
        if (priceValue !== undefined && priceValue !== "") {
          const stockEntry = stockStatus[planId]?.[roleKey];
          const existingTierData = tierPricing?.find(tp => tp.plan_id === planId && tp.pricing_tier === roleKey);
          updates.push({
            plan_id: planId,
            pricing_tier: roleKey,
            price: parseFloat(priceValue),
            is_out_of_stock: stockEntry ?? existingTierData?.is_out_of_stock ?? false,
          });
        }
      });
    });

    // Collect all stock status changes (if no price was edited for that tier)
    Object.entries(stockStatus).forEach(([planId, rolesStock]) => {
      // Skip if plan doesn't exist in the database
      if (!validPlanIds.has(planId)) {
        console.warn(`Skipping invalid plan_id for stock: ${planId}`);
        return;
      }
      
      Object.entries(rolesStock).forEach(([roleKey, isOutOfStock]) => {
        // Check if we already have an update for this plan/tier
        const existing = updates.find(u => u.plan_id === planId && u.pricing_tier === roleKey);
        if (!existing) {
          const existingTierData = tierPricing?.find(tp => tp.plan_id === planId && tp.pricing_tier === roleKey);
          const plan = dataPlans?.find(p => p.id === planId);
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

    // Convert string prices to numbers
    const tierPrices: Record<string, number> = {};
    for (const tier of USER_ROLES) {
      const priceStr = newPackage.prices[tier];
      if (priceStr && priceStr !== "") {
        const price = parseFloat(priceStr);
        if (!isNaN(price) && price > 0) {
          tierPrices[tier] = price;
        }
      }
    }

    // Require at least master price
    if (!tierPrices["master"] || tierPrices["master"] <= 0) {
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

  const getNetworkPlans = (networkKey: string) => {
    return dataPlans?.filter((plan) => {
      const networkName = plan.networks.name.toLowerCase();
      if (networkKey === "mtn") return networkName.includes("mtn");
      if (networkKey === "telecel") return networkName.includes("telecel");
      if (networkKey === "ishare") return networkName.includes("ishare");
      if (networkKey === "bigtime") return networkName.includes("bigtime");
      return false;
    }).sort((a, b) => a.size_gb - b.size_gb) || [];
  };

  const getPrice = (planId: string, roleKey: string, originalPrice: number) => {
    // First check edited prices
    if (editedPrices[planId]?.[roleKey] !== undefined) {
      return editedPrices[planId][roleKey];
    }
    // Then check tier-specific pricing from DB
    const tierPrice = tierPricing?.find(tp => tp.plan_id === planId && tp.pricing_tier === roleKey);
    if (tierPrice) {
      return String(tierPrice.price);
    }
    // Fallback to base price
    return originalPrice > 0 ? String(originalPrice) : "";
  };

  const isOutOfStockState = (planId: string, roleKey: string, isActive: boolean) => {
    // First check local state
    if (stockStatus[planId]?.[roleKey] !== undefined) {
      return stockStatus[planId][roleKey];
    }
    // Then check tier-specific stock from DB
    const tierPrice = tierPricing?.find(tp => tp.plan_id === planId && tp.pricing_tier === roleKey);
    if (tierPrice) {
      return tierPrice.is_out_of_stock;
    }
    // Fallback to plan's is_active (inverted)
    return !isActive;
  };

  const hasChanges = Object.keys(editedPrices).length > 0 || Object.keys(stockStatus).length > 0;
  const currentNetworkPlans = getNetworkPlans(activeNetwork);
  const config = NETWORK_CONFIG[activeNetwork as keyof typeof NETWORK_CONFIG];

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="glass max-w-md">
          <CardContent className="pt-6 text-center">
            <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">Access Denied</h2>
            <p className="text-muted-foreground">
              Only Super Admins can manage data package pricing.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {showSuccess && (
        <div className="rounded-lg border border-success/30 bg-success/10 p-4 flex items-center gap-3">
          <CheckCircle className="h-5 w-5 text-success" />
          <p className="text-success font-medium">Settings saved successfully.</p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Data Packages Pricing</h1>
          <p className="text-muted-foreground">
            Manage base prices and stock availability for each role and network.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <PricingImportExport
            onImportComplete={() => {
              queryClient.invalidateQueries({ queryKey: ["data-plan-tier-pricing"] });
              queryClient.invalidateQueries({ queryKey: ["data-plans"] });
            }}
          />
          <Button
            variant="glow"
            size="lg"
            onClick={handleSave}
            disabled={!hasChanges || saveMutation.isPending}
            className="flex-1 sm:flex-none"
          >
            {saveMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Saving...
              </>
            ) : (
              <>
                <Save className="h-4 w-4" />
                Save All Changes
              </>
            )}
          </Button>
        </div>
      </div>

      <Card className="glass overflow-hidden">
        {/* Network Tabs */}
        <div className="border-b border-border">
          <div className="flex flex-wrap">
            {Object.entries(NETWORK_CONFIG).map(([key, { icon, label, color }]) => (
              <button
                key={key}
                onClick={() => setActiveNetwork(key)}
                className={cn(
                  "flex items-center gap-2 px-6 py-4 font-medium transition-all border-b-2 -mb-[2px]",
                  activeNetwork === key
                    ? `${color} text-white border-transparent`
                    : "border-transparent hover:bg-muted/50 text-muted-foreground hover:text-foreground"
                )}
              >
                <img src={icon} alt={label} className="h-5 w-5" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </div>

        <CardContent className="p-6">
          {/* Master Out of Stock Toggle */}
          <div className="mb-6 p-4 rounded-lg bg-muted/30 border border-border">
            <label className="flex items-center gap-3 cursor-pointer">
              <Switch
                checked={masterStockStatus[activeNetwork] || false}
                onCheckedChange={() => handleMasterStockToggle(activeNetwork)}
              />
              <span className="font-medium">
                Mark all <span className={config?.textColor}>{config?.label}</span> products as Out of Stock
              </span>
              {masterStockStatus[activeNetwork] && (
                <Badge variant="destructive" className="ml-2">All Out of Stock</Badge>
              )}
            </label>
          </div>

          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
            <Accordion type="multiple" defaultValue={USER_ROLES as unknown as string[]} className="space-y-4">
              {USER_ROLES.map((roleKey) => (
                <AccordionItem key={roleKey} value={roleKey} className="border rounded-lg bg-muted/20">
                  <AccordionTrigger className="px-4 py-3 hover:no-underline">
                    <span className="font-semibold text-lg">{ROLE_LABELS[roleKey]}</span>
                  </AccordionTrigger>
                  <AccordionContent className="px-4 pb-4">
                    {currentNetworkPlans.length === 0 ? (
                      <p className="text-muted-foreground py-4">
                        No pricing tiers configured. The default pricing structure will be used.
                      </p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead>
                            <tr className="border-b border-border">
                              <th className="text-left py-2 px-3 font-medium text-muted-foreground">Bundle Size (GB)</th>
                              <th className="text-left py-2 px-3 font-medium text-muted-foreground">Price (GH₵)</th>
                              <th className="text-center py-2 px-3 font-medium text-muted-foreground">Out of Stock?</th>
                              <th className="text-center py-2 px-3 font-medium text-muted-foreground">Action</th>
                            </tr>
                          </thead>
                          <tbody>
                            {currentNetworkPlans.map((plan) => {
                              const isDisabled = masterStockStatus[activeNetwork];
                              
                              return (
                                <tr key={plan.id} className="border-b border-border/50">
                                  <td className="py-3 px-3">
                                    <span className="font-medium">{plan.size_gb} GB</span>
                                  </td>
                                  <td className="py-3 px-3">
                                    <Input
                                      type="number"
                                      step="0.01"
                                      min="0"
                                      value={getPrice(plan.id, roleKey, plan.base_price)}
                                      onChange={(e) => handlePriceChange(plan.id, roleKey, e.target.value)}
                                      className="w-28 bg-input"
                                      placeholder="0.00"
                                      disabled={isDisabled}
                                    />
                                  </td>
                                  <td className="py-3 px-3 text-center">
                                    <Switch
                                      checked={isOutOfStockState(plan.id, roleKey, plan.is_active)}
                                      onCheckedChange={(checked) => handleStockToggle(plan.id, roleKey, checked)}
                                      disabled={isDisabled}
                                    />
                                  </td>
                                  <td className="py-3 px-3 text-center">
                                    <Button
                                      variant="ghost"
                                      size="sm"
                                      className="text-destructive hover:text-destructive hover:bg-destructive/10"
                                      onClick={() => removePackageMutation.mutate(plan.id)}
                                      disabled={removePackageMutation.isPending}
                                    >
                                      Remove
                                    </Button>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {/* Add Package Button - only show in first role (Master) */}
                    {roleKey === "master" && (
                      <div className="mt-4">
                        <Dialog open={addPackageOpen} onOpenChange={setAddPackageOpen}>
                          <DialogTrigger asChild>
                            <Button variant="outline" size="sm" className="gap-2">
                              <Plus className="h-4 w-4" />
                              Add New Package
                            </Button>
                          </DialogTrigger>
                          <DialogContent className="sm:max-w-lg bg-background">
                            <DialogHeader>
                              <DialogTitle className="flex items-center gap-2">
                                <Package className="h-5 w-5" />
                                Add New Data Package to {config?.label}
                              </DialogTitle>
                              <DialogDescription>
                                Create a new data package with pricing for all tiers. At minimum, provide the Master tier price.
                              </DialogDescription>
                            </DialogHeader>
                            
                            <form onSubmit={(e) => { e.preventDefault(); handleAddPackage(); }}>
                              <div className="space-y-4 py-4">
                                {/* Package Size */}
                                <div className="space-y-2">
                                  <Label htmlFor="package-size">Package Size (GB)</Label>
                                  <Input
                                    id="package-size"
                                    type="number"
                                    step="0.5"
                                    min="0.5"
                                    placeholder="e.g., 100"
                                    value={newPackage.size}
                                    onChange={(e) => setNewPackage((p) => ({ ...p, size: e.target.value }))}
                                    className="bg-input"
                                  />
                                </div>
                                
                                {/* Tier Prices */}
                                <div className="space-y-3">
                                  <Label>Tier Pricing (GHS)</Label>
                                  <div className="grid grid-cols-2 gap-3">
                                    {USER_ROLES.map((tier) => (
                                      <div key={tier} className="space-y-1">
                                        <Label htmlFor={`price-${tier}`} className="text-xs text-muted-foreground">
                                          {ROLE_LABELS[tier]} {tier === "master" && <span className="text-destructive">*</span>}
                                        </Label>
                                        <Input
                                          id={`price-${tier}`}
                                          type="number"
                                          step="0.01"
                                          min="0"
                                          placeholder="0.00"
                                          value={newPackage.prices[tier] || ""}
                                          onChange={(e) => setNewPackage((p) => ({ 
                                            ...p, 
                                            prices: { ...p.prices, [tier]: e.target.value } 
                                          }))}
                                          className={cn(
                                            "bg-input",
                                            tier === "master" && "border-primary/50"
                                          )}
                                        />
                                      </div>
                                    ))}
                                  </div>
                                  <p className="text-xs text-muted-foreground">
                                    * Master price is required. Other tiers are optional.
                                  </p>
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
                                <Button
                                  type="submit"
                                  disabled={addPackageMutation.isPending}
                                >
                                  {addPackageMutation.isPending ? (
                                    <>
                                      <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                      Adding...
                                    </>
                                  ) : (
                                    <>
                                      <Plus className="h-4 w-4 mr-2" />
                                      Add Package
                                    </>
                                  )}
                                </Button>
                              </DialogFooter>
                            </form>
                          </DialogContent>
                        </Dialog>
                      </div>
                    )}
                  </AccordionContent>
                </AccordionItem>
              ))}
            </Accordion>
          )}
        </CardContent>
      </Card>

      {hasChanges && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-4 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-warning" />
          <p className="text-warning font-medium">
            You have unsaved changes. Click "Save All Changes" to apply them.
          </p>
        </div>
      )}
    </div>
  );
};

// AFA Registration Pricing with Tier-based Pricing and Stock Management
const AfaPricingSection = () => {
  const queryClient = useQueryClient();
  const [editedPrices, setEditedPrices] = useState<Record<string, string>>({});
  const [stockStatus, setStockStatus] = useState<Record<string, boolean>>({});
  const [showSuccess, setShowSuccess] = useState(false);

  // Fetch tier-based AFA pricing
  const { data: afaTierPricing, isLoading } = useQuery({
    queryKey: ["afa-tier-pricing"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("afa_tier_pricing")
        .select("*");
      if (error) throw error;
      return data;
    },
  });

  const saveMutation = useMutation({
    mutationFn: async (updates: { pricing_tier: string; price: number; is_active: boolean }[]) => {
      for (const update of updates) {
        const { error } = await supabase
          .from("afa_tier_pricing")
          .upsert({
            pricing_tier: update.pricing_tier,
            price: update.price,
            is_active: update.is_active,
          }, { onConflict: "pricing_tier" });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);
      toast({ title: "AFA tier pricing saved successfully" });
      queryClient.invalidateQueries({ queryKey: ["afa-tier-pricing"] });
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
    const updates: { pricing_tier: string; price: number; is_active: boolean }[] = [];
    
    // Collect price changes
    for (const tier of USER_ROLES) {
      const priceValue = editedPrices[tier];
      const stockValue = stockStatus[tier];
      const existingTierData = afaTierPricing?.find(t => t.pricing_tier === tier);
      
      const hasChange = priceValue !== undefined || stockValue !== undefined;
      if (hasChange) {
        const price = priceValue !== undefined ? parseFloat(priceValue) : (existingTierData?.price ?? 0);
        const isActive = stockValue !== undefined ? !stockValue : (existingTierData?.is_active !== false);
        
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
    const tierData = afaTierPricing?.find(t => t.pricing_tier === tier);
    return tierData ? String(tierData.price) : "";
  };

  const isOutOfStock = (tier: string) => {
    if (stockStatus[tier] !== undefined) return stockStatus[tier];
    const tierData = afaTierPricing?.find(t => t.pricing_tier === tier);
    return tierData?.is_active === false;
  };

  const hasChanges = Object.keys(editedPrices).length > 0 || Object.keys(stockStatus).length > 0;

  return (
    <div className="space-y-6">
      {showSuccess && (
        <div className="rounded-lg border border-success/30 bg-success/10 p-4 flex items-center gap-3">
          <CheckCircle className="h-5 w-5 text-success" />
          <p className="text-success font-medium">AFA tier pricing saved successfully.</p>
        </div>
      )}

      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">AFA Registration Pricing</h1>
          <p className="text-muted-foreground">
            Set tier-based prices and stock availability for AFA registration.
          </p>
        </div>
        <Button
          variant="glow"
          size="lg"
          onClick={handleSave}
          disabled={!hasChanges || saveMutation.isPending}
          className="w-full sm:w-auto"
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
        </Button>
      </div>

      <Card className="glass">
        <CardContent className="p-6">
          {isLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
            <Accordion type="multiple" defaultValue={USER_ROLES as unknown as string[]} className="space-y-4">
              {USER_ROLES.map((roleKey) => {
                const tierData = afaTierPricing?.find(t => t.pricing_tier === roleKey);
                const outOfStock = isOutOfStock(roleKey);
                
                return (
                  <AccordionItem key={roleKey} value={roleKey} className="border rounded-lg bg-muted/20">
                    <AccordionTrigger className="px-4 py-3 hover:no-underline">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-lg">{ROLE_LABELS[roleKey]}</span>
                        {outOfStock && <Badge variant="destructive">Out of Stock</Badge>}
                      </div>
                    </AccordionTrigger>
                    <AccordionContent className="px-4 pb-4">
                      <div className="overflow-x-auto">
                        <table className="w-full">
                          <thead>
                            <tr className="border-b border-border">
                              <th className="text-left py-2 px-3 font-medium text-muted-foreground">Product</th>
                              <th className="text-left py-2 px-3 font-medium text-muted-foreground">Price (GH₵)</th>
                              <th className="text-center py-2 px-3 font-medium text-muted-foreground">Out of Stock</th>
                            </tr>
                          </thead>
                          <tbody>
                            <tr className="border-b border-border/50">
                              <td className="py-3 px-3">
                                <div className="flex items-center gap-3">
                                  <div className="h-8 w-8 rounded-lg bg-primary flex items-center justify-center">
                                    <FileCheck className="h-4 w-4 text-primary-foreground" />
                                  </div>
                                  <span className="font-medium">AFA Registration</span>
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <Input
                                  type="number"
                                  step="0.01"
                                  min="0"
                                  value={getTierPrice(roleKey)}
                                  onChange={(e) => setEditedPrices((p) => ({ ...p, [roleKey]: e.target.value }))}
                                  className="w-28 bg-input"
                                  placeholder="0.00"
                                  disabled={outOfStock}
                                />
                              </td>
                              <td className="py-3 px-3 text-center">
                                <Switch
                                  checked={outOfStock}
                                  onCheckedChange={(checked) => setStockStatus((p) => ({ ...p, [roleKey]: checked }))}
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
        </CardContent>
      </Card>

      {hasChanges && (
        <div className="rounded-lg border border-warning/30 bg-warning/10 p-4 flex items-center gap-3">
          <AlertTriangle className="h-5 w-5 text-warning" />
          <p className="text-warning font-medium">
            You have unsaved changes. Click "Save Changes" to apply them.
          </p>
        </div>
      )}
    </div>
  );
};

// Main Export with Tabs
const DataPackagesPricingPage = () => {
  const { role } = useAuth();
  const isSuperAdmin = role === "super_admin";

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="glass max-w-md">
          <CardContent className="pt-6 text-center">
            <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">Access Denied</h2>
            <p className="text-muted-foreground">
              Only Super Admins can access pricing settings.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      <Tabs defaultValue="data-packages" className="w-full">
        <TabsList className="grid w-full max-w-md grid-cols-2">
          <TabsTrigger value="data-packages">Data Packages</TabsTrigger>
          <TabsTrigger value="afa-registration">AFA Registration</TabsTrigger>
        </TabsList>
        <TabsContent value="data-packages" className="mt-6">
          <DataPackagesPricing />
        </TabsContent>
        <TabsContent value="afa-registration" className="mt-6">
          <AfaPricingSection />
        </TabsContent>
      </Tabs>
    </div>
  );
};

export default DataPackagesPricingPage;
