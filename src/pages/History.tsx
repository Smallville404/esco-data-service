import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import {
  ShoppingCart,
  CheckCircle2,
  Clock,
  XCircle,
  FileSpreadsheet,
  MessageCircle,
  Eye,
  RefreshCw,
  Banknote,
  Calendar,
  Search,
  Loader2,
  Columns3,
  Printer,
  MoreHorizontal,
  Copy,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ALL_COMMISSION_FILTER } from "@/lib/commissionFilters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format, startOfDay, subDays } from "date-fns";
import mtnIcon from "@/assets/networks/mtn.svg";
import telecelIcon from "@/assets/networks/telecel.svg";
import atIcon from "@/assets/networks/at.svg";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { isAfaWalletTransaction, isPendingOrderStatus } from "@/lib/orderHistory";

interface Purchase {
  id: string;
  amount: number;
  status: string;
  phone_number: string | null;
  created_at: string;
  type: string;
  reference: string | null;
  channel?: string | null;
  source?: string | null;
  commission_earned_by_parent?: number | null;
  balance_before?: number | null;
  balance_after?: number | null;
  data_plans: {
    size_gb: number;
    networks: {
      name: string;
    };
  } | null;
}

const networkIcons: Record<string, string> = {
  mtn: mtnIcon,
  telecel: telecelIcon,
  at: atIcon,
  ishare: atIcon,
  bigtime: atIcon,
};

function OrderHistoryFormCard({
  order,
  onPreview,
}: {
  order: Purchase;
  onPreview: () => void;
}) {
  const networkName = order.data_plans?.networks?.name || "Unknown";
  const icon = getNetworkIconStatic(networkName);
  return (
    <div
      role="button"
      tabIndex={0}
      className="orders-form-card cursor-pointer rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:bg-slate-50/80"
      onClick={onPreview}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onPreview();
        }
      }}
    >
      <div className="orders-mobile-row">
        <span>Date Submitted</span>
        <strong>{format(new Date(order.created_at), "MMM dd, yyyy HH:mm")}</strong>
      </div>
      <div className="orders-mobile-row">
        <span>Recipient</span>
        <strong>{order.phone_number ?? "N/A"}</strong>
      </div>
      <div className="orders-mobile-row">
        <span>Network</span>
        <strong className="inline-flex items-center gap-2 text-right">
          {icon && <img src={icon} alt="" className="h-4 w-4 rounded-full" />}
          {networkName}
        </strong>
      </div>
      <div className="orders-mobile-row">
        <span>Size</span>
        <strong>
          {(order.data_plans?.size_gb ?? 0) > 0
            ? `${order.data_plans?.size_gb} GB`
            : "N/A"}
        </strong>
      </div>
      <div className="orders-mobile-row">
        <span>Amount</span>
        <strong className="text-[#f97316]">
          <span className="text-[13px] font-medium text-[#7b8494]">GHS </span>
          {Number(order.amount).toFixed(2)}
        </strong>
      </div>
      <div className="orders-mobile-row">
        <span>Status</span>
        <OrderStatusBadge status={order.status} />
      </div>
      <div className="orders-mobile-row">
        <span>Order ID</span>
        <strong className="font-mono text-xs">#{order.id.slice(0, 10).toUpperCase()}</strong>
      </div>
      <div className="orders-mobile-row">
        <span>Source</span>
        <strong className="capitalize">{order.channel || "web"}</strong>
      </div>
      <div className="orders-mobile-row border-b-0 pb-0">
        <span>Actions</span>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="h-8 w-8 rounded-lg"
          onClick={(e) => {
            e.stopPropagation();
            onPreview();
          }}
        >
          <MoreHorizontal className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

function getNetworkIconStatic(name: string) {
  const lower = name?.toLowerCase() || "";
  if (lower.includes("mtn")) return networkIcons.mtn;
  if (lower.includes("telecel")) return networkIcons.telecel;
  if (lower.includes("at") || lower.includes("ishare") || lower.includes("bigtime")) return networkIcons.at;
  return null;
}

function OrderStatusBadge({ status }: { status: string }) {
  const isPending = status === "pending";
  const isProcessing = status === "processing";
  const label = isPending ? "Pending" : isProcessing ? "Processing" : status;

  return (
    <span
      className={cn(
        "orders-status-badge inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold normal-case tracking-normal",
        status === "completed" && "border-emerald-200 bg-emerald-100 text-emerald-700",
        isPending && "border-[#f97316] bg-[#f97316] text-white [&_svg]:text-white",
        isProcessing && "border-amber-200 bg-amber-100 text-amber-700 [&_svg]:text-amber-700",
        status === "failed" && "border-red-200 bg-red-100 text-red-700",
        status === "cancelled" && "border-slate-200 bg-slate-100 text-slate-600",
        !["completed", "pending", "processing", "failed", "cancelled"].includes(status) &&
          "border-border bg-muted text-muted-foreground",
      )}
    >
      {(isPending || isProcessing) && <Clock className="h-3 w-3 shrink-0 animate-spin" />}
      {label}
    </span>
  );
}

function OrderSourceBadge({ source }: { source: string }) {
  const normalized = source.toLowerCase();
  return (
    <span
      className={cn(
        "inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
        normalized === "api" && "bg-violet-100 text-violet-700",
        normalized === "web" && "bg-cyan-100 text-cyan-700",
        normalized === "storefront" && "bg-amber-100 text-amber-700",
        normalized === "ussd" && "bg-emerald-100 text-emerald-700",
        !["api", "web", "storefront", "ussd"].includes(normalized) && "bg-slate-100 text-slate-600",
      )}
    >
      {source}
    </span>
  );
}


export default function History() {
  const queryClient = useQueryClient();
  const { user, profile, role } = useAuth();
  const [statusFilter, setStatusFilter] = useState("all");
  const [networkFilter, setNetworkFilter] = useState("all");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [datePreset, setDatePreset] = useState<"today" | "yesterday" | "3days" | "custom">("today");
  const [startDate, setStartDate] = useState(() => format(startOfDay(new Date()), "yyyy-MM-dd"));
  const [endDate, setEndDate] = useState(() => format(new Date(), "yyyy-MM-dd"));

  const handleDatePresetChange = (preset: typeof datePreset) => {
    setDatePreset(preset);
    const today = new Date();
    if (preset === "today") {
      setStartDate(format(startOfDay(today), "yyyy-MM-dd"));
      setEndDate(format(today, "yyyy-MM-dd"));
    } else if (preset === "yesterday") {
      const yesterday = subDays(today, 1);
      setStartDate(format(startOfDay(yesterday), "yyyy-MM-dd"));
      setEndDate(format(yesterday, "yyyy-MM-dd"));
    } else if (preset === "3days") {
      setStartDate(format(startOfDay(subDays(today, 2)), "yyyy-MM-dd"));
      setEndDate(format(today, "yyyy-MM-dd"));
    } else {
      setStartDate("");
      setEndDate("");
    }
    setPage(1);
  };
  
  const [cancellingId, setCancellingId] = useState<string | null>(null);
  const [previewOrder, setPreviewOrder] = useState<Purchase | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [cancelConfirmOrder, setCancelConfirmOrder] = useState<Purchase | null>(null);
  const [regularCancelOrder, setRegularCancelOrder] = useState<Purchase | null>(null);

  const markOrderCancelled = (orderId: string) => {
    queryClient.setQueryData<Purchase[] | undefined>(["order-history", user?.id], (old) =>
      old
        ? old.map((order) =>
            order.id === orderId
              ? {
                  ...order,
                  status: "cancelled",
                }
              : order,
          )
        : old,
    );
  };
  const [cancelLoading, setCancelLoading] = useState(false);
  const [sortField, setSortField] = useState<"id" | "size" | "recipient" | "network" | "status" | "channel" | "amount" | "date">("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);
  const [searchQuery, setSearchQuery] = useState("");

  // Batch retrieval to bypass 1000 row limit
  const {
    data: purchaseOrders,
    isLoading: ordersLoading,
    isFetching: ordersFetching,
    refetch: refetchOrders,
    error: ordersError,
  } = useQuery({
    queryKey: ["order-history", user?.id],
    queryFn: async () => {
      const BATCH_SIZE = 1000;
      let allOrders: Purchase[] = [];
      let hasMore = true;
      let offset = 0;

      while (hasMore) {
        const { data, error } = await supabase
          .from("transactions")
          .select("*, data_plans(size_gb, networks(name))")
          .eq("user_id", user?.id)
          .eq("type", "purchase")
          .not("plan_id", "is", null)
          .order("created_at", { ascending: false })
          .range(offset, offset + BATCH_SIZE - 1);

        if (error) throw error;

        if (data && data.length > 0) {
          allOrders = [...allOrders, ...(data as Purchase[])];
          offset += BATCH_SIZE;
          hasMore = data.length === BATCH_SIZE;
        } else {
          hasMore = false;
        }
      }

      // Fallback: if no orders with plan_id, try without that filter
      if (allOrders.length === 0) {
        offset = 0;
        hasMore = true;
        while (hasMore) {
          const { data, error } = await supabase
            .from("transactions")
            .select("*, data_plans(size_gb, networks(name))")
            .eq("user_id", user?.id)
            .eq("type", "purchase")
            .order("created_at", { ascending: false })
            .range(offset, offset + BATCH_SIZE - 1);

          if (error) throw error;

          if (data && data.length > 0) {
            allOrders = [...allOrders, ...(data as Purchase[])];
            offset += BATCH_SIZE;
            hasMore = data.length === BATCH_SIZE;
          } else {
            hasMore = false;
          }
        }
      }

      return allOrders.filter((order) => !isAfaWalletTransaction(order));
    },
    enabled: !!user?.id,
    staleTime: 60000, // 1 minute
  });

  const orders = purchaseOrders ?? [];

  // Fetch commission transactions to match with storefront orders (batch retrieval)
  const { data: commissionTransactions } = useQuery({
    queryKey: ["agent-commissions", user?.id],
    queryFn: async () => {
      // Query for storefront commission credits - support both new and legacy formats
      // New: type='credit' with source='storefront'
      // Legacy: type='commission' with reference like 'SF_COMM_%'
      const BATCH_SIZE = 1000;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      let allCommissions: any[] = [];
      let hasMore = true;
      let offset = 0;

      while (hasMore) {
        const { data, error } = await supabase
          .from("transactions")
          .select("*")
          .eq("user_id", user?.id)
          .or(ALL_COMMISSION_FILTER)
          .order("created_at", { ascending: false })
          .range(offset, offset + BATCH_SIZE - 1);

        if (error) throw error;

        if (data && data.length > 0) {
          allCommissions = [...allCommissions, ...data];
          offset += BATCH_SIZE;
          hasMore = data.length === BATCH_SIZE;
        } else {
          hasMore = false;
        }
      }

      return allCommissions;
    },
    enabled: !!user?.id,
    staleTime: 60000,
  });

  // Create a map of storefront order transaction IDs to their commission amounts.
  // Supports all commission reference patterns:
  // - SF_COMM_{order_id}         → storefront commission
  // - SF_ADMIN_COMM_{order_id}   → admin commission from storefront sale
  // - SF_GP_COMM_{order_id}      → grandparent commission from storefront sale
  // - COMM_CASCADE_{tx_id}       → cascade commission from purchase
  // - COMM_{tx_id}               → legacy cascade commission
  const commissionMap = useMemo(() => {
    const map: Record<string, number> = {};
    commissionTransactions?.forEach((tx) => {
      if (!tx.reference) return;
      // Strip all known prefixes to get the underlying order/transaction ID
      const strippedId = tx.reference
        .replace(/^SF_COMM_/, "")
        .replace(/^SF_ADMIN_COMM_/, "")
        .replace(/^SF_GP_COMM_/, "")
        .replace(/^COMM_CASCADE_/, "")
        .replace(/^COMM_/, "")
        // Remove trailing description text (COMM_CASCADE_ refs have " - Commission received..." suffix)
        .split(" - ")[0]
        .split(" -")[0]
        .trim();
      if (strippedId) {
        // Sum commissions in case of multiple entries for the same order
        map[strippedId] = (map[strippedId] || 0) + Number(tx.amount);
      }
    });
    return map;
  }, [commissionTransactions]);

  // Fetch parent user for support
  const { data: parentAdmin } = useQuery({
    queryKey: ["parent-admin", profile?.parent_id],
    queryFn: async () => {
      if (!profile?.parent_id) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("id", profile.parent_id)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.parent_id,
  });

  const getNetworkIcon = (name: string) => {
    const lower = name?.toLowerCase() || "";
    if (lower.includes("mtn")) return networkIcons.mtn;
    if (lower.includes("telecel")) return networkIcons.telecel;
    if (lower.includes("at") || lower.includes("ishare") || lower.includes("bigtime")) return networkIcons.at;
    return null;
  };

  // Fetch platform support phone for admins to report to Super Admin
  const { data: platformSupportPhone } = useQuery({
    queryKey: ["platform-support-phone"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("value")
        .eq("key", "default_support_phone")
        .single();
      if (error) return null;
      const raw = data?.value;
      if (typeof raw === "string") return raw.replace(/^"|"$/g, "").trim() || null;
      return raw != null ? String(raw).trim() || null : null;
    },
    enabled: role === "admin",
  });

  const handleReportOrder = (order: Purchase) => {
    const rawPhone =
      typeof platformSupportPhone === "string"
        ? platformSupportPhone.replace(/^"|"$/g, "").trim()
        : platformSupportPhone != null
          ? String(platformSupportPhone).trim()
          : "";

    if (!rawPhone) {
      toast({
        title: "Support contact not available",
        description: "Platform support phone is not configured. Ask your super admin to set it in Platform Settings.",
        variant: "destructive",
      });
      return;
    }

    const networkName = order.data_plans?.networks?.name || "Unknown";
    const sizeGb = order.data_plans?.size_gb || 0;
    const orderDate = format(new Date(order.created_at), "dd/MM/yyyy, HH:mm:ss");

    const message =
      `*Issue Report: Order Not Received*\n\n` +
      `Order ID: #${order.id.slice(0, 6).toUpperCase()}\n` +
      `Network: ${networkName}\n` +
      `Data/Mins: ${sizeGb ? `${sizeGb} GB` : "N/A"}\n` +
      `Beneficiary:\n${order.phone_number || "N/A"}\n\n` +
      `Order Date: ${orderDate}`;

    const cleanPhone = rawPhone.replace(/\D/g, "");
    const whatsappUrl = `https://api.whatsapp.com/send/?phone=${cleanPhone}&text=${encodeURIComponent(message)}&type=phone_number&app_absent=0`;
    window.open(whatsappUrl, "_blank");
  };

  const handleRefresh = async () => {
    setRefreshing(true);
    try {
      await refetchOrders();
    } finally {
      setRefreshing(false);
    }
  };

  // Handle cancellation for regular (non-storefront) orders
  const handleCancelOrder = async (orderId: string) => {
    setCancellingId(orderId);
    try {
      const { data: tx, error: txError } = await supabase
        .from("transactions")
        .select("id, amount, status")
        .eq("id", orderId)
        .single();
      if (txError) throw txError;
      if (tx?.status !== "pending") {
        throw new Error("Only pending orders can be cancelled");
      }

      // IMPORTANT: Update transaction status FIRST to prevent race condition
      // with external-api-cron picking up the order between refund and status update
      const { data: cancelledTx, error: cancelError } = await supabase
        .from("transactions")
        .update({ 
          status: "cancelled",
          initiated_by: user?.id,
        })
        .eq("id", orderId)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();
      if (cancelError) throw cancelError;
      
      // If no row was updated, the order was already picked up by the processing system
      if (!cancelledTx) {
        throw new Error("Order is already being processed and cannot be cancelled");
      }

      // Now safely refund the wallet since the order is locked as cancelled
      const { data: walletRow, error: walletError } = await supabase
        .from("wallets")
        .select("balance")
        .eq("user_id", user?.id)
        .maybeSingle();
      if (walletError) throw walletError;

      const currentBalance = Number(walletRow?.balance ?? 0);
      const refundAmount = Number(tx?.amount ?? 0);
      const newBalance = currentBalance + refundAmount;

      const { error: walletUpdateError } = await supabase
        .from("wallets")
        .update({ balance: newBalance })
        .eq("user_id", user?.id);
      if (walletUpdateError) throw walletUpdateError;

      toast({
        title: "Order cancelled",
        description: `Refunded GHS ${refundAmount.toFixed(2)} to your wallet.`,
      });
      // Force refetch to get updated status from server
      await queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
      await queryClient.refetchQueries({ queryKey: ["order-history", user?.id] });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Could not cancel order.";
      toast({
        title: "Cancel failed",
        description: message,
        variant: "destructive",
      });
    } finally {
      setCancellingId(null);
    }
  };

  const confirmRegularCancel = async () => {
    if (!regularCancelOrder) return;
    await handleCancelOrder(regularCancelOrder.id);
    setRegularCancelOrder(null);
  };

  // Handle cancellation for storefront orders with commission validation
  const handleCancelStorefrontOrder = async () => {
    if (!cancelConfirmOrder) return;
    
    setCancelLoading(true);
    try {
      const orderRef = cancelConfirmOrder.reference;
      if (!orderRef) throw new Error("Order reference not found");
      
      // For storefront orders, we need to:
      // 1. Update the transaction status to cancelled
      // 2. Reverse any commission if credited (SF_COMM_{reference})
      // 3. Refund the agent's wallet (since they were debited for the order)
      
      // Check if commission was credited for this order
      const commissionRef = `SF_COMM_${orderRef}`;
      const { data: commissionTx } = await supabase
        .from("transactions")
        .select("id, amount")
        .eq("user_id", user?.id)
        .eq("type", "commission")
        .eq("reference", commissionRef)
        .maybeSingle();
      
      // Get wallet balance
      const { data: walletRow, error: walletError } = await supabase
        .from("wallets")
        .select("balance")
        .eq("user_id", user?.id)
        .maybeSingle();
      if (walletError) throw walletError;
      
      const currentBalance = Number(walletRow?.balance ?? 0);
      const commissionAmount = Number(commissionTx?.amount ?? 0);
      
      // If commission was credited, check if agent has enough balance to deduct it
      if (commissionAmount > 0 && currentBalance < commissionAmount) {
        throw new Error(`Insufficient balance to cover commission reversal. Required: GHS ${commissionAmount.toFixed(2)}, Available: GHS ${currentBalance.toFixed(2)}`);
      }
      
      // Calculate new balance: deduct commission if it was credited
      const orderAmount = Number(cancelConfirmOrder.amount);
      let newBalance = currentBalance;
      
      if (commissionAmount > 0) {
        // Deduct commission from wallet
        newBalance = currentBalance - commissionAmount;
        
        // Create commission reversal transaction with description
        await supabase.from("transactions").insert({
          user_id: user?.id,
          amount: commissionAmount,
          type: "debit",
          status: "completed",
          reference: `SF_REV_${orderRef}`,
          description: `Commission reversal - Storefront order cancelled`,
          balance_before: currentBalance,
          balance_after: newBalance,
          initiated_by: user?.id,
        });
      }
      
      // Refund the order amount to wallet
      newBalance = newBalance + orderAmount;
      
      // Update wallet balance
      const { error: walletUpdateError } = await supabase
        .from("wallets")
        .update({ balance: newBalance })
        .eq("user_id", user?.id);
      if (walletUpdateError) throw walletUpdateError;
      
      // Update transaction status to cancelled
      const { error: cancelError } = await supabase
        .from("transactions")
        .update({ status: "cancelled" })
        .eq("id", cancelConfirmOrder.id)
        .eq("status", "pending");
      if (cancelError) throw cancelError;
      
      markOrderCancelled(cancelConfirmOrder.id);
      
      toast({
        title: "Order cancelled",
        description: commissionAmount > 0
          ? `Refunded GHS ${orderAmount.toFixed(2)} to your wallet. Commission of GHS ${commissionAmount.toFixed(2)} was reversed.`
          : `Refunded GHS ${orderAmount.toFixed(2)} to your wallet.`,
      });
      
      // Force refetch to get updated status from server
      await queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
      await queryClient.refetchQueries({ queryKey: ["order-history", user?.id] });
      await queryClient.invalidateQueries({ queryKey: ["agent-commissions", user?.id] });
    } catch (error: unknown) {
      const message = error instanceof Error ? error.message : "Could not cancel order.";
      toast({
        title: "Cancel failed",
        description: message,
        variant: "destructive",
      });
    } finally {
      setCancelLoading(false);
      setCancelConfirmOrder(null);
    }
  };

  // Determine if an order is a storefront order
  const isStorefrontOrder = (order: Purchase) => order.source === "storefront";

  const filteredOrders = useMemo(
    () =>
      (orders || []).filter((order) => {
        const q = searchQuery.trim().toLowerCase();
        if (q) {
          const idMatch = order.id.toLowerCase().includes(q);
          const phoneMatch = order.phone_number?.toLowerCase().includes(q);
          if (!idMatch && !phoneMatch) return false;
        }
        if (statusFilter !== "all" && order.status !== statusFilter) return false;
        if (networkFilter !== "all") {
          const networkName = order.data_plans?.networks?.name?.toLowerCase() || "";
          const reference = (order.reference || "").toLowerCase();
          if (networkFilter === "data" && !order.data_plans) return false;
          if (networkFilter === "results" && !reference.includes("result")) return false;
          if (!["data", "results"].includes(networkFilter) && !networkName.includes(networkFilter)) return false;
        }
        if (sourceFilter !== "all") {
          const channel = (order.channel || "").toLowerCase();
          if (sourceFilter === "api" && channel !== "api") return false;
          if (sourceFilter === "web" && channel !== "web") return false;
          if (sourceFilter === "storefront" && order.source !== "storefront") return false;
          if (sourceFilter === "ussd" && channel !== "ussd") return false;
        }
        if (startDate && new Date(order.created_at) < new Date(startDate)) return false;
        if (endDate && new Date(order.created_at) > new Date(endDate + "T23:59:59")) return false;
        return true;
      }),
    [orders, searchQuery, statusFilter, networkFilter, sourceFilter, startDate, endDate],
  );

  const sortedOrders = useMemo(() => {
    const arr = [...filteredOrders];
    arr.sort((a, b) => {
      const dir = sortDir === "asc" ? 1 : -1;
      switch (sortField) {
        case "id":
          return dir * a.id.localeCompare(b.id);
        case "size":
          return dir * (((a.data_plans?.size_gb as number | undefined) ?? 0) - ((b.data_plans?.size_gb as number | undefined) ?? 0));
        case "recipient":
          return dir * (a.phone_number || "").localeCompare(b.phone_number || "");
        case "network":
          return dir * (a.data_plans?.networks?.name || "").localeCompare(b.data_plans?.networks?.name || "");
        case "status":
          return dir * (a.status || "").localeCompare(b.status || "");
        case "channel":
          return dir * (a.channel || "").localeCompare(b.channel || "");
        case "amount":
          return dir * (Number(a.amount) - Number(b.amount));
        case "date":
        default:
          return dir * (new Date(a.created_at).getTime() - new Date(b.created_at).getTime());
      }
    });
    return arr;
  }, [filteredOrders, sortField, sortDir]);

  const totalOrders = sortedOrders.length;
  const totalPages = Math.max(1, Math.ceil(totalOrders / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pagedOrders = sortedOrders.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  const completedCount = sortedOrders.filter((p) => p.status === "completed").length;
  const pendingCount = sortedOrders.filter((p) => isPendingOrderStatus(p.status)).length;
  const totalRevenue = sortedOrders
    .filter((p) => p.status === "completed")
    .reduce((acc, p) => acc + Number(p.amount), 0);

  const handleExport = () => {
    if (filteredOrders.length === 0) return;
    const headers = [
      "Order ID",
      "Beneficiary",
      "Status",
      "Network",
      "Data (GB)",
      "Amount",
      "Date",
      "Channel",
    ];
    const rows = filteredOrders.map((order) => [
      `#${order.id.slice(0, 6).toUpperCase()}`,
      order.phone_number || "",
      order.status,
      order.data_plans?.networks?.name || "",
      order.data_plans?.size_gb || 0,
      order.amount,
      new Date(order.created_at).toISOString(),
      order.channel || "web",
    ]);

    const csvContent = [headers.join(","), ...rows.map((row) => row.join(","))].join("\n");
    const blob = new Blob([csvContent], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `order-history-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
  };

  return (
    <>
    <div className="w-full min-w-0 space-y-5 sm:space-y-6 animate-fade-in orders-sneat-page">

      {/* Page Header */}
      <div className="orders-heading">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Orders</h1>
          <p className="text-sm text-muted-foreground mt-1">Monitor data bundles, results checker, API, and storefront orders.</p>
        </div>
        <div className="orders-heading-actions">
          <Button variant="outline">
            <Printer className="h-4 w-4 mr-2" />
            Print
          </Button>
          <Button onClick={handleExport}>
            <FileSpreadsheet className="h-4 w-4 mr-2" />
            Export
          </Button>
        </div>
      </div>

      {/* Summary Stats Cards */}
      <div className="orders-summary-grid">
        <div className="orders-summary-card total">
          <div className="flex items-center justify-between relative">
            <div>
              <p className="orders-summary-label">TOTAL ORDERS</p>
              <p className="orders-summary-value">{totalOrders.toLocaleString()}</p>
              <small className="orders-summary-meta">All tracked transactions</small>
            </div>
            <div className="orders-summary-icon">
              <ShoppingCart className="h-5 w-5 text-slate-600" />
            </div>
          </div>
        </div>

        <div className="orders-summary-card completed">
          <div className="flex items-center justify-between relative">
            <div>
              <p className="orders-summary-label">COMPLETED</p>
              <p className="orders-summary-value">{completedCount.toLocaleString()}</p>
              <small className="orders-summary-meta">Successfully delivered</small>
            </div>
            <div className="orders-summary-icon">
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            </div>
          </div>
        </div>

        <div className="orders-summary-card pending">
          <div className="flex items-center justify-between relative">
            <div>
              <p className="orders-summary-label">PENDING</p>
              <p className="orders-summary-value">{pendingCount.toLocaleString()}</p>
              <small className="orders-summary-meta">Awaiting processing</small>
            </div>
            <div className="orders-summary-icon">
              <Clock className="h-5 w-5 text-amber-600" />
            </div>
          </div>
        </div>

        <div className="orders-summary-card revenue">
          <div className="flex items-center justify-between relative">
            <div>
              <p className="orders-summary-label">
                {datePreset === "today" ? "Today's Sales" : datePreset === "yesterday" ? "Yesterday's Sales" : datePreset === "3days" ? "3-Day Sales" : "Total Sales"}
              </p>
              <p className="orders-summary-value">GHS {totalRevenue.toFixed(2)}</p>
              <small className="orders-summary-meta">For {format(new Date(), "MMM dd, yyyy")}</small>
            </div>
            <div className="orders-summary-icon">
              <Banknote className="h-5 w-5 text-indigo-600" />
            </div>
          </div>
        </div>
      </div>

      {/* Filters */}
      <form
        className="orders-filter-card"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
        }}
      >
        <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-3 gap-3 items-end">
          <div className="relative w-full col-span-2 lg:col-span-3">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by order ID, recipient..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-9 h-11 text-sm w-full"
            />
          </div>
          <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v)}>
            <SelectTrigger className="w-full h-11 text-sm">
              <SelectValue placeholder="All Statuses" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
              <SelectItem value="pending">Pending</SelectItem>
              <SelectItem value="processing">Processing</SelectItem>
              <SelectItem value="failed">Failed</SelectItem>
              <SelectItem value="cancelled">Cancelled</SelectItem>
            </SelectContent>
          </Select>
          <Select value={networkFilter} onValueChange={(v) => setNetworkFilter(v)}>
            <SelectTrigger className="w-full h-11 text-sm">
              <SelectValue placeholder="All Products" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Products</SelectItem>
              <SelectItem value="data">Data Bundle</SelectItem>
              <SelectItem value="results">Results Checker</SelectItem>
            </SelectContent>
          </Select>
          <Select value={sourceFilter} onValueChange={(v) => setSourceFilter(v)}>
            <SelectTrigger className="w-full h-11 text-sm">
              <SelectValue placeholder="All Sources" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Orders</SelectItem>
              <SelectItem value="api">API</SelectItem>
              <SelectItem value="web">Web</SelectItem>
              <SelectItem value="storefront">Storefront</SelectItem>
              <SelectItem value="ussd">USSD</SelectItem>
            </SelectContent>
          </Select>
          <div className="col-span-2 lg:col-span-3 flex flex-wrap items-center gap-2">
            <p className="text-xs text-muted-foreground font-medium mr-1">Period:</p>
            {([
              { value: "today", label: "Today" },
              { value: "yesterday", label: "Yesterday" },
              { value: "3days", label: "Last 3 Days" },
              { value: "custom", label: "Custom" },
            ] as const).map((preset) => (
              <Button
                key={preset.value}
                variant={datePreset === preset.value ? "default" : "outline"}
                size="sm"
                onClick={() => handleDatePresetChange(preset.value)}
                className="h-8 text-xs"
              >
                {preset.label}
              </Button>
            ))}
          </div>
          {datePreset === "custom" && (
            <>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground font-medium">Start Date</p>
                <div className="relative w-full">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="date"
                    value={startDate}
                    onChange={(e) => setStartDate(e.target.value)}
                    className="pl-9 h-11 text-sm w-full"
                    aria-label="Start Date"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground font-medium">End Date</p>
                <div className="relative w-full">
                  <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    type="date"
                    value={endDate}
                    onChange={(e) => setEndDate(e.target.value)}
                    className="pl-9 h-11 text-sm w-full"
                    aria-label="End Date"
                  />
                </div>
              </div>
            </>
          )}
          <Button type="submit" variant="outline" className="h-11 w-full lg:w-auto">
            <Search className="h-4 w-4 mr-2" />
            Filter
          </Button>
        </div>
      </form>

      {/* Order history — form-style list */}
      <div className="orders-table-card">
        <div className="orders-table-toolbar">
          <div>
            <h5>Order History</h5>
            <small>
              Showing {totalOrders === 0 ? 0 : (currentPage - 1) * pageSize + 1} to {Math.min(totalOrders, currentPage * pageSize)} of {totalOrders} entries
            </small>
          </div>
          <div className="orders-table-actions">
            <button type="button" title="Refresh" onClick={handleRefresh}>
              <RefreshCw className={cn("h-4 w-4", (ordersFetching || refreshing) && "animate-spin")} />
            </button>
            <button type="button" title="Columns">
              <Columns3 className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div className="orders-form-list p-3 sm:p-4 bg-slate-50/50">
          {ordersLoading ? (
            Array.from({ length: 4 }).map((_, idx) => (
              <div key={`skeleton-${idx}`} className="orders-form-card rounded-xl border border-slate-200 bg-white p-4 space-y-3">
                {Array.from({ length: 8 }).map((__, rowIdx) => (
                  <div key={rowIdx} className="h-4 w-full animate-pulse rounded bg-muted" />
                ))}
              </div>
            ))
          ) : ordersError ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center">
              <XCircle className="mx-auto h-10 w-10 text-muted-foreground/50" />
              <p className="mt-2 font-medium text-foreground">Unable to load orders</p>
              <p className="text-sm text-muted-foreground">
                {ordersError instanceof Error ? ordersError.message : "Please try again."}
              </p>
            </div>
          ) : pagedOrders.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-muted-foreground">
              <ShoppingCart className="mx-auto mb-2 h-10 w-10 text-muted-foreground/50" />
              No orders found. Try adjusting your filters.
            </div>
          ) : (
            <>
              <div className="hidden lg:block overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full min-w-[980px] text-sm">
                  <thead className="bg-slate-50">
                    <tr className="border-b border-slate-200">
                      <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">Date Submitted</th>
                      <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">Recipient</th>
                      <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">Network</th>
                      <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">Size</th>
                      <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">Amount</th>
                      <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">Status</th>
                      <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">Order ID</th>
                      <th className="px-4 py-3 text-left text-[11px] font-bold uppercase tracking-wide text-slate-500">Source</th>
                      <th className="px-4 py-3 text-right text-[11px] font-bold uppercase tracking-wide text-slate-500">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="bg-white">
                    {pagedOrders.map((order) => {
                      const networkName = order.data_plans?.networks?.name || "Unknown";
                      const icon = getNetworkIcon(networkName);
                      const orderSource = (order.channel || "web").toLowerCase();

                      return (
                        <tr key={order.id} className="border-b border-slate-200/80 hover:bg-slate-50/60">
                          <td className="px-4 py-3 text-slate-600">
                            {format(new Date(order.created_at), "MMM dd, yyyy HH:mm")}
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-700">
                            {order.phone_number ?? "N/A"}
                          </td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-2 font-semibold text-slate-700">
                              {icon && <img src={icon} alt="" className="h-4 w-4 rounded-full" />}
                              {networkName}
                            </span>
                          </td>
                          <td className="px-4 py-3 font-medium text-slate-700">
                            {(order.data_plans?.size_gb ?? 0) > 0
                              ? `${order.data_plans?.size_gb}GB`
                              : "N/A"}
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-800">
                            GHS {Number(order.amount).toFixed(2)}
                          </td>
                          <td className="px-4 py-3">
                            <OrderStatusBadge status={order.status} />
                          </td>
                          <td className="px-4 py-3 font-semibold text-slate-700">
                            ORD-{order.id.replace(/[^0-9]/g, "").slice(0, 7) || order.id.slice(0, 7).toUpperCase()}
                          </td>
                          <td className="px-4 py-3">
                            <OrderSourceBadge source={orderSource} />
                          </td>
                          <td className="px-4 py-3 text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon" className="h-8 w-8 rounded-lg">
                                  <MoreHorizontal className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end" className="w-44">
                                <DropdownMenuItem onClick={() => setPreviewOrder(order)}>
                                  <Eye className="mr-2 h-4 w-4" />
                                  Preview order
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={async () => {
                                    await navigator.clipboard.writeText(order.id);
                                    toast({ title: "Copied", description: "Order ID copied." });
                                  }}
                                >
                                  <Copy className="mr-2 h-4 w-4" />
                                  Copy order ID
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={handleRefresh}>
                                  <RefreshCw className="mr-2 h-4 w-4" />
                                  Retry status check
                                </DropdownMenuItem>
                                {order.status !== "pending" && order.status !== "processing" && (
                                  <DropdownMenuItem onClick={() => handleReportOrder(order)}>
                                    <MessageCircle className="mr-2 h-4 w-4" />
                                    Report issue
                                  </DropdownMenuItem>
                                )}
                                {order.status === "pending" && (
                                  <DropdownMenuItem
                                    className="text-destructive focus:text-destructive"
                                    onClick={() => {
                                      if (isStorefrontOrder(order)) {
                                        setCancelConfirmOrder(order);
                                      } else {
                                        setRegularCancelOrder(order);
                                      }
                                    }}
                                  >
                                    <XCircle className="mr-2 h-4 w-4" />
                                    Cancel order
                                  </DropdownMenuItem>
                                )}
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="space-y-3 lg:hidden">
                {pagedOrders.map((order) => (
                  <OrderHistoryFormCard
                    key={order.id}
                    order={order}
                    onPreview={() => setPreviewOrder(order)}
                  />
                ))}
              </div>
            </>
          )}
        </div>
      </div>
      <div className="orders-pagination">
        <p className="text-sm text-muted-foreground">
          Showing {totalOrders === 0 ? 0 : (currentPage - 1) * pageSize + 1} to {Math.min(totalOrders, currentPage * pageSize)} of {totalOrders} entries
        </p>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
          >
            Prev
          </Button>
          <span className="text-sm text-muted-foreground">
            Page {currentPage} of {totalPages}
          </span>
          <Button
            variant="outline"
            size="sm"
            disabled={currentPage === totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
          >
            Next
          </Button>
        </div>
      </div>
    </div>

    <Dialog open={!!previewOrder} onOpenChange={() => setPreviewOrder(null)}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Order Preview</DialogTitle>
          <DialogDescription>Review order details.</DialogDescription>
        </DialogHeader>
        {previewOrder && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-xs uppercase text-muted-foreground">Order ID</p>
                <p className="font-semibold">#{previewOrder.id.slice(0, 10).toUpperCase()}</p>
              </div>
              <OrderStatusBadge status={previewOrder.status} />
            </div>
            <Separator />
            <div className="grid grid-cols-2 gap-3 text-sm">
              <div>
                <p className="text-muted-foreground">Recipient</p>
                <p className="font-semibold">{previewOrder.phone_number ?? "N/A"}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Network</p>
                <p className="font-semibold">{previewOrder.data_plans?.networks?.name ?? "N/A"}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Size</p>
                <p className="font-semibold">
                  {(previewOrder.data_plans?.size_gb ?? 0) > 0
                    ? `${previewOrder.data_plans?.size_gb} GB`
                    : "N/A"}
                </p>
              </div>
              <div>
                <p className="text-muted-foreground">Amount</p>
                <p className="font-semibold">GHS {Number(previewOrder.amount).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Source</p>
                <p className="font-semibold capitalize">{previewOrder.channel || "web"}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Date</p>
                <p className="font-semibold">
                  {format(new Date(previewOrder.created_at), "MMM dd, yyyy HH:mm")}
                </p>
              </div>
            </div>
          </div>
        )}
        <DialogFooter className="flex-col sm:flex-row gap-2">
          <Button variant="outline" onClick={() => setPreviewOrder(null)}>
            Close
          </Button>
          {previewOrder && previewOrder.status !== "pending" && previewOrder.status !== "processing" && (
            <Button
              variant="secondary"
              onClick={() => {
                handleReportOrder(previewOrder);
              }}
            >
              <MessageCircle className="h-4 w-4 mr-2" />
              Report Order
            </Button>
          )}
          {previewOrder?.status === "pending" && (
            <Button
              variant="destructive"
              onClick={() => {
                if (isStorefrontOrder(previewOrder)) {
                  setPreviewOrder(null);
                  setCancelConfirmOrder(previewOrder);
                } else {
                  setPreviewOrder(null);
                  setRegularCancelOrder(previewOrder);
                }
              }}
              disabled={cancellingId === previewOrder?.id || cancelLoading}
            >
              <XCircle className="h-4 w-4 mr-2" />
              Cancel Order
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>

    <Dialog
      open={!!regularCancelOrder}
      onOpenChange={(open) => {
        if (!open) {
          setRegularCancelOrder(null);
        }
      }}
    >
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <XCircle className="h-5 w-5 text-destructive" />
            Confirm Cancellation
          </DialogTitle>
          <DialogDescription>
            Canceling this order will refund the amount to your wallet. This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        {regularCancelOrder && (
          <div className="space-y-3">
            <div className="grid grid-cols-2 gap-3 text-sm border rounded-lg p-3">
              <div>
                <p className="text-muted-foreground">Order ID</p>
                <p className="font-semibold">#{regularCancelOrder.id.slice(0, 10).toUpperCase()}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Amount</p>
                <p className="font-semibold text-blue-600">GHS {Number(regularCancelOrder.amount).toFixed(2)}</p>
              </div>
            </div>
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => setRegularCancelOrder(null)} disabled={cancellingId === regularCancelOrder?.id}>
            Keep Order
          </Button>
          <Button variant="destructive" onClick={confirmRegularCancel} disabled={cancellingId === regularCancelOrder?.id}>
            {cancellingId === regularCancelOrder?.id ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Cancelling...
              </>
            ) : (
              "Confirm Cancellation"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>

    {/* Storefront Order Cancel Confirmation Dialog */}
    <Dialog open={!!cancelConfirmOrder} onOpenChange={() => !cancelLoading && setCancelConfirmOrder(null)}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="text-destructive flex items-center gap-2">
            <XCircle className="h-5 w-5" />
            Cancel Customer Order
          </DialogTitle>
          <DialogDescription>
            This action requires confirmation.
          </DialogDescription>
        </DialogHeader>
        {cancelConfirmOrder && (
          <div className="space-y-4">
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 rounded-lg p-4">
              <p className="text-sm text-amber-800 dark:text-amber-200 font-medium mb-2">
                ⚠️ Important Notice
              </p>
              <ul className="text-sm text-amber-700 dark:text-amber-300 space-y-1 list-disc pl-4">
                <li>The customer will <strong>NOT</strong> be automatically refunded</li>
                <li>If commission was credited, it will be deducted from your wallet</li>
                <li>Refunds must be handled manually by your admin</li>
              </ul>
            </div>
            
            <div className="grid grid-cols-2 gap-3 text-sm border rounded-lg p-3">
              <div>
                <p className="text-muted-foreground">Order ID</p>
                <p className="font-semibold">#{cancelConfirmOrder.id.slice(0, 10).toUpperCase()}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Customer</p>
                <p className="font-semibold">{cancelConfirmOrder.phone_number}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Amount</p>
                <p className="font-semibold">GHS {Number(cancelConfirmOrder.amount).toFixed(2)}</p>
              </div>
              <div>
                <p className="text-muted-foreground">Commission</p>
                <p className="font-semibold text-green-600">
                  +GHS {(commissionMap[cancelConfirmOrder.reference || ""] || 0).toFixed(2)}
                </p>
              </div>
            </div>
          </div>
        )}
        <DialogFooter className="gap-2">
          <Button 
            variant="outline" 
            onClick={() => setCancelConfirmOrder(null)}
            disabled={cancelLoading}
          >
            Keep Order
          </Button>
          <Button
            variant="destructive"
            onClick={handleCancelStorefrontOrder}
            disabled={cancelLoading}
          >
            {cancelLoading ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Cancelling...
              </>
            ) : (
              "Confirm Cancellation"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
    </>
  );
}






