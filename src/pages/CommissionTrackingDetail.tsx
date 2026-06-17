import { useParams, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { DataTable, Column } from "@/components/shared/DataTable";
import { ArrowLeft, Store, TrendingUp, Package } from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { useMemo } from "react";

interface StorefrontCommission {
  id: string;
  created_at: string;
  amount: number;
  customer_phone: string;
  customer_name: string | null;
  status: string;
  order_type: string;
  profit: number;
  product_details: {
    plan_name?: string;
    network?: string;
    size_gb?: number;
  };
  agent?: {
    full_name: string | null;
    email: string;
    avatar_url: string | null;
  } | null;
}

interface AgentCommission {
  id: string;
  created_at: string;
  amount: number;
  commission_earned_by_parent: number;
  phone_number: string | null;
  status: string;
  agent: {
    full_name: string | null;
    email: string;
    avatar_url: string | null;
  } | null;
  plan?: {
    size_gb: number;
    network?: {
      name: string;
      logo_url: string | null;
    } | null;
  } | null;
}

export default function CommissionTrackingDetail() {
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();

  // Fetch user profile
  const { data: user, isLoading: userLoading } = useQuery({
    queryKey: ["commission-user-profile", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, avatar_url, role, pricing_tier, phone_number")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });

  // Fetch storefront orders for this user (their OWN storefront sales)
  const { data: ownStorefrontOrders, isLoading: storefrontLoading } = useQuery({
    queryKey: ["user-own-storefront-orders", userId],
    queryFn: async () => {
      const { data: orders, error } = await supabase
        .from("storefront_orders")
        .select("*")
        .eq("agent_id", userId)
        .or("status.eq.completed,and(payment_status.eq.paid,commission_credited.eq.true)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return orders;
    },
    enabled: !!userId,
  });

  // Fetch ACTUAL credited storefront commissions from transactions table
  // This is the source of truth for what was actually paid out
  const { data: actualCommissions } = useQuery({
    queryKey: ["user-actual-storefront-commissions", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("id, amount, reference, created_at, description")
        .eq("user_id", userId)
        .eq("type", "credit")
        .eq("source", "storefront")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });

  // Fetch agent IDs under this user (for admins to see agent storefront commissions)
  const { data: agentIds } = useQuery({
    queryKey: ["user-agent-ids", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id")
        .eq("parent_id", userId)
        .eq("role", "agent");
      if (error) throw error;
      return data?.map(a => a.id) || [];
    },
    enabled: !!userId && user?.role === "admin",
  });

  // Fetch storefront orders made by agents under this admin
  const { data: agentStorefrontOrders } = useQuery({
    queryKey: ["agent-storefront-orders-for-admin", userId, agentIds],
    queryFn: async () => {
      if (!agentIds?.length) return [];
      const { data: orders, error } = await supabase
        .from("storefront_orders")
        .select(`
          *,
          agent:profiles!storefront_orders_agent_id_fkey (
            id, full_name, email, avatar_url, pricing_tier
          )
        `)
        .in("agent_id", agentIds)
        .or("status.eq.completed,and(payment_status.eq.paid,commission_credited.eq.true)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return orders;
    },
    enabled: !!agentIds?.length && user?.role === "admin",
  });

  // Fetch global tier pricing (for admin's own storefront cost calculation)
  const { data: tierPricing } = useQuery({
    queryKey: ["tier-pricing-for-commission"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plan_tier_pricing")
        .select("plan_id, pricing_tier, price");
      if (error) throw error;
      return data;
    },
    enabled: !!userId,
  });

  // Fetch agent pricing set by admin (what agents pay the admin)
  const { data: agentPricing } = useQuery({
    queryKey: ["admin-agent-pricing", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_pricing")
        .select("plan_id, pricing_tier, agent_price")
        .eq("admin_id", userId);
      if (error) throw error;
      return data;
    },
    enabled: !!userId && user?.role === "admin",
  });

  // Build a lookup map from order IDs to actual credited commission amounts
  // Also build a lookup by payment_reference for admin commissions from agent sales
  const { commissionLookup, adminCommissionByRef } = useMemo(() => {
    const lookup: Record<string, number> = {};
    const adminLookup: Record<string, number> = {};
    if (actualCommissions) {
      actualCommissions.forEach((tx) => {
        // SF_COMM_{orderId} format for own storefront commissions
        const ownMatch = tx.reference?.match(/^SF_COMM_([a-f0-9-]+)$/i);
        if (ownMatch) {
          lookup[ownMatch[1]] = Number(tx.amount);
        }
        // SF_ADMIN_COMM_{payment_reference} format for admin margin from agent sales
        // or COMM_{orderId} format (legacy)
        const adminMatch = tx.reference?.match(/^SF_ADMIN_COMM_(.+)$/i);
        if (adminMatch) {
          adminLookup[adminMatch[1]] = Number(tx.amount);
        }
        const legacyMatch = tx.reference?.match(/^COMM_([a-f0-9-]+)/i);
        if (legacyMatch) {
          lookup[legacyMatch[1]] = Number(tx.amount);
        }
      });
    }
    return { commissionLookup: lookup, adminCommissionByRef: adminLookup };
  }, [actualCommissions]);

  // Process own storefront orders using ACTUAL credited commissions
  const processedOwnStorefrontOrders = useMemo(() => {
    if (!ownStorefrontOrders) return [];

    return ownStorefrontOrders.map((order) => {
      const productDetails = order.product_details as unknown;
      
      // Handle array format: [{ details: { planId, ... }, name, price, type }]
      let planName: string | undefined;
      let networkName: string | undefined;
      let sizeGb: number | undefined;
      
      if (Array.isArray(productDetails) && productDetails.length > 0) {
        const firstItem = productDetails[0] as any;
        planName = firstItem?.name;
        networkName = firstItem?.details?.networkName;
        sizeGb = firstItem?.details?.sizeGb;
      } else if (productDetails && typeof productDetails === 'object') {
        const pd = productDetails as any;
        planName = pd?.plan_name || pd?.name;
        networkName = pd?.details?.networkName || pd?.networkName || pd?.network;
        sizeGb = pd?.details?.sizeGb || pd?.sizeGb || pd?.size_gb;
      }
      
      // Use ACTUAL credited commission from transactions table
      // This is the source of truth - what was actually paid out
      const profit = commissionLookup[order.id] || 0;

      return {
        id: order.id,
        amount: order.amount,
        profit,
        created_at: order.created_at,
        customer_phone: order.customer_phone,
        customer_name: order.customer_name,
        status: order.status,
        order_type: order.order_type,
        product_details: {
          plan_name: planName,
          network: networkName,
          size_gb: sizeGb,
        },
      } as StorefrontCommission;
    });
  }, [ownStorefrontOrders, commissionLookup]);
  // Process agent storefront orders to show admin's commission
  // Use ACTUAL credited commissions from SF_ADMIN_COMM_ transactions
  const processedAgentStorefrontOrders = useMemo(() => {
    if (!agentStorefrontOrders) return [];

    return agentStorefrontOrders.map((order) => {
      const productDetails = order.product_details as unknown;
      
      // Handle array format: [{ details: { planId, ... }, name, price, type }]
      let planName: string | undefined;
      let networkName: string | undefined;
      let sizeGb: number | undefined;
      
      if (Array.isArray(productDetails) && productDetails.length > 0) {
        const firstItem = productDetails[0] as any;
        planName = firstItem?.name;
        networkName = firstItem?.details?.networkName;
        sizeGb = firstItem?.details?.sizeGb;
      } else if (productDetails && typeof productDetails === 'object') {
        const pd = productDetails as any;
        planName = pd?.plan_name || pd?.name;
        networkName = pd?.details?.networkName || pd?.networkName || pd?.network;
        sizeGb = pd?.details?.sizeGb || pd?.sizeGb || pd?.size_gb;
      }

      // Use ACTUAL credited commission from transactions table
      // Admin commissions are keyed by payment_reference
      const paymentRef = (order as any).payment_reference;
      const profit = adminCommissionByRef[paymentRef] || commissionLookup[order.id] || 0;
      const customerPaid = Number(order.amount);

      return {
        id: order.id,
        amount: customerPaid,
        profit,
        created_at: order.created_at,
        customer_phone: order.customer_phone,
        customer_name: order.customer_name || (order as any).agent?.full_name,
        status: order.status,
        order_type: order.order_type,
        product_details: {
          plan_name: planName,
          network: networkName,
          size_gb: sizeGb,
        },
        agent: (order as any).agent,
      } as StorefrontCommission & { agent?: { full_name: string | null; email: string; avatar_url: string | null } };
    });
  }, [agentStorefrontOrders, adminCommissionByRef, commissionLookup]);

  // Combine both for the storefront tab
  const processedStorefrontOrders = useMemo(() => {
    return [...processedOwnStorefrontOrders, ...processedAgentStorefrontOrders]
      .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime());
  }, [processedOwnStorefrontOrders, processedAgentStorefrontOrders]);

  // Fetch full agent profiles under this user (if admin) - for agent purchase commissions
  const { data: agents } = useQuery({
    queryKey: ["user-agents-full", userId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, avatar_url")
        .eq("parent_id", userId)
        .eq("role", "agent");
      if (error) throw error;
      return data;
    },
    enabled: !!userId && user?.role === "admin",
  });

  // Fetch agent commissions (for admins)
  const { data: agentTransactions, isLoading: agentLoading } = useQuery({
    queryKey: ["user-agent-commissions", userId, agents],
    queryFn: async () => {
      if (!agents?.length) return [];
      const agentIds = agents.map(a => a.id);
      
      const { data, error } = await supabase
        .from("transactions")
        .select(`
          id,
          amount,
          commission_earned_by_parent,
          created_at,
          plan_id,
          phone_number,
          status,
          user_id,
          data_plans!transactions_plan_id_fkey (
            size_gb,
            networks!data_plans_network_id_fkey (
              name,
              logo_url
            )
          )
        `)
        .in("user_id", agentIds)
        .eq("type", "purchase")
        .gt("commission_earned_by_parent", 0)
        .order("created_at", { ascending: false });
      if (error) throw error;

      return data.map(tx => {
        const agent = agents.find(a => a.id === tx.user_id);
        return {
          id: tx.id,
          created_at: tx.created_at,
          amount: tx.amount,
          commission_earned_by_parent: tx.commission_earned_by_parent,
          phone_number: tx.phone_number,
          status: tx.status,
          agent: agent ? {
            full_name: agent.full_name,
            email: agent.email,
            avatar_url: agent.avatar_url,
          } : null,
          plan: tx.data_plans ? {
            size_gb: tx.data_plans.size_gb,
            network: tx.data_plans.networks,
          } : null,
        };
      }) as AgentCommission[];
    },
    enabled: !!agents?.length && user?.role === "admin",
  });

  // Calculate totals
  const totals = useMemo(() => {
    const storefrontTotal = processedStorefrontOrders.reduce((sum, o) => sum + o.profit, 0);
    const agentTotal = agentTransactions?.reduce((sum, t) => sum + Number(t.commission_earned_by_parent), 0) || 0;
    return {
      storefront: storefrontTotal,
      agent: agentTotal,
      total: storefrontTotal + agentTotal,
      storefrontCount: processedStorefrontOrders.length,
      agentCount: agentTransactions?.length || 0,
    };
  }, [processedStorefrontOrders, agentTransactions]);

  const getInitials = (name: string | null, email: string) => {
    if (name) {
      return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
    }
    return email.charAt(0).toUpperCase();
  };

  const storefrontColumns: Column<StorefrontCommission>[] = [
    {
      key: "package",
      header: "Package",
      render: (order) => (
        <div className="flex items-center gap-2">
          <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center">
            <Package className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <p className="font-medium text-foreground text-sm">
              {order.product_details.size_gb ? `${order.product_details.size_gb}GB` : order.product_details.plan_name || "-"}
            </p>
            <p className="text-xs text-muted-foreground">
              {order.product_details.network || order.order_type}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "beneficiary",
      header: user?.role === "admin" ? "Agent / Customer" : "Customer",
      render: (order) => (
        <div className="flex items-center gap-2">
          {order.agent && (
            <Avatar className="h-6 w-6 border border-primary/20">
              <AvatarImage src={order.agent.avatar_url || undefined} />
              <AvatarFallback className="bg-primary/10 text-primary text-[10px]">
                {getInitials(order.agent.full_name, order.agent.email)}
              </AvatarFallback>
            </Avatar>
          )}
          <div>
            {order.agent ? (
              <>
                <p className="font-medium text-foreground text-sm">{order.agent.full_name || order.agent.email}</p>
                <span className="font-mono text-xs text-muted-foreground">{order.customer_phone}</span>
              </>
            ) : (
              <>
                <span className="font-mono text-sm">{order.customer_phone}</span>
                {order.customer_name && (
                  <p className="text-xs text-muted-foreground">{order.customer_name}</p>
                )}
              </>
            )}
          </div>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Sale",
      render: (order) => (
        <span className="font-mono text-foreground text-sm">
          GHS {Number(order.amount).toLocaleString()}
        </span>
      ),
    },
    {
      key: "commission",
      header: "Commission",
      render: (order) => (
        <span className="font-mono font-semibold text-success">
          +GHS {order.profit.toLocaleString()}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (order) => (
        <Badge
          variant={order.status === "completed" ? "default" : "secondary"}
          className={cn(
            "text-xs capitalize",
            order.status === "completed" && "bg-success/10 text-success border-success/20"
          )}
        >
          {order.status}
        </Badge>
      ),
    },
    {
      key: "date",
      header: "Date",
      render: (order) => (
        <div className="text-sm">
          <p className="text-foreground">{format(new Date(order.created_at), "MMM dd, yyyy")}</p>
          <p className="text-xs text-muted-foreground">{format(new Date(order.created_at), "hh:mm a")}</p>
        </div>
      ),
    },
  ];

  const agentColumns: Column<AgentCommission>[] = [
    {
      key: "agent",
      header: "Agent",
      render: (tx) => (
        <div className="flex items-center gap-3">
          <Avatar className="h-8 w-8 border border-primary/20">
            <AvatarImage src={tx.agent?.avatar_url || undefined} />
            <AvatarFallback className="bg-primary/10 text-primary text-xs">
              {getInitials(tx.agent?.full_name || null, tx.agent?.email || "?")}
            </AvatarFallback>
          </Avatar>
          <div>
            <p className="font-medium text-foreground text-sm">
              {tx.agent?.full_name || tx.agent?.email || "Unknown"}
            </p>
            <p className="text-xs text-muted-foreground">{tx.phone_number || "-"}</p>
          </div>
        </div>
      ),
    },
    {
      key: "package",
      header: "Package",
      render: (tx) => (
        <div className="flex items-center gap-2">
          {tx.plan?.network?.logo_url ? (
            <img
              src={tx.plan.network.logo_url}
              alt={tx.plan.network.name}
              className="h-7 w-7 rounded-full object-contain bg-background p-0.5 border"
            />
          ) : (
            <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center">
              <Package className="h-4 w-4 text-muted-foreground" />
            </div>
          )}
          <div>
            <p className="font-medium text-foreground text-sm">
              {tx.plan ? `${tx.plan.size_gb}GB` : "-"}
            </p>
            <p className="text-xs text-muted-foreground">
              {tx.plan?.network?.name || "Unknown"}
            </p>
          </div>
        </div>
      ),
    },
    {
      key: "amount",
      header: "Sale",
      render: (tx) => (
        <span className="font-mono text-foreground text-sm">
          GHS {Number(tx.amount).toLocaleString()}
        </span>
      ),
    },
    {
      key: "commission",
      header: "Commission",
      render: (tx) => (
        <span className="font-mono font-semibold text-warning">
          +GHS {Number(tx.commission_earned_by_parent).toLocaleString()}
        </span>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (tx) => (
        <Badge
          variant={tx.status === "completed" ? "default" : "secondary"}
          className={cn(
            "text-xs capitalize",
            tx.status === "completed" && "bg-success/10 text-success border-success/20"
          )}
        >
          {tx.status}
        </Badge>
      ),
    },
    {
      key: "date",
      header: "Date",
      render: (tx) => (
        <div className="text-sm">
          <p className="text-foreground">{format(new Date(tx.created_at), "MMM dd, yyyy")}</p>
          <p className="text-xs text-muted-foreground">{format(new Date(tx.created_at), "hh:mm a")}</p>
        </div>
      ),
    },
  ];

  const formatGhs = (amount: number) =>
    `GHS ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const statCards = [
    {
      label: "Storefront Earnings",
      value: formatGhs(totals.storefront),
      meta: "Sole source of profit",
      icon: Store,
      cardClass: "border-emerald-200 from-emerald-50 to-white",
      accentClass: "bg-emerald-500",
      chip: "Earned",
    },
    {
      label: "Storefront Orders",
      value: String(totals.storefrontCount),
      meta: "Completed sales",
      icon: Package,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "Orders",
    },
    {
      label: "Avg. per Order",
      value: formatGhs(totals.storefrontCount ? totals.storefront / totals.storefrontCount : 0),
      meta: "Average margin",
      icon: TrendingUp,
      cardClass: "border-sky-200 from-sky-50 to-white",
      accentClass: "bg-sky-500",
      chip: "Avg",
    },
  ];

  if (userLoading) {
    return (
      <div className="orders-sneat-page wallet-topups-page commission-tracking-page pb-20 md:pb-8">
        <Skeleton className="h-10 w-48" />
        <Skeleton className="mt-6 h-32" />
        <div className="wallet-topups-stat-grid mt-6">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="mt-6 h-96 rounded-xl" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="orders-sneat-page commission-tracking-page flex min-h-[400px] flex-col items-center justify-center pb-20 md:pb-8">
        <p className="mb-4 text-sm font-semibold text-[#697a8d]">User not found</p>
        <Button
          variant="outline"
          className="rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
          onClick={() => navigate("/commission-tracking")}
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Commission Tracking
        </Button>
      </div>
    );
  }

  return (
    <div className="orders-sneat-page wallet-topups-page commission-tracking-page pb-20 md:pb-8">
      <div className="orders-heading">
        <div className="min-w-0 flex items-start gap-3">
          <Button
            variant="outline"
            size="icon"
            className="mt-0.5 h-10 w-10 shrink-0 rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={() => navigate("/commission-tracking")}
          >
            <ArrowLeft className="h-4 w-4" />
          </Button>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <Avatar className="h-12 w-12 border-2 border-[#f97316]/15">
                <AvatarImage src={user.avatar_url || undefined} />
                <AvatarFallback className="bg-gradient-to-br from-[#f97316] to-[#4f8cff] text-sm font-extrabold text-white">
                  {getInitials(user.full_name, user.email)}
                </AvatarFallback>
              </Avatar>
              <div className="min-w-0">
                <h1 className="truncate text-xl font-extrabold text-[#233446] sm:text-2xl">
                  {user.full_name || user.email}
                </h1>
                <p className="truncate text-sm text-[#697a8d]">{user.email}</p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="inline-flex rounded-md bg-[#f97316]/10 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#f97316]">
                {user.role.replace("_", " ")}
              </span>
              {user.pricing_tier && (
                <Badge variant="outline" className="h-5 rounded-md border-[#d9dee3] px-1.5 text-[10px] capitalize text-[#697a8d]">
                  {user.pricing_tier}
                </Badge>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="wallet-topups-stat-grid md:grid-cols-3">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className={cn("wallet-topups-stat-card bg-gradient-to-br", stat.cardClass)}>
              <div className={cn("stat-accent", stat.accentClass)} />
              <div className="flex items-center justify-between gap-3">
                <div className={cn("stat-icon", stat.accentClass)}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-[#697a8d]">
                  {stat.chip}
                </span>
              </div>
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
              <p>{stat.meta}</p>
            </div>
          );
        })}
      </div>

      <div className="wallet-history-card">
        <div className="flex flex-col gap-1 border-b border-[#e6e9ef] px-4 py-4 sm:px-6">
          <h3 className="flex items-center gap-2 text-base font-extrabold text-[#233446]">
            <Store className="h-4 w-4 text-[#f97316]" />
            Storefront Commission History
          </h3>
          <p className="text-sm text-[#697a8d]">{totals.storefrontCount} completed orders</p>
        </div>
        <div className="p-4 sm:p-6">
          <DataTable
            columns={storefrontColumns}
            data={processedStorefrontOrders}
            keyExtractor={(o) => o.id}
            isLoading={storefrontLoading}
            emptyMessage="No storefront commissions found"
          />
        </div>
      </div>
    </div>
  );
}
