import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { OrderSourceBadge } from "@/components/orders/OrderSneatBadges";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  FileCheck,
  Search,
  Download,
  Eye,
  Calendar,
  Loader2,
  AlertTriangle,
  CheckCircle,
  Clock,
  XCircle,
  ArrowUpDown,
  RefreshCw,
  User,
  Phone,
  MapPin,
  Briefcase,
  CreditCard,
  Copy,
  CheckCheck,
  CheckCircle2,
  TrendingUp,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import * as XLSX from "xlsx";
import mtnIcon from "@/assets/networks/mtn.svg";

interface AfaOrder {
  id: string;
  agent_id: string;
  customer_name: string;
  customer_phone: string;
  region: string;
  occupation: string;
  card_type: string;
  card_id: string;
  amount: number;
  commission_earned: number | null;
  status: string;
  source: string;
  created_at: string;
  profiles?: {
    email: string;
    full_name: string | null;
  };
  _isSubAgent?: boolean;
  _parentAgentName?: string;
}

export default function AdminAfaOrders() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<AfaOrder | null>(null);
  const [sortField, setSortField] = useState<"created_at" | "amount">("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [activeTab, setActiveTab] = useState<"all" | "pending" | "processing" | "completed" | "failed">("all");

  const isSuperAdmin = role === "super_admin";
  const isAgent = !!role && !isSuperAdmin;
  const canAccess = isSuperAdmin || isAgent;
  const canManage = isSuperAdmin;

  // Subscribe to realtime updates
  useEffect(() => {
    if (!user?.id || !canAccess) return;

    const channel = supabase
      .channel(`admin-afa-orders-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "afa_orders",
          ...(isSuperAdmin ? {} : { filter: `agent_id=eq.${user.id}` }),
        },
        () => {
          queryClient.invalidateQueries({ queryKey: ["admin-afa-orders", user.id] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, canAccess, isSuperAdmin, queryClient]);

  // Fetch AFA orders from admin's agents
  const { data: orders, isLoading } = useQuery({
    queryKey: ["admin-afa-orders", user?.id, statusFilter, dateFrom, dateTo],
    queryFn: async () => {
      let query = supabase
        .from("afa_orders")
        .select("*")
        .order("created_at", { ascending: false });

      if (!isSuperAdmin) {
        // Agent users only see their own AFA orders
        query = query.eq("agent_id", user?.id);
      }

      if (statusFilter !== "all") {
        query = query.eq("status", statusFilter);
      }

      if (dateFrom) {
        query = query.gte("created_at", dateFrom);
      }

      if (dateTo) {
        query = query.lte("created_at", `${dateTo}T23:59:59`);
      }

      const { data, error } = await query;
      if (error) throw error;

      // Attach agent profile info (no sub-agent hierarchy in the new model)
      if (data && data.length > 0) {
        const agentIds = [...new Set(data.map((o) => o.agent_id))];
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, email, full_name, role")
          .in("id", agentIds);

        return data.map((order) => {
          const agentProfile = profiles?.find((p) => p.id === order.agent_id);
          return {
            ...order,
            profiles: agentProfile ? { email: agentProfile.email, full_name: agentProfile.full_name } : undefined,
            _isSubAgent: false,
            _parentAgentName: undefined,
          };
        }) as AfaOrder[];
      }

      return data as AfaOrder[];
    },
    enabled: !!user?.id && canAccess,
  });

  const updateStatusMutation = useMutation({
    mutationFn: async ({ orderId, status }: { orderId: string; status: string }) => {
      if (!canManage) {
        throw new Error("Only super admins can update AFA orders.");
      }
      const { error } = await supabase
        .from("afa_orders")
        .update({ status })
        .eq("id", orderId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Order status updated" });
      queryClient.invalidateQueries({ queryKey: ["admin-afa-orders"] });
      setSelectedOrder(null);
    },
    onError: (error) => {
      toast({ title: "Error updating status", description: error.message, variant: "destructive" });
    },
  });

  const bulkCompleteProcessingMutation = useMutation({
    mutationFn: async (orderIds: string[]) => {
      if (!canManage) throw new Error("Only super admins can update AFA orders.");
      const { error } = await supabase
        .from("afa_orders")
        .update({ status: "completed" })
        .in("id", orderIds);
      if (error) throw error;
      return orderIds.length;
    },
    onSuccess: (count) => {
      toast({ title: `${count} order(s) marked as Registered` });
      queryClient.invalidateQueries({ queryKey: ["admin-afa-orders"] });
    },
    onError: (error) => {
      toast({ title: "Bulk update failed", description: error.message, variant: "destructive" });
    },
  });

  const filteredOrders = (orders || [])
    .filter((order) => {
      const searchLower = searchTerm.toLowerCase();
      return (
        order.id.toLowerCase().includes(searchLower) ||
        order.customer_name.toLowerCase().includes(searchLower) ||
        order.customer_phone.toLowerCase().includes(searchLower) ||
        order.card_id.toLowerCase().includes(searchLower) ||
        order.profiles?.email?.toLowerCase().includes(searchLower) ||
        order.profiles?.full_name?.toLowerCase().includes(searchLower)
      );
    })
    .sort((a, b) => {
      if (sortField === "created_at") {
        return sortDir === "desc"
          ? new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          : new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      if (sortField === "amount") {
        return sortDir === "desc" ? b.amount - a.amount : a.amount - b.amount;
      }
      return 0;
    });

  const pendingOrders = filteredOrders.filter((o) => o.status === "pending");
  const processingOrders = filteredOrders.filter((o) => o.status === "processing");
  const completedOrders = filteredOrders.filter((o) => o.status === "completed");
  const failedOrders = filteredOrders.filter((o) => o.status === "failed");

  const totalSales = filteredOrders.reduce((acc, o) => acc + Number(o.amount || 0), 0);

  const handleExport = () => {
    const exportData = filteredOrders.map((order) => ({
      "Order ID": order.id,
      Date: format(new Date(order.created_at), "yyyy-MM-dd HH:mm"),
      Agent: order.profiles?.full_name || order.profiles?.email || "N/A",
      "Customer Name": order.customer_name,
      "Customer Phone": order.customer_phone,
      Region: order.region,
      Occupation: order.occupation,
      "Card Type": order.card_type,
      "Card ID": order.card_id,
      Amount: order.amount,
      Commission: order.commission_earned || 0,
      Status: order.status,
      Source: order.source === 'storefront' ? 'Storefront' : 'Agent',
    }));

    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "AFA Orders");
    XLSX.writeFile(wb, `afa_orders_${format(new Date(), "yyyy-MM-dd")}.xlsx`);
    toast({ title: "Export complete", description: `Exported ${exportData.length} orders` });
  };

  const toggleSort = (field: "created_at" | "amount") => {
    if (sortField === field) {
      setSortDir(sortDir === "desc" ? "asc" : "desc");
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "completed":
        return (
          <span className="orders-status-badge orders-badge--completed">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            Registered
          </span>
        );
      case "processing":
        return (
          <span className="orders-status-badge orders-badge--processing">
            <RefreshCw className="h-3.5 w-3.5 shrink-0 animate-spin opacity-80" aria-hidden />
            Processing
          </span>
        );
      case "pending":
        return (
          <span className="orders-status-badge orders-badge--pending">
            <Clock className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            Pending
          </span>
        );
      case "failed":
        return (
          <span className="orders-status-badge orders-badge--failed">
            <XCircle className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            Failed
          </span>
        );
      default:
        return (
          <span className="orders-status-badge orders-badge--muted">
            <Clock className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            {status}
          </span>
        );
    }
  };

  const tabOrders = (() => {
    switch (activeTab) {
      case "pending":
        return pendingOrders;
      case "processing":
        return processingOrders;
      case "completed":
        return completedOrders;
      case "failed":
        return failedOrders;
      default:
        return filteredOrders;
    }
  })();

  const formatGhs = (amount: number) =>
    `GHS ${Number(amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  if (!canAccess) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="glass max-w-md">
          <CardContent className="pt-6 text-center">
            <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">Access Denied</h2>
            <p className="text-muted-foreground">Only Admins and Super Admins can access this page.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const formatAfaOrderForCopy = (order: AfaOrder) => {
    return [
      `Name: ${order.customer_name}`,
      `Contact: ${order.customer_phone}`,
      `Region: ${order.region}`,
      `Occupation: ${order.occupation}`,
      `Card Type: ${order.card_type}`,
      `Card ID: ${order.card_id}`,
    ].join(", ");
  };

  const copyOrderDetails = async (order: AfaOrder, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(formatAfaOrderForCopy(order));
      toast({ title: "Copied!", description: "Order details copied to clipboard" });
    } catch {
      toast({ title: "Error", description: "Failed to copy", variant: "destructive" });
    }
  };

  const copyAllOrders = async () => {
    // Only copy pending orders
    const ordersToCopy = pendingOrders;
    if (ordersToCopy.length === 0) {
      toast({ title: "No pending orders to copy", description: "There are no pending AFA orders." });
      return;
    }

    try {
      const allDetails = ordersToCopy.map(formatAfaOrderForCopy).join("\n\n");
      await navigator.clipboard.writeText(allDetails);
      
      // Move copied pending orders to processing
      const pendingIds = ordersToCopy.map(o => o.id);
      const { error } = await supabase
        .from("afa_orders")
        .update({ status: "processing" })
        .in("id", pendingIds);
      
      if (error) {
        console.error("Failed to update status:", error);
        toast({ title: "Copied!", description: `${ordersToCopy.length} order(s) copied but failed to update status.`, variant: "destructive" });
      } else {
        queryClient.invalidateQueries({ queryKey: ["admin-afa-orders"] });
        toast({ title: "Copied & moved to Processing!", description: `${ordersToCopy.length} pending order(s) copied and moved to processing.` });
      }
    } catch {
      toast({ title: "Error", description: "Failed to copy orders", variant: "destructive" });
    }
  };

  const handleQuickStatusChange = (order: AfaOrder, status: string, e: React.MouseEvent) => {
    e.stopPropagation();
    updateStatusMutation.mutate({ orderId: order.id, status });
  };

  const OrderRow = ({ order }: { order: AfaOrder }) => (
    <div
      className="afa-order-row group"
      onClick={() => setSelectedOrder(order)}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          setSelectedOrder(order);
        }
      }}
      role="button"
      tabIndex={0}
    >
      <div className="afa-order-row-main">
        <div className="afa-order-network-icon">
          <img src={mtnIcon} alt="MTN AFA" className="h-6 w-6 object-contain" />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm font-semibold text-[#566a7f]">#{order.id.slice(0, 8)}</span>
            {getStatusBadge(order.status)}
            {order.source === "storefront" && <OrderSourceBadge source="storefront" />}
          </div>
          <p className="mt-1 truncate text-sm font-medium text-[#697a8d]">
            {order.customer_name}
            <span className="mx-1.5 text-[#a1acb8]">·</span>
            {order.customer_phone}
          </p>
          <p className="mt-0.5 truncate text-xs text-[#a1acb8] sm:hidden">
            {order.card_type} · {order.card_id}
          </p>
        </div>
      </div>

      <div className="afa-order-row-meta">
        <div className="text-left sm:text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#a1acb8] sm:hidden">Amount</p>
          <p className="text-base font-bold tabular-nums text-[#566a7f]">{formatGhs(order.amount)}</p>
          <p className="text-xs font-medium text-emerald-600">
            +{formatGhs(Number(order.commission_earned || 0))} commission
          </p>
        </div>
        <div className="text-left sm:text-right">
          <p className="text-[10px] font-semibold uppercase tracking-wide text-[#a1acb8] sm:hidden">Date</p>
          <p className="text-sm font-medium text-[#697a8d]">{format(new Date(order.created_at), "MMM dd, yyyy")}</p>
          <p className="text-xs text-[#a1acb8]">{format(new Date(order.created_at), "HH:mm")}</p>
        </div>
      </div>

      <div className="afa-order-row-actions" onClick={(e) => e.stopPropagation()}>
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 rounded-lg border border-[#e4e6ef] bg-white text-[#697a8d] hover:bg-[#f5f5f9] hover:text-[#566a7f]"
          onClick={(e) => copyOrderDetails(order, e)}
          title="Copy details"
        >
          <Copy className="h-4 w-4" />
        </Button>
        {canManage && order.status === "pending" && (
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-lg border border-blue-200 bg-blue-50 text-blue-600 hover:bg-blue-100"
            onClick={(e) => handleQuickStatusChange(order, "processing", e)}
            disabled={updateStatusMutation.isPending}
            title="Mark as processing"
          >
            <RefreshCw className="h-4 w-4" />
          </Button>
        )}
        {canManage && order.status === "processing" && (
          <Button
            variant="ghost"
            size="icon"
            className="h-9 w-9 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-600 hover:bg-emerald-100"
            onClick={(e) => handleQuickStatusChange(order, "completed", e)}
            disabled={updateStatusMutation.isPending}
            title="Mark as registered"
          >
            <CheckCheck className="h-4 w-4" />
          </Button>
        )}
        <Button
          variant="ghost"
          size="icon"
          className="h-9 w-9 rounded-lg border border-[#e4e6ef] bg-white text-[#697a8d] hover:bg-[#f97316]/10 hover:text-[#f97316]"
          onClick={() => setSelectedOrder(order)}
          title="View details"
        >
          <Eye className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );

  return (
    <div className="orders-sneat-page w-full min-w-0 space-y-5 sm:space-y-6 animate-fade-in pb-8">
      <div className="orders-heading">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#FFCC00]/30 bg-[#FFCC00]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-amber-800">
            <img src={mtnIcon} alt="" className="h-4 w-4" />
            MTN AFA
          </div>
          <p className="text-sm text-[#697a8d] mt-2">
            {isSuperAdmin
              ? "Manage registration orders across all agents"
              : "View and track your registration orders"}
          </p>
        </div>
        <div className="orders-heading-actions flex-wrap w-full sm:w-auto">
          <Button
            variant="outline"
            className="h-10 flex-1 sm:flex-none rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={copyAllOrders}
            disabled={pendingOrders.length === 0}
          >
            <Copy className="h-4 w-4 mr-2" />
            Copy Pending ({pendingOrders.length})
          </Button>
          <Button
            className="h-10 flex-1 sm:flex-none rounded-lg bg-[#f97316] hover:bg-[#ea580c] text-white"
            onClick={handleExport}
          >
            <Download className="h-4 w-4 mr-2" />
            Export Orders
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-amber-50 to-white p-4 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-[#FFCC00]" />
          <div className="flex items-center justify-between">
            <div className="h-10 w-10 rounded-xl bg-[#FFCC00] flex items-center justify-center shadow-sm">
              <img src={mtnIcon} alt="" className="h-6 w-6 object-contain" />
            </div>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">All</span>
          </div>
          <p className="mt-3 text-xs font-medium text-slate-500">Total Orders</p>
          <p className="text-xl font-bold text-slate-800">{filteredOrders.length}</p>
        </div>
        <div className="rounded-2xl border border-amber-100 bg-gradient-to-br from-orange-50 to-white p-4 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-amber-500" />
          <div className="flex items-center justify-between">
            <div className="h-10 w-10 rounded-xl bg-amber-500 flex items-center justify-center text-white shadow-sm">
              <Clock className="h-5 w-5" />
            </div>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">Queue</span>
          </div>
          <p className="mt-3 text-xs font-medium text-slate-500">Pending</p>
          <p className="text-xl font-bold text-slate-800">{pendingOrders.length}</p>
        </div>
        <div className="rounded-2xl border border-emerald-100 bg-gradient-to-br from-emerald-50 to-white p-4 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-emerald-500" />
          <div className="flex items-center justify-between">
            <div className="h-10 w-10 rounded-xl bg-emerald-500 flex items-center justify-center text-white shadow-sm">
              <CheckCircle className="h-5 w-5" />
            </div>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-700">Done</span>
          </div>
          <p className="mt-3 text-xs font-medium text-slate-500">Registered</p>
          <p className="text-xl font-bold text-slate-800">{completedOrders.length}</p>
        </div>
        <div className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-4 shadow-sm relative overflow-hidden">
          <div className="absolute top-0 left-0 right-0 h-1 bg-[#f97316]" />
          <div className="flex items-center justify-between">
            <div className="h-10 w-10 rounded-xl bg-[#f97316] flex items-center justify-center text-white shadow-sm">
              <TrendingUp className="h-5 w-5" />
            </div>
            <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">Sales</span>
          </div>
          <p className="mt-3 text-xs font-medium text-slate-500">Total Sales</p>
          <p className="text-xl font-bold text-slate-800">{formatGhs(totalSales)}</p>
        </div>
      </div>

      <form
        className="orders-filter-card"
        onSubmit={(e) => {
          e.preventDefault();
        }}
      >
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a1acb8]" />
            <Input
              placeholder="Search by name, phone, card ID, or order ID..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pl-9 h-11 rounded-lg border-[#d9dee3] text-sm focus-visible:ring-[#f97316]/25"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-11 w-full sm:w-40 rounded-lg border-[#d9dee3]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="processing">Processing</SelectItem>
                <SelectItem value="completed">Registered</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <Calendar className="h-4 w-4 shrink-0 text-[#a1acb8]" />
              <Input
                type="date"
                value={dateFrom}
                onChange={(e) => setDateFrom(e.target.value)}
                className="h-11 w-full sm:w-36 rounded-lg border-[#d9dee3]"
              />
              <span className="text-[#a1acb8] text-sm">to</span>
              <Input
                type="date"
                value={dateTo}
                onChange={(e) => setDateTo(e.target.value)}
                className="h-11 w-full sm:w-36 rounded-lg border-[#d9dee3]"
              />
            </div>
          </div>
        </div>
      </form>

      <div className="sneat-pill-tabs flex-wrap">
        {(
          [
            { id: "all" as const, label: "All", count: filteredOrders.length, icon: FileCheck },
            { id: "pending" as const, label: "Pending", count: pendingOrders.length, icon: Clock },
            { id: "processing" as const, label: "Processing", count: processingOrders.length, icon: RefreshCw },
            { id: "completed" as const, label: "Registered", count: completedOrders.length, icon: CheckCircle },
            { id: "failed" as const, label: "Failed", count: failedOrders.length, icon: XCircle },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          return (
            <button
              key={tab.id}
              type="button"
              className={cn("sneat-pill-tab", activeTab === tab.id && "is-active")}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon className="h-4 w-4" />
              {tab.label}
              <span className={cn("orders-pill-count", activeTab === tab.id && "orders-pill-count--active")}>
                {tab.count}
              </span>
            </button>
          );
        })}
        {canManage && activeTab === "processing" && processingOrders.length > 0 && (
          <button
            type="button"
            className="sneat-pill-tab sneat-pill-tab--success"
            onClick={() => bulkCompleteProcessingMutation.mutate(processingOrders.map((o) => o.id))}
            disabled={bulkCompleteProcessingMutation.isPending}
          >
            {bulkCompleteProcessingMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCheck className="h-4 w-4" />
            )}
            Complete All ({processingOrders.length})
          </button>
        )}
      </div>

      <div className="orders-table-card">
        <div className="orders-table-toolbar">
          <div>
            <h5>AFA Orders</h5>
            <small>{tabOrders.length} order{tabOrders.length === 1 ? "" : "s"} shown</small>
          </div>
          <div className="orders-table-actions">
            <button type="button" onClick={() => toggleSort("amount")} title="Sort by amount">
              <ArrowUpDown className="h-4 w-4" />
            </button>
            <button type="button" onClick={() => toggleSort("created_at")} title="Sort by date">
              <Calendar className="h-4 w-4" />
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-16">
            <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
          </div>
        ) : tabOrders.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
            <div className="h-14 w-14 rounded-2xl bg-[#FFCC00]/15 flex items-center justify-center mb-4">
              <img src={mtnIcon} alt="" className="h-8 w-8 opacity-40" />
            </div>
            <p className="text-sm font-semibold text-[#566a7f]">No AFA orders found</p>
            <p className="mt-1 text-xs text-[#a1acb8] max-w-sm">
              {activeTab === "all"
                ? "Orders from agents and storefront will appear here."
                : `No ${activeTab === "completed" ? "registered" : activeTab} orders match your filters.`}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-[#e4e6ef]">
            {tabOrders.map((order) => (
              <OrderRow key={order.id} order={order} />
            ))}
          </div>
        )}
      </div>

      {/* Order Details Dialog */}
      <Dialog open={!!selectedOrder} onOpenChange={() => setSelectedOrder(null)}>
        <DialogContent className="max-w-lg rounded-2xl border-[#e4e6ef] p-0 overflow-hidden">
          <DialogHeader className="border-b border-[#e4e6ef] bg-gradient-to-r from-[#FFCC00]/10 to-white px-6 py-4">
            <DialogTitle className="flex items-center gap-3 text-[#566a7f]">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#FFCC00] shadow-sm">
                <img src={mtnIcon} alt="" className="h-6 w-6 object-contain" />
              </span>
              AFA Order Details
            </DialogTitle>
          </DialogHeader>
          {selectedOrder && (
            <div className="space-y-4 px-6 py-5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-[#a1acb8]">Order ID</span>
                <span className="font-mono text-sm font-semibold text-[#566a7f]">#{selectedOrder.id.slice(0, 8)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-sm text-[#a1acb8]">Status</span>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  {getStatusBadge(selectedOrder.status)}
                  {selectedOrder.source === "storefront" && <OrderSourceBadge source="storefront" />}
                </div>
              </div>
              <div className="rounded-xl border border-[#e4e6ef] bg-[#f8f9fa] p-4 space-y-3">
                <div className="flex items-center gap-3">
                  <User className="h-4 w-4 text-[#a1acb8]" />
                  <span className="text-sm font-medium text-[#566a7f]">{selectedOrder.customer_name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <Phone className="h-4 w-4 text-[#a1acb8]" />
                  <span className="text-sm text-[#697a8d]">{selectedOrder.customer_phone}</span>
                </div>
                <div className="flex items-center gap-3">
                  <MapPin className="h-4 w-4 text-[#a1acb8]" />
                  <span className="text-sm text-[#697a8d]">{selectedOrder.region}</span>
                </div>
                <div className="flex items-center gap-3">
                  <Briefcase className="h-4 w-4 text-[#a1acb8]" />
                  <span className="text-sm text-[#697a8d]">{selectedOrder.occupation}</span>
                </div>
                <div className="flex items-center gap-3">
                  <CreditCard className="h-4 w-4 text-[#a1acb8]" />
                  <span className="text-sm text-[#697a8d]">
                    {selectedOrder.card_type} · {selectedOrder.card_id}
                  </span>
                </div>
              </div>

              <Button
                variant="outline"
                className="w-full h-10 rounded-lg border-[#d9dee3]"
                onClick={(e) => copyOrderDetails(selectedOrder, e)}
              >
                <Copy className="h-4 w-4 mr-2" />
                Copy Order Details
              </Button>

              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-xl border border-[#e4e6ef] bg-white p-3">
                  <p className="text-xs text-[#a1acb8]">Amount</p>
                  <p className="text-lg font-bold text-[#566a7f]">{formatGhs(selectedOrder.amount)}</p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                  <p className="text-xs text-emerald-700/70">Commission</p>
                  <p className="text-lg font-bold text-emerald-700">
                    +{formatGhs(Number(selectedOrder.commission_earned || 0))}
                  </p>
                </div>
              </div>

              <div className="rounded-xl border border-[#e4e6ef] bg-[#f8f9fa] px-4 py-3 space-y-2 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#a1acb8]">Agent</span>
                  <span className="font-medium text-[#566a7f] text-right">
                    {selectedOrder.profiles?.full_name || selectedOrder.profiles?.email || "N/A"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[#a1acb8]">Date</span>
                  <span className="text-[#697a8d]">
                    {format(new Date(selectedOrder.created_at), "MMM dd, yyyy HH:mm")}
                  </span>
                </div>
              </div>
              {canManage && selectedOrder.status === "pending" && (
                <div className="flex gap-2 pt-1">
                  <Button
                    className="flex-1 h-10 rounded-lg bg-[#f97316] hover:bg-[#ea580c]"
                    onClick={() => updateStatusMutation.mutate({ orderId: selectedOrder.id, status: "processing" })}
                    disabled={updateStatusMutation.isPending}
                  >
                    <RefreshCw className="h-4 w-4 mr-2" />
                    Mark Processing
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1 h-10 rounded-lg"
                    onClick={() => updateStatusMutation.mutate({ orderId: selectedOrder.id, status: "failed" })}
                    disabled={updateStatusMutation.isPending}
                  >
                    <XCircle className="h-4 w-4 mr-2" />
                    Mark Failed
                  </Button>
                </div>
              )}
              {canManage && selectedOrder.status === "processing" && (
                <div className="flex gap-2 pt-1">
                  <Button
                    className="flex-1 h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                    onClick={() => updateStatusMutation.mutate({ orderId: selectedOrder.id, status: "completed" })}
                    disabled={updateStatusMutation.isPending}
                  >
                    <CheckCircle className="h-4 w-4 mr-2" />
                    Mark Registered
                  </Button>
                  <Button
                    variant="destructive"
                    className="flex-1 h-10 rounded-lg"
                    onClick={() => updateStatusMutation.mutate({ orderId: selectedOrder.id, status: "failed" })}
                    disabled={updateStatusMutation.isPending}
                  >
                    <XCircle className="h-4 w-4 mr-2" />
                    Mark Failed
                  </Button>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
