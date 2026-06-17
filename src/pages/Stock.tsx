import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { Package, AlertTriangle, CheckCircle, Lock } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSuperAdminStock, isNetworkOutOfStockBySuperAdmin } from "@/hooks/useSuperAdminStock";

interface Network {
  id: string;
  name: string;
  is_active: boolean;
}

interface StockSetting {
  id: string;
  admin_id: string;
  network_id: string;
  is_out_of_stock: boolean;
}

export default function Stock() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();
  
  // Admin's pricing tier for Super Admin stock check
  const adminTier = profile?.pricing_tier || "customer";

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
  
  // Fetch data plans to get plan IDs for each network
  const { data: dataPlans } = useQuery({
    queryKey: ["all-data-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plans")
        .select("id, network_id")
        .eq("is_active", true);
      if (error) throw error;
      return data;
    },
  });

  const { data: stockSettings } = useQuery({
    queryKey: ["stock-settings", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_stock_settings")
        .select("*")
        .eq("admin_id", user?.id);
      if (error) throw error;
      return data as StockSetting[];
    },
    enabled: !!user?.id,
  });
  
  // Fetch Super Admin stock status
  const { data: superAdminStock } = useSuperAdminStock(adminTier);
  
  // Check if a network is out of stock at Super Admin level
  const isNetworkSuperAdminOutOfStock = (networkId: string) => {
    if (!superAdminStock || !dataPlans) return false;
    const networkPlanIds = dataPlans.filter((p) => p.network_id === networkId).map((p) => p.id);
    return isNetworkOutOfStockBySuperAdmin(superAdminStock, networkPlanIds, adminTier);
  };

  const toggleMutation = useMutation({
    mutationFn: async ({
      networkId,
      isOutOfStock,
    }: {
      networkId: string;
      isOutOfStock: boolean;
    }) => {
      const { error } = await supabase
        .from("admin_stock_settings")
        .upsert(
          {
            admin_id: user?.id,
            network_id: networkId,
            is_out_of_stock: isOutOfStock,
          },
          { onConflict: "admin_id,network_id" }
        );
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Stock setting updated" });
      queryClient.invalidateQueries({ queryKey: ["stock-settings"] });
    },
    onError: (error) => {
      toast({
        title: "Error updating stock",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const getNetworkColor = (name: string) => {
    const lower = name.toLowerCase();
    if (lower.includes("mtn")) return "bg-mtn";
    if (lower.includes("telecel")) return "bg-telecel";
    if (lower.includes("airtel")) return "bg-airteltigo";
    return "bg-primary";
  };

  const isOutOfStock = (networkId: string) => {
    const setting = stockSettings?.find((s) => s.network_id === networkId);
    return setting?.is_out_of_stock ?? false;
  };

  return (
    <div className="space-y-6 sm:space-y-8 animate-fade-in">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Stock Settings</h1>
        <p className="text-sm sm:text-base text-muted-foreground">
          Control network availability for your agents
        </p>
      </div>

      {/* Info Card */}
      <div className="glass rounded-xl p-4 sm:p-6 border-l-4 border-primary">
        <div className="flex items-start gap-4">
          <Package className="h-6 w-6 text-primary mt-0.5" />
          <div>
            <h3 className="font-medium text-foreground">
              Per-Admin Stock Control
            </h3>
            <p className="text-sm text-muted-foreground mt-1">
              These settings only affect your agents. If a network is globally
              disabled by the Super Admin, it will be unavailable regardless of
              your settings.
            </p>
          </div>
        </div>
      </div>

      {/* Network Grid */}
      <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
        {networks?.map((network) => {
          const outOfStock = isOutOfStock(network.id);
          const globallyDisabled = !network.is_active;
          const superAdminOutOfStock = isNetworkSuperAdminOutOfStock(network.id);
          const effectivelyOutOfStock = outOfStock || superAdminOutOfStock;

          return (
            <div
              key={network.id}
              className={cn(
                "glass rounded-xl p-4 sm:p-6 transition-all",
                (globallyDisabled || superAdminOutOfStock) && "opacity-60",
                effectivelyOutOfStock && !globallyDisabled && "border-destructive/30"
              )}
            >
              <div className="flex items-center justify-between mb-4">
                <div className="flex items-center gap-3">
                  <div
                    className={cn(
                      "h-12 w-12 rounded-xl flex items-center justify-center text-primary-foreground font-bold",
                      getNetworkColor(network.name)
                    )}
                  >
                    {network.name.slice(0, 2).toUpperCase()}
                  </div>
                  <div>
                    <p className="font-medium text-foreground">{network.name}</p>
                    {globallyDisabled && (
                      <p className="text-xs text-destructive">
                        Globally disabled
                      </p>
                    )}
                    {superAdminOutOfStock && !globallyDisabled && (
                      <p className="text-xs text-destructive flex items-center gap-1">
                        <Lock className="h-3 w-3" />
                        System out of stock
                      </p>
                    )}
                  </div>
                </div>
                {!globallyDisabled && (
                  <div
                    className={cn(
                      "h-8 w-8 rounded-full flex items-center justify-center",
                      effectivelyOutOfStock
                        ? "bg-destructive/10 text-destructive"
                        : "bg-success/10 text-success"
                    )}
                  >
                    {effectivelyOutOfStock ? (
                      superAdminOutOfStock ? (
                        <Lock className="h-4 w-4" />
                      ) : (
                        <AlertTriangle className="h-4 w-4" />
                      )
                    ) : (
                      <CheckCircle className="h-4 w-4" />
                    )}
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between pt-4 border-t border-border">
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {superAdminOutOfStock 
                      ? "Out of Stock (System)" 
                      : outOfStock 
                        ? "Out of Stock" 
                        : "In Stock"}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {superAdminOutOfStock 
                      ? "Controlled by Super Admin" 
                      : "For your agents only"}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {superAdminOutOfStock && (
                    <Badge variant="outline" className="text-xs">System</Badge>
                  )}
                  <Switch
                    checked={!outOfStock && !superAdminOutOfStock}
                    onCheckedChange={(checked) =>
                      toggleMutation.mutate({
                        networkId: network.id,
                        isOutOfStock: !checked,
                      })
                    }
                    disabled={globallyDisabled || superAdminOutOfStock}
                  />
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {(!networks || networks.length === 0) && (
        <div className="glass rounded-xl p-12 text-center">
          <Package className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <p className="text-muted-foreground">
            No networks available. Contact the Super Admin to add networks.
          </p>
        </div>
      )}
    </div>
  );
}
