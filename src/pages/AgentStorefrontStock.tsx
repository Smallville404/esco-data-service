import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Package, AlertTriangle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import mtnLogo from "@/assets/networks/mtn.svg";
import telecelLogo from "@/assets/networks/telecel.svg";
import atLogo from "@/assets/networks/at.svg";
import { useSuperAdminStock, isNetworkOutOfStockBySuperAdmin, useSuperAdminAfaStock, isAfaOutOfStockBySuperAdmin } from "@/hooks/useSuperAdminStock";

const getNetworkLogo = (name: string) => {
  const normalized = name.toLowerCase();
  if (normalized.includes("telecel")) return telecelLogo;
  if (normalized.includes("airtel") || normalized.includes("tigo") || normalized.includes("at")) {
    return atLogo;
  }
  return mtnLogo;
};

export default function AgentStorefrontStock() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();

  const { data: networks } = useQuery({
    queryKey: ["networks"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("networks")
        .select("*")
        .eq("is_active", true);
      if (error) throw error;
      return data;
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
    queryKey: ["agent-store-stock", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_store_stock")
        .select("*")
        .eq("agent_id", user?.id);
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const { data: agentAfaPricing } = useQuery({
    queryKey: ["agent-afa-pricing", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_afa_pricing")
        .select("*")
        .eq("agent_id", user?.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });
  
  // Fetch Super Admin stock status - use 'customer' tier as that's what storefront customers see
  const { data: superAdminStock } = useSuperAdminStock("customer");
  const { data: superAdminAfaStock } = useSuperAdminAfaStock("customer");
  
  // Check if AFA is out of stock at Super Admin level
  const isAfaSuperAdminOutOfStock = isAfaOutOfStockBySuperAdmin(superAdminAfaStock, "customer");
  
  // Check if a network is out of stock at Super Admin level
  const isNetworkSuperAdminOutOfStock = (networkId: string) => {
    if (!superAdminStock || !dataPlans) return false;
    const networkPlanIds = dataPlans.filter((p) => p.network_id === networkId).map((p) => p.id);
    return isNetworkOutOfStockBySuperAdmin(superAdminStock, networkPlanIds, "customer");
  };

  const toggleAfaMutation = useMutation({
    mutationFn: async (isActive: boolean) => {
      if (!agentAfaPricing?.id) return;
      const { error } = await supabase
        .from("agent_afa_pricing")
        .update({ is_active: isActive })
        .eq("id", agentAfaPricing.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agent-afa-pricing"] });
    },
  });

  const toggleStockMutation = useMutation({
    mutationFn: async ({ networkId, isOutOfStock }: { networkId: string; isOutOfStock: boolean }) => {
      const existing = stockSettings?.find((s) => s.network_id === networkId);
      if (existing) {
        const { error } = await supabase
          .from("agent_store_stock")
          .update({ is_out_of_stock: isOutOfStock })
          .eq("id", existing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase.from("agent_store_stock").insert({
          agent_id: user?.id,
          network_id: networkId,
          is_out_of_stock: isOutOfStock,
        });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["agent-store-stock"] });
    },
  });

  const isOutOfStock = (networkId: string) => {
    return stockSettings?.some((s) => s.network_id === networkId && s.is_out_of_stock);
  };
  
  // Check if any Super Admin overrides are active
  const hasSuperAdminOverrides = isAfaSuperAdminOutOfStock || 
    networks?.some((n) => isNetworkSuperAdminOutOfStock(n.id));

  return (
    <div className="space-y-6 animate-fade-in">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Stock Availability</h1>
        <p className="text-muted-foreground">
          Mark networks as out of stock when you can't fulfill orders.
        </p>
      </div>

      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="h-5 w-5 text-primary" />
            Network Stock
          </CardTitle>
          <CardDescription>Toggle availability for each network.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasSuperAdminOverrides && (
            <Alert className="mb-4">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                Some items are marked out of stock by the system administrator and cannot be changed.
              </AlertDescription>
            </Alert>
          )}
          {[
            {
              id: "afa",
              name: "AFA Registration",
              logo: mtnLogo,
              isActive: agentAfaPricing?.is_active !== false && !isAfaSuperAdminOutOfStock,
              isDisabled: !agentAfaPricing || isAfaSuperAdminOutOfStock,
              statusText: isAfaSuperAdminOutOfStock 
                ? "Out of Stock (System)" 
                : agentAfaPricing?.is_active === false 
                  ? "Out of Stock" 
                  : "In Stock",
              isSuperAdminOverride: isAfaSuperAdminOutOfStock,
            },
            ...(networks || []).map((network) => {
              const superAdminOutOfStock = isNetworkSuperAdminOutOfStock(network.id);
              return {
                id: network.id,
                name: network.name,
                logo: getNetworkLogo(network.name),
                isActive: !isOutOfStock(network.id) && !superAdminOutOfStock,
                isDisabled: superAdminOutOfStock,
                statusText: superAdminOutOfStock 
                  ? "Out of Stock (System)" 
                  : isOutOfStock(network.id) 
                    ? "Out of Stock" 
                    : "In Stock",
                isSuperAdminOverride: superAdminOutOfStock,
              };
            }),
          ].map((item) => (
            <div
              key={item.id}
              className="flex items-center justify-between gap-3 rounded-lg bg-muted p-4"
            >
              <div className="flex items-center gap-3">
                <img src={item.logo} alt={item.name} className="h-8 w-8" />
                <div>
                  <span className="font-medium">{item.name}</span>
                  {item.id === "afa" && agentAfaPricing ? (
                    <p className="text-xs text-muted-foreground">
                      Price: GHS {Number(agentAfaPricing.price).toFixed(2)}
                    </p>
                  ) : null}
                  {item.id === "afa" && !agentAfaPricing ? (
                    <p className="text-xs text-muted-foreground">
                      Set pricing to enable AFA stock control.
                    </p>
                  ) : null}
                  {item.isSuperAdminOverride && (
                    <p className="text-xs text-destructive">
                      Controlled by system administrator
                    </p>
                  )}
                </div>
              </div>
              <div className="flex items-center gap-3">
                <span
                  className={
                    item.isActive ? "text-sm text-green-500" : "text-sm text-destructive"
                  }
                >
                  {item.statusText}
                </span>
                {item.isSuperAdminOverride && (
                  <Badge variant="outline" className="text-xs">System</Badge>
                )}
                <Switch
                  checked={item.isActive}
                  disabled={item.isDisabled}
                  onCheckedChange={(checked) => {
                    if (item.id === "afa") {
                      toggleAfaMutation.mutate(checked);
                      return;
                    }
                    toggleStockMutation.mutate({
                      networkId: item.id,
                      isOutOfStock: !checked,
                    });
                  }}
                />
              </div>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  );
}
