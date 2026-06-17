import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { DollarSign, TrendingUp, User, Building2, Eye } from "lucide-react";

type ViewerRole = "super_admin" | "admin" | "agent";

interface StorefrontCommissionBreakdownProps {
  order: {
    id: string;
    amount: number;
    source?: string;
    reference: string | null;
    user_id: string;
    plan_id: string | null;
  };
  /** Role of the user viewing this breakdown - affects which cost tier is shown */
  viewerRole?: ViewerRole;
}

interface CommissionData {
  storefrontPrice: number;
  costPrice: number;
  commission: number;
  ownerName: string | null;
  ownerTier: string | null;
  ownerRole: string | null;
  networkName: string | null;
  sizeGb: number | null;
  // For super admin view, also show admin tier cost
  adminTierCost: number | null;
  // Labels based on context
  costLabel: string;
  profitLabel: string;
  ownerLabel: string;
}

export function StorefrontCommissionBreakdown({ order, viewerRole = "admin" }: StorefrontCommissionBreakdownProps) {
  // Only show for storefront orders
  if (order.source !== "storefront") {
    return null;
  }

  const { data: commissionData, isLoading } = useQuery({
    queryKey: ["storefront-commission-breakdown", order.id, order.reference, viewerRole],
    queryFn: async (): Promise<CommissionData | null> => {
      // First, try to get storefront order details using maybeSingle to avoid 406 errors
      let storefrontOrder = null;
      let storefrontPrice = order.amount; // Default fallback
      
      if (order.reference) {
        const { data, error } = await supabase
          .from("storefront_orders")
          .select("amount, product_details, agent_id")
          .eq("payment_reference", order.reference)
          .maybeSingle();
        
        if (data && !error) {
          storefrontOrder = data;
          storefrontPrice = data.amount; // This is the customer's price
        } else {
          // Try to extract the storefront price from the reference
          // Format: order_STOREFRONT_DATA_{agentId}_{phone}_{bundleMB}_{price}_{network}_{payer}_{ref}
          const refParts = order.reference?.split("_");
          if (refParts && refParts.length >= 7) {
            const extractedPrice = parseFloat(refParts[6]);
            if (!isNaN(extractedPrice) && extractedPrice > 0) {
              storefrontPrice = extractedPrice;
            }
          }
        }
      }

      // Get the order owner's profile (agent or admin who owns the storefront)
      const { data: ownerProfile } = await supabase
        .from("profiles")
        .select("full_name, email, pricing_tier, role, parent_id")
        .eq("id", order.user_id)
        .single();

      const ownerRole = ownerProfile?.role || "agent";
      const isAdminStorefront = ownerRole === "admin" || ownerRole === "super_admin";

      // Get plan details
      let networkName: string | null = null;
      let sizeGb: number | null = null;
      let agentCostPrice = order.amount;
      let adminTierCost: number | null = null;

      if (order.plan_id) {
        const { data: planData } = await supabase
          .from("data_plans")
          .select("size_gb, base_price, networks(name)")
          .eq("id", order.plan_id)
          .single();

        if (planData) {
          sizeGb = planData.size_gb;
          networkName = (planData.networks as any)?.name || null;

          if (isAdminStorefront) {
            // For admin-owned storefronts, get admin's tier pricing
            if (ownerProfile?.pricing_tier) {
              const { data: tierPricing } = await supabase
                .from("data_plan_tier_pricing")
                .select("price")
                .eq("plan_id", order.plan_id)
                .eq("pricing_tier", ownerProfile.pricing_tier)
                .maybeSingle();
              
              if (tierPricing?.price) {
                agentCostPrice = tierPricing.price;
                adminTierCost = tierPricing.price;
              }
            }
          } else {
            // For agent-owned storefronts, we need both:
            // 1. Agent's cost (from agent_pricing table - what agent pays admin)
            // 2. Admin's cost (from data_plan_tier_pricing - what admin pays super admin)
            
            // Get agent pricing (what agent pays to admin)
            if (ownerProfile?.parent_id && ownerProfile?.pricing_tier) {
              const { data: agentPricing } = await supabase
                .from("agent_pricing")
                .select("agent_price")
                .eq("admin_id", ownerProfile.parent_id)
                .eq("plan_id", order.plan_id)
                .eq("pricing_tier", ownerProfile.pricing_tier)
                .maybeSingle();
              
              if (agentPricing?.agent_price) {
                agentCostPrice = agentPricing.agent_price;
              }
            }

            // Get admin tier cost (what admin pays to super admin) for super admin view
            if (ownerProfile?.parent_id) {
              const { data: parentProfile } = await supabase
                .from("profiles")
                .select("pricing_tier")
                .eq("id", ownerProfile.parent_id)
                .single();

              if (parentProfile?.pricing_tier) {
                const { data: adminPricing } = await supabase
                  .from("data_plan_tier_pricing")
                  .select("price")
                  .eq("plan_id", order.plan_id)
                  .eq("pricing_tier", parentProfile.pricing_tier)
                  .maybeSingle();
                
                if (adminPricing?.price) {
                  adminTierCost = adminPricing.price;
                }
              }
            }
          }
        }
      }

      // If we have storefront order, try to extract details from product_details
      if (storefrontOrder?.product_details) {
        const products = storefrontOrder.product_details as any[];
        if (products.length > 0) {
          const firstProduct = products[0];
          if (firstProduct.details) {
            networkName = networkName || firstProduct.details.networkName;
            sizeGb = sizeGb || firstProduct.details.sizeGb;
          }
        }
      }

      // Determine cost and labels based on viewer role and order context
      let costPrice: number;
      let costLabel: string;
      let profitLabel: string;
      let ownerLabel: string;

      if (viewerRole === "super_admin") {
        // Super Admin sees admin tier cost for profit accuracy
        costPrice = adminTierCost ?? agentCostPrice;
        costLabel = isAdminStorefront ? "Admin Tier Cost" : "Admin Tier Cost";
        profitLabel = "Platform Profit";
        ownerLabel = isAdminStorefront ? "Admin" : "Agent (via Admin)";
      } else {
        // Admin/Agent sees agent tier cost
        costPrice = agentCostPrice;
        costLabel = isAdminStorefront ? "Admin Cost" : "Agent Cost";
        profitLabel = isAdminStorefront ? "Admin Profit" : "Agent Profit";
        ownerLabel = isAdminStorefront ? "Admin" : "Agent";
      }

      const commission = storefrontPrice - costPrice;

      return {
        storefrontPrice,
        costPrice,
        commission,
        ownerName: ownerProfile?.full_name || ownerProfile?.email || null,
        ownerTier: ownerProfile?.pricing_tier || null,
        ownerRole,
        networkName,
        sizeGb,
        adminTierCost,
        costLabel,
        profitLabel,
        ownerLabel,
      };
    },
    enabled: order.source === "storefront",
  });

  if (isLoading) {
    return (
      <Card className="border-dashed border-primary/30 bg-primary/5">
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium flex items-center gap-2">
            <DollarSign className="h-4 w-4 text-primary" />
            Commission Breakdown
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-3/4" />
          <Skeleton className="h-4 w-1/2" />
        </CardContent>
      </Card>
    );
  }

  if (!commissionData) {
    return null;
  }

  const commissionPercent = commissionData.storefrontPrice > 0
    ? ((commissionData.commission / commissionData.storefrontPrice) * 100).toFixed(1)
    : "0";

  const viewerBadgeLabel = viewerRole === "super_admin" ? "Platform View" : "Vendor View";
  const viewerBadgeColor = viewerRole === "super_admin" 
    ? "bg-amber-500/10 text-amber-600 border-amber-500/20" 
    : "bg-blue-500/10 text-blue-600 border-blue-500/20";

  return (
    <Card className="border-dashed border-primary/30 bg-primary/5">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <DollarSign className="h-4 w-4 text-primary" />
          Storefront Commission Breakdown
          <Badge variant="outline" className={`ml-1 text-xs ${viewerBadgeColor}`}>
            <Eye className="h-3 w-3 mr-1" />
            {viewerBadgeLabel}
          </Badge>
          <Badge variant="outline" className="ml-auto text-xs bg-green-500/10 text-green-600 border-green-500/20">
            <TrendingUp className="h-3 w-3 mr-1" />
            {commissionPercent}% margin
          </Badge>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {/* Owner Info */}
        {commissionData.ownerName && (
          <div className="flex items-center gap-2 text-sm">
            <User className="h-4 w-4 text-muted-foreground" />
            <span className="text-muted-foreground">{commissionData.ownerLabel}:</span>
            <span className="font-medium">{commissionData.ownerName}</span>
            {commissionData.ownerTier && (
              <Badge variant="secondary" className="text-xs capitalize">
                {commissionData.ownerTier}
              </Badge>
            )}
          </div>
        )}

        {/* Price Breakdown Grid */}
        <div className="grid grid-cols-3 gap-3">
          {/* Customer Paid */}
          <div className="rounded-lg bg-background p-3 border">
            <p className="text-xs text-muted-foreground mb-1">Customer Paid</p>
            <p className="text-lg font-semibold text-foreground">
              GH₵ {commissionData.storefrontPrice.toFixed(2)}
            </p>
          </div>

          {/* Cost Price (role-aware) */}
          <div className="rounded-lg bg-background p-3 border">
            <p className="text-xs text-muted-foreground mb-1">{commissionData.costLabel}</p>
            <p className="text-lg font-semibold text-muted-foreground">
              GH₵ {commissionData.costPrice.toFixed(2)}
            </p>
          </div>

          {/* Profit (role-aware) */}
          <div className="rounded-lg bg-green-500/10 p-3 border border-green-500/20">
            <p className="text-xs text-green-600 mb-1">{commissionData.profitLabel}</p>
            <p className="text-lg font-semibold text-green-600">
              GH₵ {commissionData.commission.toFixed(2)}
            </p>
          </div>
        </div>

        {/* Product Info */}
        {(commissionData.networkName || commissionData.sizeGb) && (
          <div className="flex items-center gap-2 text-xs text-muted-foreground pt-2 border-t">
            <Building2 className="h-3 w-3" />
            <span>
              {commissionData.sizeGb && `${commissionData.sizeGb}GB`}
              {commissionData.networkName && ` ${commissionData.networkName}`}
            </span>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
