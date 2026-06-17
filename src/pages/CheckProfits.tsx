import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { format, subDays, startOfDay, endOfDay } from "date-fns";
import { Calendar, RefreshCw, Download, Filter, LineChart } from "lucide-react";
import * as XLSX from "xlsx";
import { cn } from "@/lib/utils";
import { ProfitCharts } from "@/components/profits/ProfitCharts";
import { ProfitSummaryCards } from "@/components/profits/ProfitSummaryCards";
import { ProviderCostEditor } from "@/components/profits/ProviderCostEditor";

type DatePreset = "today" | "yesterday" | "last3days" | "last7days" | "custom";

interface Network {
  id: string;
  name: string;
}

interface ProviderCost {
  id: string;
  network_id: string;
  size_gb: number;
  provider_cost: number;
  notes: string | null;
}

interface OrderData {
  id: string;
  amount: number;
  size_gb: number;
  network_id: string;
  network_name: string;
  created_at: string;
  source: string;
  phone_number?: string;
}

export default function CheckProfits() {
  const [selectedNetwork, setSelectedNetwork] = useState<string>("all");
  const [datePreset, setDatePreset] = useState<DatePreset>("today");
  const [customStartDate, setCustomStartDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));
  const [customEndDate, setCustomEndDate] = useState<string>(format(new Date(), "yyyy-MM-dd"));
  const [activeTab, setActiveTab] = useState<string>("overview");
  
  const queryClient = useQueryClient();

  // Calculate date range based on preset
  const dateRange = useMemo(() => {
    const now = new Date();
    let start: Date, end: Date;
    
    switch (datePreset) {
      case "today":
        start = startOfDay(now);
        end = endOfDay(now);
        break;
      case "yesterday":
        start = startOfDay(subDays(now, 1));
        end = endOfDay(subDays(now, 1));
        break;
      case "last3days":
        start = startOfDay(subDays(now, 2));
        end = endOfDay(now);
        break;
      case "last7days":
        start = startOfDay(subDays(now, 6));
        end = endOfDay(now);
        break;
      case "custom":
        start = startOfDay(new Date(customStartDate));
        end = endOfDay(new Date(customEndDate));
        break;
      default:
        start = startOfDay(now);
        end = endOfDay(now);
    }
    
    return { start, end };
  }, [datePreset, customStartDate, customEndDate]);

  // Fetch networks
  const { data: networks = [] } = useQuery({
    queryKey: ["networks"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("networks")
        .select("id, name")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data as Network[];
    },
  });

  // Fetch provider costs
  const { data: providerCosts = [], isLoading: loadingCosts } = useQuery({
    queryKey: ["provider-costs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("provider_costs")
        .select("*")
        .order("network_id")
        .order("size_gb");
      if (error) throw error;
      return data as ProviderCost[];
    },
  });

  // Fetch all data plans for cost management
  const { data: dataPlans = [] } = useQuery({
    queryKey: ["data-plans-for-costs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plans")
        .select("id, network_id, size_gb, base_price, networks(name)")
        .eq("is_active", true)
        .order("network_id")
        .order("size_gb");
      if (error) throw error;
      return data;
    },
  });

  // Fetch admin tier pricing for profit calculation (moved up for dependency)
  const { data: adminTierPricing = [] } = useQuery({
    queryKey: ["admin-tier-pricing"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plan_tier_pricing")
        .select("plan_id, pricing_tier, price");
      if (error) throw error;
      return data;
    },
  });

  // Create admin tier pricing lookup
  const adminTierPricingLookup = useMemo(() => {
    const lookup: Record<string, number> = {};
    adminTierPricing.forEach((p: any) => {
      lookup[`${p.plan_id}-${p.pricing_tier}`] = Number(p.price);
    });
    return lookup;
  }, [adminTierPricing]);

  // Fetch transactions with user info to resolve admin tier cost
  const { data: transactions = [], isLoading: loadingTransactions } = useQuery({
    queryKey: ["profit-transactions", dateRange.start, dateRange.end, selectedNetwork, adminTierPricingLookup],
    queryFn: async () => {
      // Fetch ALL transactions using pagination to overcome the 1000 row limit
      const pageSize = 1000;
      let allData: any[] = [];
      let page = 0;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("transactions")
          .select(`
            id,
            amount,
            created_at,
            plan_id,
            source,
            phone_number,
            user_id,
            data_plans!inner(
              size_gb,
              network_id,
              networks(name)
            )
          `)
          .gte("created_at", dateRange.start.toISOString())
          .lte("created_at", dateRange.end.toISOString())
          .eq("status", "completed")
          .eq("type", "purchase")
          .order("created_at", { ascending: false })
          .range(page * pageSize, (page + 1) * pageSize - 1);

        if (error) throw error;

        if (data && data.length > 0) {
          allData = [...allData, ...data];
          if (data.length < pageSize) {
            hasMore = false;
          } else {
            page++;
          }
        } else {
          hasMore = false;
        }
      }

      // Get unique user IDs to fetch their roles and parent info
      const userIds = [...new Set(allData.map((t: any) => t.user_id).filter(Boolean))];
      
      let userInfoMap: Record<string, { role: string; pricing_tier: string; parent_id: string | null }> = {};
      let adminTiers: Record<string, string> = {};

      if (userIds.length > 0) {
        const { data: users } = await supabase
          .from("profiles")
          .select("id, role, pricing_tier, parent_id")
          .in("id", userIds);
        
        const parentIds = [...new Set(
          (users || []).filter((u: any) => u.parent_id).map((u: any) => u.parent_id)
        )];

        // Fetch parent admin pricing tiers
        if (parentIds.length > 0) {
          const { data: admins } = await supabase
            .from("profiles")
            .select("id, pricing_tier")
            .in("id", parentIds);
          
          (admins || []).forEach((admin: any) => {
            adminTiers[admin.id] = admin.pricing_tier || "master";
          });
        }

        (users || []).forEach((user: any) => {
          userInfoMap[user.id] = {
            role: user.role,
            pricing_tier: user.pricing_tier || "master",
            parent_id: user.parent_id,
          };
        });
      }

      return allData.map((t: any) => {
        const planId = t.plan_id;
        const userInfo = userInfoMap[t.user_id];
        
        // Resolve admin tier cost
        let adminTierCost = 0;
        if (userInfo) {
          if (userInfo.role === "admin" || !userInfo.parent_id) {
            // User is admin - use their tier cost
            adminTierCost = adminTierPricingLookup[`${planId}-${userInfo.pricing_tier}`] || 0;
          } else {
            // User has parent admin - use parent's tier cost
            const parentTier = adminTiers[userInfo.parent_id] || "master";
            adminTierCost = adminTierPricingLookup[`${planId}-${parentTier}`] || 0;
          }
        }

        // Fallback to transaction amount if no tier cost found
        const amountForProfit = adminTierCost > 0 ? adminTierCost : Number(t.amount);

        return {
          id: t.id,
          amount: amountForProfit, // Admin tier cost for profit calculation
          size_gb: Number(t.data_plans?.size_gb || 0),
          network_id: t.data_plans?.network_id || "",
          network_name: t.data_plans?.networks?.name || "Unknown",
          created_at: t.created_at,
          source: t.source || "internal",
          phone_number: t.phone_number || "",
        };
      }) as OrderData[];
    },
    enabled: Object.keys(adminTierPricingLookup).length > 0,
  });

  // Fetch storefront orders with agent/admin info for proper cost resolution
  const { data: storefrontOrders = [], isLoading: loadingStorefront } = useQuery({
    queryKey: ["profit-storefront", dateRange.start, dateRange.end, networks, adminTierPricingLookup],
    queryFn: async () => {
      // Fetch ALL storefront orders using pagination to overcome the 1000 row limit
      const pageSize = 1000;
      let allOrders: any[] = [];
      let page = 0;
      let hasMore = true;

      while (hasMore) {
        const { data: orders, error } = await supabase
          .from("storefront_orders")
          .select(`
            *,
            agent:agent_id(
              id,
              role,
              pricing_tier,
              parent_id
            )
          `)
          .gte("created_at", dateRange.start.toISOString())
          .lte("created_at", dateRange.end.toISOString())
          .eq("status", "completed")
          .order("created_at", { ascending: false })
          .range(page * pageSize, (page + 1) * pageSize - 1);

        if (error) throw error;

        if (orders && orders.length > 0) {
          allOrders = [...allOrders, ...orders];
          if (orders.length < pageSize) {
            hasMore = false;
          } else {
            page++;
          }
        } else {
          hasMore = false;
        }
      }

      // Get unique parent admin IDs to fetch their pricing tiers
      const parentAdminIds = [...new Set(
        allOrders
          .filter((o: any) => o.agent?.parent_id)
          .map((o: any) => o.agent.parent_id)
      )];

      // Fetch parent admin pricing tiers
      let adminTiers: Record<string, string> = {};
      if (parentAdminIds.length > 0) {
        const { data: admins } = await supabase
          .from("profiles")
          .select("id, pricing_tier")
          .in("id", parentAdminIds);
        
        (admins || []).forEach((admin: any) => {
          adminTiers[admin.id] = admin.pricing_tier || "master";
        });
      }

      return allOrders.map((order: any) => {
        // product_details is an array of items, get the first data_bundle item
        const productArray = Array.isArray(order.product_details) ? order.product_details : [];
        const bundleItem = productArray.find((item: any) => item.type === 'data_bundle') || productArray[0] || {};
        const details = bundleItem.details || {};
        
        // Extract data with proper field mapping
        const sizeGb = Number(details.sizeGb || details.size_gb || bundleItem.size_gb || 0);
        const networkName = details.networkName || details.network_name || bundleItem.network || "Unknown";
        const planId = details.planId || details.plan_id || bundleItem.plan_id || "";
        const phoneNumber = details.phoneNumber || order.customer_phone || "";
        
        // Map network name to network ID
        let networkId = "";
        const networkNameLower = networkName.toLowerCase().trim();
        if (networkNameLower.includes("mtn")) {
          networkId = networks.find(n => n.name.toLowerCase().includes("mtn"))?.id || "";
        } else if (networkNameLower.includes("telecel")) {
          networkId = networks.find(n => n.name.toLowerCase().includes("telecel"))?.id || "";
        } else if (networkNameLower.includes("ishare") || networkNameLower.includes("at")) {
          networkId = networks.find(n => n.name.toLowerCase().includes("ishare"))?.id || "";
        } else if (networkNameLower.includes("bigtime")) {
          networkId = networks.find(n => n.name.toLowerCase().includes("bigtime"))?.id || "";
        }

        // Resolve admin tier cost for Super Admin profit calculation
        // If agent has a parent (admin), use the admin's tier cost
        // If agent IS an admin (no parent), use the agent's own tier cost
        let adminTierCost = 0;
        const agentRole = order.agent?.role;
        const agentParentId = order.agent?.parent_id;
        
        if (agentRole === "admin" || !agentParentId) {
          // Agent is admin themselves - use their tier cost
          const agentTier = order.agent?.pricing_tier || "master";
          adminTierCost = adminTierPricingLookup[`${planId}-${agentTier}`] || 0;
        } else {
          // Agent has a parent admin - use parent admin's tier cost
          const parentTier = adminTiers[agentParentId] || "master";
          adminTierCost = adminTierPricingLookup[`${planId}-${parentTier}`] || 0;
        }

        // Fallback to customer sale price if we couldn't resolve admin cost
        const amountForProfit = adminTierCost > 0 ? adminTierCost : Number(order.amount);
        
        return {
          id: order.id,
          amount: amountForProfit, // Admin tier cost (what Super Admin receives)
          size_gb: sizeGb,
          network_id: networkId,
          network_name: networkName,
          created_at: order.created_at,
          source: "storefront",
          phone_number: phoneNumber,
        };
      }) as OrderData[];
    },
    enabled: networks.length > 0 && Object.keys(adminTierPricingLookup).length > 0,
  });

  // Fetch AFA orders
  const { data: afaOrders = [], isLoading: loadingAfa } = useQuery({
    queryKey: ["profit-afa", dateRange.start, dateRange.end],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("afa_orders")
        .select("*")
        .gte("created_at", dateRange.start.toISOString())
        .lte("created_at", dateRange.end.toISOString())
        .eq("status", "completed");

      if (error) throw error;

      return (data || []).map((order: any) => ({
        id: order.id,
        amount: Number(order.amount),
        size_gb: 0, // AFA orders don't have size_gb
        network_id: "afa",
        network_name: "AFA Registration",
        created_at: order.created_at,
        source: "afa",
      })) as OrderData[];
    },
  });

  // Combine all orders
  const allOrders = useMemo(() => {
    const combined = [...transactions, ...storefrontOrders, ...afaOrders];
    
    if (selectedNetwork === "all") return combined;
    if (selectedNetwork === "afa") return combined.filter(o => o.source === "afa");
    
    return combined.filter(o => o.network_id === selectedNetwork);
  }, [transactions, storefrontOrders, afaOrders, selectedNetwork]);

  // Create cost lookup map
  const costLookup = useMemo(() => {
    const lookup: Record<string, number> = {};
    providerCosts.forEach((cost) => {
      const key = `${cost.network_id}-${cost.size_gb}`;
      lookup[key] = Number(cost.provider_cost);
    });
    return lookup;
  }, [providerCosts]);

  // Calculate profit data
  const profitData = useMemo(() => {
    let totalRevenue = 0;
    let totalCost = 0;
    let ordersWithCost = 0;
    let ordersWithoutCost = 0;

    const orderBreakdown = allOrders.map((order) => {
      const costKey = `${order.network_id}-${order.size_gb}`;
      const providerCost = costLookup[costKey] || 0;
      const profit = order.amount - providerCost;
      
      totalRevenue += order.amount;
      totalCost += providerCost;
      
      if (providerCost > 0) {
        ordersWithCost++;
      } else {
        ordersWithoutCost++;
      }

      return {
        ...order,
        providerCost,
        profit,
        profitMargin: order.amount > 0 ? (profit / order.amount) * 100 : 0,
      };
    });

    const totalProfit = totalRevenue - totalCost;
    const avgProfitMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

    // Group by network
    const byNetwork = orderBreakdown.reduce((acc, order) => {
      const key = order.network_name;
      if (!acc[key]) {
        acc[key] = { revenue: 0, cost: 0, profit: 0, count: 0 };
      }
      acc[key].revenue += order.amount;
      acc[key].cost += order.providerCost;
      acc[key].profit += order.profit;
      acc[key].count++;
      return acc;
    }, {} as Record<string, { revenue: number; cost: number; profit: number; count: number }>);

    // Group by size
    const bySize = orderBreakdown.reduce((acc, order) => {
      if (order.size_gb === 0) return acc; // Skip AFA
      const key = `${order.size_gb}GB`;
      if (!acc[key]) {
        acc[key] = { revenue: 0, cost: 0, profit: 0, count: 0 };
      }
      acc[key].revenue += order.amount;
      acc[key].cost += order.providerCost;
      acc[key].profit += order.profit;
      acc[key].count++;
      return acc;
    }, {} as Record<string, { revenue: number; cost: number; profit: number; count: number }>);

    return {
      totalRevenue,
      totalCost,
      totalProfit,
      avgProfitMargin,
      orderCount: allOrders.length,
      ordersWithCost,
      ordersWithoutCost,
      orderBreakdown,
      byNetwork,
      bySize,
    };
  }, [allOrders, costLookup]);

  const isLoading = loadingCosts || loadingTransactions || loadingStorefront || loadingAfa;

  // Export filtered orders to Excel
  const handleExportOrders = () => {
    if (profitData.orderBreakdown.length === 0) {
      toast.error("No orders to export");
      return;
    }

    const exportData = profitData.orderBreakdown.map((order) => ({
      "Phone Number": order.phone_number || "N/A",
      "Data Size": order.size_gb || "N/A",
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Orders");

    // Auto-size columns
    const colWidths = Object.keys(exportData[0] || {}).map((key) => ({
      wch: Math.max(key.length + 2, 15),
    }));
    worksheet["!cols"] = colWidths;

    const networkLabel = selectedNetwork === "all" ? "All" : networks.find(n => n.id === selectedNetwork)?.name || selectedNetwork;
    const filename = `profit-orders-${networkLabel}-${format(dateRange.start, "yyyy-MM-dd")}-to-${format(dateRange.end, "yyyy-MM-dd")}.xlsx`;
    XLSX.writeFile(workbook, filename);

    toast.success(`Exported ${exportData.length} orders to ${filename}`);
  };

  return (
    <div className="orders-sneat-page wallet-topups-page check-profits-page pb-20 md:pb-8">
      <div className="orders-heading">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f97316]/20 bg-[#f97316]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#f97316]">
            <LineChart className="h-3.5 w-3.5" />
            Profit Analytics
          </div>
          <p className="text-sm text-[#697a8d] mt-2">
            Analyze profit margins by comparing order prices to provider costs
          </p>
        </div>
        <div className="orders-heading-actions flex-wrap w-full sm:w-auto">
          <Button
            variant="outline"
            className="h-10 flex-1 sm:flex-none rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={handleExportOrders}
            disabled={isLoading || profitData.orderBreakdown.length === 0}
          >
            <Download className="h-4 w-4 mr-2" />
            Export Orders
          </Button>
          <Button
            variant="outline"
            className="h-10 flex-1 sm:flex-none rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={() => queryClient.invalidateQueries()}
            disabled={isLoading}
          >
            <RefreshCw className={cn("h-4 w-4 mr-2", isLoading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="wallet-history-card overflow-hidden">
        <div className="wallet-topups-toolbar">
          <div className="wallet-topups-filter-row w-full flex-wrap">
            <Select value={selectedNetwork} onValueChange={setSelectedNetwork}>
              <SelectTrigger className="wallet-topups-filter-btn h-11 w-full min-w-[140px] font-bold sm:w-[180px]">
                <Filter className="h-4 w-4" />
                <SelectValue placeholder="Network" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Networks</SelectItem>
                {networks.map((network) => (
                  <SelectItem key={network.id} value={network.id}>
                    {network.name}
                  </SelectItem>
                ))}
                <SelectItem value="afa">AFA Registration</SelectItem>
              </SelectContent>
            </Select>

            <Select value={datePreset} onValueChange={(v) => setDatePreset(v as DatePreset)}>
              <SelectTrigger className="wallet-topups-filter-btn h-11 w-full min-w-[140px] font-bold sm:w-[180px]">
                <Calendar className="h-4 w-4" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="today">Today</SelectItem>
                <SelectItem value="yesterday">Yesterday</SelectItem>
                <SelectItem value="last3days">Last 3 Days</SelectItem>
                <SelectItem value="last7days">Last 7 Days</SelectItem>
                <SelectItem value="custom">Custom Range</SelectItem>
              </SelectContent>
            </Select>

            {datePreset === "custom" && (
              <>
                <Input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="h-11 w-full rounded-lg border-[#d9dee3] sm:w-40"
                />
                <Input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="h-11 w-full rounded-lg border-[#d9dee3] sm:w-40"
                />
              </>
            )}
          </div>
        </div>
      </div>

      <div className="sneat-line-tabs mt-4" role="tablist" aria-label="Profit views">
        {(
          [
            { id: "overview", label: "Overview" },
            { id: "breakdown", label: "Breakdown" },
            { id: "costs", label: "Manage Costs" },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.id}
            className={cn("sneat-line-tab", activeTab === tab.id && "is-active")}
            onClick={() => setActiveTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === "overview" && (
        <div className="mt-4 space-y-4">
          <ProfitSummaryCards
            totalRevenue={profitData.totalRevenue}
            totalCost={profitData.totalCost}
            totalProfit={profitData.totalProfit}
            avgProfitMargin={profitData.avgProfitMargin}
            orderCount={profitData.orderCount}
            ordersWithoutCost={profitData.ordersWithoutCost}
            isLoading={isLoading}
          />
          <ProfitCharts
            byNetwork={profitData.byNetwork}
            bySize={profitData.bySize}
            isLoading={isLoading}
          />
        </div>
      )}

      {activeTab === "breakdown" && (
        <div className="mt-4 space-y-4">
          <div className="wallet-history-card overflow-hidden">
            <div className="orders-table-toolbar">
              <div>
                <h5>By Network</h5>
                <small>Revenue, cost, and profit per network</small>
              </div>
            </div>
            <div className="wallet-table-wrap">
              <table className="wallet-table">
                <thead>
                  <tr>
                    <th>Network</th>
                    <th className="text-right">Orders</th>
                    <th className="text-right">Revenue</th>
                    <th className="text-right">Cost</th>
                    <th className="text-right">Profit</th>
                    <th className="text-right">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(profitData.byNetwork).map(([network, data]) => (
                    <tr key={network}>
                      <td data-label="Network">
                        <strong className="text-[#233446]">{network}</strong>
                      </td>
                      <td data-label="Orders" className="text-right">{data.count}</td>
                      <td data-label="Revenue" className="text-right">GH₵{data.revenue.toFixed(2)}</td>
                      <td data-label="Cost" className="text-right">GH₵{data.cost.toFixed(2)}</td>
                      <td data-label="Profit" className="text-right">
                        <span className={data.profit >= 0 ? "text-emerald-600 font-semibold" : "text-rose-600 font-semibold"}>
                          GH₵{data.profit.toFixed(2)}
                        </span>
                      </td>
                      <td data-label="Margin" className="text-right">
                        <Badge variant={data.profit >= 0 ? "default" : "destructive"}>
                          {data.revenue > 0 ? ((data.profit / data.revenue) * 100).toFixed(1) : 0}%
                        </Badge>
                      </td>
                    </tr>
                  ))}
                  {Object.keys(profitData.byNetwork).length === 0 && (
                    <tr>
                      <td colSpan={6} className="check-profits-table-empty">
                        No orders found for the selected period
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          <div className="wallet-history-card overflow-hidden">
            <div className="orders-table-toolbar">
              <div>
                <h5>By Data Size</h5>
                <small>Bundle-level profit breakdown</small>
              </div>
            </div>
            <div className="wallet-table-wrap">
              <table className="wallet-table">
                <thead>
                  <tr>
                    <th>Size</th>
                    <th className="text-right">Orders</th>
                    <th className="text-right">Revenue</th>
                    <th className="text-right">Cost</th>
                    <th className="text-right">Profit</th>
                    <th className="text-right">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(profitData.bySize)
                    .sort((a, b) => parseFloat(a[0]) - parseFloat(b[0]))
                    .map(([size, data]) => (
                      <tr key={size}>
                        <td data-label="Size">
                          <strong className="text-[#233446]">{size}</strong>
                        </td>
                        <td data-label="Orders" className="text-right">{data.count}</td>
                        <td data-label="Revenue" className="text-right">GH₵{data.revenue.toFixed(2)}</td>
                        <td data-label="Cost" className="text-right">GH₵{data.cost.toFixed(2)}</td>
                        <td data-label="Profit" className="text-right">
                          <span className={data.profit >= 0 ? "text-emerald-600 font-semibold" : "text-rose-600 font-semibold"}>
                            GH₵{data.profit.toFixed(2)}
                          </span>
                        </td>
                        <td data-label="Margin" className="text-right">
                          <Badge variant={data.profit >= 0 ? "default" : "destructive"}>
                            {data.revenue > 0 ? ((data.profit / data.revenue) * 100).toFixed(1) : 0}%
                          </Badge>
                        </td>
                      </tr>
                    ))}
                  {Object.keys(profitData.bySize).length === 0 && (
                    <tr>
                      <td colSpan={6} className="check-profits-table-empty">
                        No data bundle orders found for the selected period
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {activeTab === "costs" && (
        <div className="mt-4">
          <ProviderCostEditor
            networks={networks}
            dataPlans={dataPlans}
            providerCosts={providerCosts}
            isLoading={loadingCosts}
          />
        </div>
      )}
    </div>
  );
}
