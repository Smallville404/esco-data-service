import { useState, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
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
import { format, subDays, startOfDay, endOfDay, startOfWeek, startOfMonth } from "date-fns";
import {
  Calendar,
  DollarSign,
  RefreshCw,
  Download,
  Users,
  Store,
  Filter,
  LineChart,
} from "lucide-react";
import * as XLSX from "xlsx";
import { cn } from "@/lib/utils";
import { AdminProfitCharts } from "@/components/profits/AdminProfitCharts";
import { AdminProfitSummaryCards } from "@/components/profits/AdminProfitSummaryCards";

type DatePreset = "today" | "yesterday" | "this_week" | "this_month" | "last7days" | "last30days" | "custom";

interface Network {
  id: string;
  name: string;
}

interface ProfitOrder {
  id: string;
  amount: number;
  agentCost: number;
  profit: number;
  size_gb: number;
  network_id: string;
  network_name: string;
  created_at: string;
  source: "agent" | "storefront" | "direct";
  agent_name?: string;
}

export default function AdminCheckProfits() {
  const { user, profile } = useAuth();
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
      case "this_week":
        start = startOfWeek(now, { weekStartsOn: 1 });
        end = endOfDay(now);
        break;
      case "this_month":
        start = startOfMonth(now);
        end = endOfDay(now);
        break;
      case "last7days":
        start = startOfDay(subDays(now, 6));
        end = endOfDay(now);
        break;
      case "last30days":
        start = startOfDay(subDays(now, 29));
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

  // Fetch admin's tier pricing (what admin pays to super admin)
  const { data: adminTierPricing = [] } = useQuery({
    queryKey: ["admin-tier-pricing", profile?.pricing_tier],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plan_tier_pricing")
        .select("plan_id, pricing_tier, price")
        .eq("pricing_tier", profile?.pricing_tier || "master");
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.pricing_tier,
  });

  // Create admin tier pricing lookup
  const adminCostLookup = useMemo(() => {
    const lookup: Record<string, number> = {};
    adminTierPricing.forEach((p: any) => {
      lookup[p.plan_id] = Number(p.price);
    });
    return lookup;
  }, [adminTierPricing]);

  // Fetch agent pricing (what agents pay to admin)
  const { data: agentPricing = [] } = useQuery({
    queryKey: ["my-agent-pricing", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_pricing")
        .select("plan_id, agent_price, pricing_tier")
        .eq("admin_id", user?.id);
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  // Create agent pricing lookup
  const agentPriceLookup = useMemo(() => {
    const lookup: Record<string, Record<string, number>> = {};
    agentPricing.forEach((p: any) => {
      if (!lookup[p.plan_id]) lookup[p.plan_id] = {};
      lookup[p.plan_id][p.pricing_tier || "subscriber"] = Number(p.agent_price);
    });
    return lookup;
  }, [agentPricing]);

  // Fetch my agents
  const { data: myAgents = [] } = useQuery({
    queryKey: ["my-agents-list", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, pricing_tier")
        .eq("parent_id", user?.id)
        .eq("role", "agent");
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const agentMap = useMemo(() => {
    const map: Record<string, { name: string; tier: string }> = {};
    myAgents.forEach((a: any) => {
      map[a.id] = { name: a.full_name || a.email, tier: a.pricing_tier || "subscriber" };
    });
    return map;
  }, [myAgents]);

  // Fetch agent transactions (orders made by my agents)
  const { data: agentTransactions = [], isLoading: loadingAgentTx } = useQuery({
    queryKey: ["admin-profit-agent-tx", dateRange.start, dateRange.end, user?.id, adminCostLookup, agentPriceLookup],
    queryFn: async () => {
      const agentIds = myAgents.map((a: any) => a.id);
      if (agentIds.length === 0) return [];

      const { data, error } = await supabase
        .from("transactions")
        .select(`
          id,
          amount,
          created_at,
          plan_id,
          user_id,
          data_plans!inner(
            size_gb,
            network_id,
            networks(name)
          )
        `)
        .in("user_id", agentIds)
        .gte("created_at", dateRange.start.toISOString())
        .lte("created_at", dateRange.end.toISOString())
        .eq("status", "completed")
        .eq("type", "purchase");

      if (error) throw error;

      return (data || []).map((t: any) => {
        const agent = agentMap[t.user_id];
        const agentTier = agent?.tier || "subscriber";
        const planId = t.plan_id;

        // What agent paid (to admin)
        const agentCostToAdmin = agentPriceLookup[planId]?.[agentTier] || Number(t.amount);
        // What admin pays (to super admin)
        const adminCostToSuper = adminCostLookup[planId] || 0;
        // Admin profit = Agent Price - Admin Cost
        const profit = agentCostToAdmin - adminCostToSuper;

        return {
          id: t.id,
          amount: agentCostToAdmin,
          agentCost: adminCostToSuper,
          profit: Math.max(0, profit),
          size_gb: Number(t.data_plans?.size_gb || 0),
          network_id: t.data_plans?.network_id || "",
          network_name: t.data_plans?.networks?.name || "Unknown",
          created_at: t.created_at,
          source: "agent" as const,
          agent_name: agent?.name || "Unknown Agent",
        };
      }) as ProfitOrder[];
    },
    enabled: myAgents.length > 0 && Object.keys(adminCostLookup).length > 0,
  });

  // Fetch raw storefront orders (admin's own storefront sales)
  const { data: rawStorefrontOrders = [], isLoading: loadingStorefront } = useQuery({
    queryKey: ["admin-profit-storefront-raw", dateRange.start, dateRange.end, user?.id],
    queryFn: async () => {
      const { data: orders, error } = await supabase
        .from("storefront_orders")
        .select("*")
        .eq("agent_id", user?.id)
        .gte("created_at", dateRange.start.toISOString())
        .lte("created_at", dateRange.end.toISOString())
        .or("status.eq.completed,and(payment_status.eq.paid,commission_credited.eq.true)");

      if (error) throw error;
      return orders || [];
    },
    enabled: !!user?.id,
  });

  // Fetch ACTUAL credited storefront commissions from transactions table
  // This is the source of truth for what was actually earned
  const { data: actualStorefrontCommissions = [] } = useQuery({
    queryKey: ["admin-actual-storefront-commissions", dateRange.start, dateRange.end, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("id, amount, reference, created_at")
        .eq("user_id", user?.id)
        .eq("type", "credit")
        .eq("source", "storefront")
        .gte("created_at", dateRange.start.toISOString())
        .lte("created_at", dateRange.end.toISOString());
      if (error) throw error;
      return data || [];
    },
    enabled: !!user?.id,
  });

  // Build lookup from order ID or payment_reference to actual credited commission
  const commissionLookup = useMemo(() => {
    const lookup: Record<string, number> = {};
    actualStorefrontCommissions.forEach((tx: any) => {
      const ref = tx.reference || '';
      
      // SF_COMM_{orderId} format - agent storefront commissions
      const sfCommMatch = ref.match(/^SF_COMM_([a-f0-9-]+)$/i);
      if (sfCommMatch) {
        lookup[sfCommMatch[1]] = Number(tx.amount);
        return;
      }
      
      // SF_ADMIN_COMM_{payment_reference} format - admin's own storefront sales
      // Format: SF_ADMIN_COMM_order_STOREFRONT_DATA_{agentId}_{phone}_{bundleMB}_{price}_{network}_{payer}_{ref}
      if (ref.startsWith('SF_ADMIN_COMM_')) {
        // Use the full payment_reference as key (remove SF_ADMIN_COMM_ prefix)
        const paymentRef = ref.replace('SF_ADMIN_COMM_', '');
        lookup[paymentRef] = Number(tx.amount);
        return;
      }
      
      // Legacy COMM_{orderId} format
      const commMatch = ref.match(/^COMM_([a-f0-9-]+)/i);
      if (commMatch) {
        lookup[commMatch[1]] = Number(tx.amount);
      }
    });
    return lookup;
  }, [actualStorefrontCommissions]);

  // Process storefront orders using ACTUAL credited commissions from transactions
  const storefrontOrders = useMemo(() => {
    if (networks.length === 0) {
      return [];
    }

    return rawStorefrontOrders.map((order: any) => {
      // Parse product_details - handle both array and stringified formats
      let productArray: any[] = [];
      if (Array.isArray(order.product_details)) {
        productArray = order.product_details;
      } else if (typeof order.product_details === 'string') {
        try {
          const parsed = JSON.parse(order.product_details);
          productArray = Array.isArray(parsed) ? parsed : [parsed];
        } catch {
          productArray = [];
        }
      } else if (order.product_details && typeof order.product_details === 'object') {
        productArray = [order.product_details];
      }

      const bundleItem = productArray.find((item: any) => item.type === "data_bundle") || productArray[0] || {};
      const details = bundleItem.details || {};

      const sizeGb = Number(details.sizeGb || details.size_gb || bundleItem.size_gb || 0);
      const networkName = details.networkName || details.network_name || bundleItem.network || "Unknown";
      const customerPrice = Number(order.amount);

      // Map network name to ID
      let networkId = "";
      const networkNameLower = networkName.toLowerCase().trim();
      if (networkNameLower.includes("mtn")) {
        networkId = networks.find((n) => n.name.toLowerCase().includes("mtn"))?.id || "";
      } else if (networkNameLower.includes("telecel")) {
        networkId = networks.find((n) => n.name.toLowerCase().includes("telecel"))?.id || "";
      } else if (networkNameLower.includes("ishare") || networkNameLower.includes("at")) {
        networkId = networks.find((n) => n.name.toLowerCase().includes("ishare"))?.id || "";
      } else if (networkNameLower.includes("bigtime")) {
        networkId = networks.find((n) => n.name.toLowerCase().includes("bigtime"))?.id || "";
      }

      // Use ACTUAL credited commission from transactions table - source of truth
      // Try multiple lookup keys: order.id, payment_reference (for SF_ADMIN_COMM_ format)
      let actualProfit = commissionLookup[order.id] || 0;
      
      // For admin's own storefront, also check payment_reference as lookup key
      if (actualProfit === 0 && order.payment_reference) {
        actualProfit = commissionLookup[order.payment_reference] || 0;
      }

      return {
        id: order.id,
        amount: customerPrice,
        agentCost: customerPrice - actualProfit, // Derived from actual profit
        profit: actualProfit,
        size_gb: sizeGb,
        network_id: networkId,
        network_name: networkName,
        created_at: order.created_at,
        source: "storefront" as const,
        agent_name: "Direct Sale",
      };
    }) as ProfitOrder[];
  }, [rawStorefrontOrders, networks, commissionLookup]);

  // Build the set of payment_references that were ALREADY claimed by storefrontOrders
  // so we can avoid double-counting them in agentStorefrontCommissions
  const usedStorefrontPaymentRefs = useMemo(() => {
    const used = new Set<string>();
    rawStorefrontOrders.forEach((order: any) => {
      if (order.payment_reference) {
        used.add(order.payment_reference);
      }
      // Also track order IDs (for SF_COMM_ lookup format)
      used.add(order.id);
    });
    return used;
  }, [rawStorefrontOrders]);

  // Create synthetic storefront profit entries from SF_ADMIN_COMM_ transactions
  // These are commissions earned from AGENT storefront sales cascaded up to admin.
  // We skip any SF_ADMIN_COMM_ entry whose payment_reference is already counted in storefrontOrders.
  const agentStorefrontCommissions = useMemo(() => {
    if (networks.length === 0) return [];
    
    return actualStorefrontCommissions
      .filter((tx: any) => {
        if (!tx.reference?.startsWith('SF_ADMIN_COMM_')) return false;
        // The part after 'SF_ADMIN_COMM_' is the payment_reference of the storefront order
        const paymentRef = tx.reference.replace('SF_ADMIN_COMM_', '');
        // Skip if this commission was already counted via storefrontOrders
        return !usedStorefrontPaymentRefs.has(paymentRef);
      })
      .map((tx: any) => {
        const ref = tx.reference || '';
        // Parse: SF_ADMIN_COMM_order_STOREFRONT_DATA_{agentId}_{phone}_{bundleMB}_{price}_{network}_{payer}_{ref}
        const parts = ref.replace('SF_ADMIN_COMM_', '').split('_');
        
        let sizeGb = 0;
        let networkName = "Unknown";
        let agentName = "Agent Storefront";
        
        if (parts.length >= 8) {
          const bundleMB = parseInt(parts[5]) || 0;
          sizeGb = bundleMB / 1000;
          networkName = parts[7] || "Unknown";
          
          const agentId = parts[3];
          if (agentMap[agentId]) {
            agentName = agentMap[agentId].name + "'s Storefront";
          }
        }
        
        // Map network name to ID
        let networkId = "";
        const networkNameLower = networkName.toLowerCase().trim();
        if (networkNameLower.includes("mtn")) {
          networkId = networks.find((n) => n.name.toLowerCase().includes("mtn"))?.id || "";
        } else if (networkNameLower.includes("telecel")) {
          networkId = networks.find((n) => n.name.toLowerCase().includes("telecel"))?.id || "";
        } else if (networkNameLower.includes("ishare") || networkNameLower.includes("at")) {
          networkId = networks.find((n) => n.name.toLowerCase().includes("ishare"))?.id || "";
        } else if (networkNameLower.includes("bigtime")) {
          networkId = networks.find((n) => n.name.toLowerCase().includes("bigtime"))?.id || "";
        }
        
        const profit = Number(tx.amount);
        
        return {
          id: tx.id,
          amount: profit,
          agentCost: 0,
          profit: profit,
          size_gb: sizeGb,
          network_id: networkId,
          network_name: networkName,
          created_at: tx.created_at,
          source: "storefront" as const,
          agent_name: agentName,
        } as ProfitOrder;
      });
  }, [actualStorefrontCommissions, usedStorefrontPaymentRefs, networks, agentMap]);

  // Fetch admin's direct purchases (admin buying for themselves - minimal profit tracking)
  const { data: directOrders = [], isLoading: loadingDirect } = useQuery({
    queryKey: ["admin-profit-direct", dateRange.start, dateRange.end, user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select(`
          id,
          amount,
          created_at,
          plan_id,
          data_plans!inner(
            size_gb,
            network_id,
            networks(name)
          )
        `)
        .eq("user_id", user?.id)
        .gte("created_at", dateRange.start.toISOString())
        .lte("created_at", dateRange.end.toISOString())
        .eq("status", "completed")
        .eq("type", "purchase");

      if (error) throw error;

      return (data || []).map((t: any) => ({
        id: t.id,
        amount: Number(t.amount),
        agentCost: Number(t.amount),
        profit: 0, // No profit on own purchases
        size_gb: Number(t.data_plans?.size_gb || 0),
        network_id: t.data_plans?.network_id || "",
        network_name: t.data_plans?.networks?.name || "Unknown",
        created_at: t.created_at,
        source: "direct" as const,
        agent_name: "Your Purchase",
      })) as ProfitOrder[];
    },
    enabled: !!user?.id,
  });

  // Combine all orders (including agent storefront commissions)
  const allOrders = useMemo(() => {
    const combined = [...agentTransactions, ...storefrontOrders, ...agentStorefrontCommissions, ...directOrders];

    if (selectedNetwork === "all") return combined;
    return combined.filter((o) => o.network_id === selectedNetwork);
  }, [agentTransactions, storefrontOrders, agentStorefrontCommissions, directOrders, selectedNetwork]);

  // Calculate profit data
  const profitData = useMemo(() => {
    let totalRevenue = 0;
    let totalCost = 0;
    let agentSalesProfit = 0;
    let storefrontProfit = 0;
    let agentOrderCount = 0;
    let storefrontOrderCount = 0;

    allOrders.forEach((order) => {
      totalRevenue += order.amount;
      totalCost += order.agentCost;

      if (order.source === "agent") {
        agentSalesProfit += order.profit;
        agentOrderCount++;
      } else if (order.source === "storefront") {
        storefrontProfit += order.profit;
        storefrontOrderCount++;
      }
    });

    const totalProfit = totalRevenue - totalCost;
    const avgProfitMargin = totalRevenue > 0 ? (totalProfit / totalRevenue) * 100 : 0;

    // Group by network
    const byNetwork = allOrders.reduce(
      (acc, order) => {
        const key = order.network_name;
        if (!acc[key]) {
          acc[key] = { revenue: 0, cost: 0, profit: 0, count: 0 };
        }
        acc[key].revenue += order.amount;
        acc[key].cost += order.agentCost;
        acc[key].profit += order.profit;
        acc[key].count++;
        return acc;
      },
      {} as Record<string, { revenue: number; cost: number; profit: number; count: number }>
    );

    // Group by source
    const bySource = allOrders.reduce(
      (acc, order) => {
        const key = order.source === "agent" ? "Agent Sales" : order.source === "storefront" ? "Storefront" : "Direct";
        if (!acc[key]) {
          acc[key] = { revenue: 0, cost: 0, profit: 0, count: 0 };
        }
        acc[key].revenue += order.amount;
        acc[key].cost += order.agentCost;
        acc[key].profit += order.profit;
        acc[key].count++;
        return acc;
      },
      {} as Record<string, { revenue: number; cost: number; profit: number; count: number }>
    );

    // Group by date for trend chart
    const byDate = allOrders.reduce(
      (acc, order) => {
        const date = format(new Date(order.created_at), "MMM dd");
        if (!acc[date]) {
          acc[date] = { revenue: 0, cost: 0, profit: 0, count: 0 };
        }
        acc[date].revenue += order.amount;
        acc[date].cost += order.agentCost;
        acc[date].profit += order.profit;
        acc[date].count++;
        return acc;
      },
      {} as Record<string, { revenue: number; cost: number; profit: number; count: number }>
    );

    return {
      totalRevenue,
      totalCost,
      totalProfit,
      avgProfitMargin,
      agentSalesProfit,
      storefrontProfit,
      agentOrderCount,
      storefrontOrderCount,
      orderCount: allOrders.length,
      byNetwork,
      bySource,
      byDate,
      orders: allOrders,
    };
  }, [allOrders]);

  const isLoading = loadingAgentTx || loadingStorefront || loadingDirect;

  // Export orders to Excel
  const handleExportOrders = () => {
    if (profitData.orders.length === 0) {
      toast.error("No orders to export");
      return;
    }

    const exportData = profitData.orders.map((order) => ({
      Date: format(new Date(order.created_at), "yyyy-MM-dd HH:mm"),
      Source: order.source === "agent" ? "Agent Sale" : order.source === "storefront" ? "Storefront" : "Direct",
      Agent: order.agent_name || "N/A",
      Network: order.network_name,
      "Size (GB)": order.size_gb,
      Revenue: order.amount.toFixed(2),
      Cost: order.agentCost.toFixed(2),
      Profit: order.profit.toFixed(2),
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Profit Report");

    const colWidths = Object.keys(exportData[0] || {}).map((key) => ({
      wch: Math.max(key.length + 2, 15),
    }));
    worksheet["!cols"] = colWidths;

    const filename = `profit-report-${format(dateRange.start, "yyyy-MM-dd")}-to-${format(dateRange.end, "yyyy-MM-dd")}.xlsx`;
    XLSX.writeFile(workbook, filename);

    toast.success(`Exported ${exportData.length} orders`);
  };

  const getDatePresetLabel = () => {
    switch (datePreset) {
      case "today": return "Today";
      case "yesterday": return "Yesterday";
      case "this_week": return "This Week";
      case "this_month": return "This Month";
      case "last7days": return "Last 7 Days";
      case "last30days": return "Last 30 Days";
      case "custom": return `${format(dateRange.start, "MMM dd")} - ${format(dateRange.end, "MMM dd")}`;
      default: return "Today";
    }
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
            Track your earnings from agent sales and storefront orders
          </p>
        </div>
        <div className="orders-heading-actions flex-wrap w-full sm:w-auto">
          <Button
            variant="outline"
            className="h-10 flex-1 sm:flex-none rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={handleExportOrders}
            disabled={isLoading || profitData.orders.length === 0}
          >
            <Download className="h-4 w-4 mr-2" />
            Export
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
                <SelectItem value="this_week">This Week</SelectItem>
                <SelectItem value="this_month">This Month</SelectItem>
                <SelectItem value="last7days">Last 7 Days</SelectItem>
                <SelectItem value="last30days">Last 30 Days</SelectItem>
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
            { id: "breakdown", label: "Detailed Breakdown" },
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
          <AdminProfitSummaryCards
            totalRevenue={profitData.totalRevenue}
            totalCost={profitData.totalCost}
            totalProfit={profitData.totalProfit}
            avgProfitMargin={profitData.avgProfitMargin}
            agentSalesProfit={profitData.agentSalesProfit}
            storefrontProfit={profitData.storefrontProfit}
            agentOrderCount={profitData.agentOrderCount}
            storefrontOrderCount={profitData.storefrontOrderCount}
            orderCount={profitData.orderCount}
            isLoading={isLoading}
            dateLabel={getDatePresetLabel()}
          />

          <AdminProfitCharts
            byNetwork={profitData.byNetwork}
            bySource={profitData.bySource}
            byDate={profitData.byDate}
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
                <h5>By Source</h5>
                <small>Agent sales vs storefront vs direct purchases</small>
              </div>
            </div>
            <div className="wallet-table-wrap">
              <table className="wallet-table">
                <thead>
                  <tr>
                    <th>Source</th>
                    <th className="text-right">Orders</th>
                    <th className="text-right">Revenue</th>
                    <th className="text-right">Cost</th>
                    <th className="text-right">Profit</th>
                    <th className="text-right">Margin</th>
                  </tr>
                </thead>
                <tbody>
                  {Object.entries(profitData.bySource).map(([source, data]) => (
                    <tr key={source}>
                      <td data-label="Source">
                        <span className="inline-flex items-center gap-2">
                          {source === "Agent Sales" && <Users className="h-4 w-4 text-[#f97316]" />}
                          {source === "Storefront" && <Store className="h-4 w-4 text-emerald-600" />}
                          {source === "Direct" && <DollarSign className="h-4 w-4 text-[#697a8d]" />}
                          <strong className="text-[#233446]">{source}</strong>
                        </span>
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
                  {Object.keys(profitData.bySource).length === 0 && (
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
                <h5>Recent Orders</h5>
                <small>{profitData.orders.length} orders in {getDatePresetLabel().toLowerCase()}</small>
              </div>
            </div>
            <div className="wallet-table-wrap max-h-[480px] overflow-y-auto">
              <table className="wallet-table">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Source</th>
                    <th>Network</th>
                    <th className="text-right">Size</th>
                    <th className="text-right">Revenue</th>
                    <th className="text-right">Profit</th>
                  </tr>
                </thead>
                <tbody>
                  {profitData.orders.slice(0, 50).map((order) => (
                    <tr key={order.id}>
                      <td data-label="Date" className="text-sm">
                        {format(new Date(order.created_at), "MMM dd, HH:mm")}
                      </td>
                      <td data-label="Source">
                        <Badge
                          variant="outline"
                          className={
                            order.source === "agent"
                              ? "border-[#f97316]/40 text-[#f97316]"
                              : order.source === "storefront"
                              ? "border-emerald-300 text-emerald-700"
                              : "border-[#d9dee3] text-[#697a8d]"
                          }
                        >
                          {order.source === "agent" ? "Agent" : order.source === "storefront" ? "Store" : "Direct"}
                        </Badge>
                      </td>
                      <td data-label="Network">{order.network_name}</td>
                      <td data-label="Size" className="text-right">{order.size_gb}GB</td>
                      <td data-label="Revenue" className="text-right">GH₵{order.amount.toFixed(2)}</td>
                      <td data-label="Profit" className="text-right">
                        <span className={order.profit > 0 ? "text-emerald-600 font-semibold" : "text-[#697a8d]"}>
                          GH₵{order.profit.toFixed(2)}
                        </span>
                      </td>
                    </tr>
                  ))}
                  {profitData.orders.length === 0 && (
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
        </div>
      )}
    </div>
  );
}
