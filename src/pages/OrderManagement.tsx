import { useState, useMemo, useEffect, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import {
  Download,
  AlertTriangle,
  Loader2,
  ChevronDown,
  Clock,
  RefreshCw,
  Play,
  CheckCircle,
  XCircle,
  DollarSign,
  Ban,
  Pause,
  Search,
  Calendar,
  Filter,
  Trash2,
  RotateCcw,
  BarChart3,
  ClipboardCopy,
  ArrowLeft,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import * as XLSX from "xlsx";
import { useAuditLog } from "@/hooks/useAuditLog";
import { useIsMobile } from "@/hooks/use-mobile";

// Import refactored components
import { 
  OrderTable,
  OrderTableSkeleton,
  BulkActions,
  StorefrontCommissionBreakdown,
  EditOrderDialog,
  OrderDetailsDialog,
  normalizePhoneNumber,
  ORDER_STATUSES,
  REQUIRES_REASON,
  RISKY_TRANSITIONS,
  Transaction,
  OrderNote,
  OrderStatus
} from "@/components/orders";
import { OrderStatsModal } from "@/components/orders/OrderStatsModal";

const statusIcons = {
  pending: Clock,
  processing: RefreshCw,
  initiated: Play,
  in_progress: Loader2,
  completed: CheckCircle,
  failed: XCircle,
  refunded: DollarSign,
  cancelled: Ban,
  on_hold: Pause,
};

const NETWORK_OPTIONS = [
  { value: "all", label: "All Networks" },
  { value: "mtn", label: "MTN" },
  { value: "telecel", label: "Telecel" },
  { value: "ishare", label: "iShare" },
  { value: "bigtime", label: "Bigtime" },
];

const PAGE_SIZE_OPTIONS = [10, 25, 50, 100, 200, 500];

export type OrderManagementProps = {
  /** When set, only orders for this user are shown (super-admin user drill-down). */
  scopedUserId?: string;
  backHref?: string;
};

export default function OrderManagement({
  scopedUserId,
  backHref = "/user-management",
}: OrderManagementProps = {}) {
  const { role, user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { logEvent } = useAuditLog();
  const isMobile = useIsMobile();

  // State
  const [searchInput, setSearchInput] = useState(""); // Immediate input value
  const [searchTerm, setSearchTerm] = useState(""); // Debounced value for queries
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [showTrashed, setShowTrashed] = useState(false);
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortField, setSortField] = useState<"created_at" | "amount" | "network">("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");
  const [networkFilter, setNetworkFilter] = useState<string>("all");
  const [providerFilter, setProviderFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);

  // Debounce search input
  useEffect(() => {
    const timer = setTimeout(() => {
      setSearchTerm(searchInput);
    }, 400); // 400ms debounce
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Selection state
  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());

  // Dialog states
  const [selectedOrder, setSelectedOrder] = useState<Transaction | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isStatusChangeOpen, setIsStatusChangeOpen] = useState(false);
  const [isBulkStatusOpen, setIsBulkStatusOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isNoteDialogOpen, setIsNoteDialogOpen] = useState(false);
  const [isTrashConfirmOpen, setIsTrashConfirmOpen] = useState(false);
  const [isPermanentDeleteOpen, setIsPermanentDeleteOpen] = useState(false);
  const [isStatsOpen, setIsStatsOpen] = useState(false);
  const [pendingTrashIds, setPendingTrashIds] = useState<string[]>([]);
  const [pendingDeleteIds, setPendingDeleteIds] = useState<string[]>([]);
  const [isEditDialogOpen, setIsEditDialogOpen] = useState(false);
  const [editingOrder, setEditingOrder] = useState<Transaction | null>(null);

  // Form state
  const [newStatus, setNewStatus] = useState<OrderStatus>("pending");
  const [statusReason, setStatusReason] = useState("");
  const [bulkStatus, setBulkStatus] = useState<OrderStatus>("processing");
  const [noteText, setNoteText] = useState("");
  const [isCopyingMtn, setIsCopyingMtn] = useState(false);
  const [copyTargetStatus, setCopyTargetStatus] = useState<OrderStatus>("processing");
  const [isCompleteAllOpen, setIsCompleteAllOpen] = useState(false);
  const [completeAllTargetStatus, setCompleteAllTargetStatus] = useState<"initiated" | "in_progress" | null>(null);
  const [pendingAction, setPendingAction] = useState<{
    type: "single" | "bulk";
    targetStatus: OrderStatus;
    orderId?: string;
    orderIds?: string[];
  } | null>(null);

  const isSuperAdmin = role === "super_admin";

  const { data: scopedUser } = useQuery({
    queryKey: ["scoped-order-user", scopedUserId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, role")
        .eq("id", scopedUserId!)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!scopedUserId && isSuperAdmin,
  });

  // Fetch orders with TRUE server-side pagination (no fetch-all pattern)
  const { data: ordersData, isLoading, isFetching } = useQuery({
    queryKey: ["super-admin-orders", scopedUserId, dateFrom, dateTo, statusFilter, networkFilter, providerFilter, searchTerm, showTrashed, page, pageSize, sortField, sortDir],
    queryFn: async () => {
      const from = (page - 1) * pageSize;
      const to = from + pageSize - 1;
      
      // Build the query with all filters applied server-side
      let query = supabase
        .from("transactions")
        .select(`
          *,
          profiles!transactions_user_id_fkey(email, full_name, parent_id, avatar_url),
          data_plans(size_gb, networks(name))
        `, { count: 'exact' })
        .eq("type", "purchase")
        .not("plan_id", "is", null);

      if (scopedUserId) {
        query = query.eq("user_id", scopedUserId);
      }

      // Date filters
      if (dateFrom) {
        query = query.gte("created_at", dateFrom);
      }
      if (dateTo) {
        query = query.lte("created_at", `${dateTo}T23:59:59`);
      }

      // Trashed filter
      if (showTrashed) {
        query = query.not("trashed_at", "is", null);
      } else {
        query = query.is("trashed_at", null);
      }

      // Status filter
      if (statusFilter !== "all") {
        query = query.eq("status", statusFilter as any);
      }

      // Provider filter
      if (providerFilter === "none") {
        query = query.is("external_provider_id", null);
      } else if (providerFilter !== "all") {
        query = query.eq("external_provider_id", providerFilter);
      }

      // Search filter - server-side search on phone, id, and user name
      if (searchTerm.trim()) {
        const searchLower = searchTerm.toLowerCase().trim();
        
        // Check if it looks like a UUID (contains dashes and hex chars)
        const isUuidLike = /^[0-9a-f-]{4,}$/.test(searchLower) && searchLower.includes('-');
        // Check if search might be a name (contains letters)
        const mightBeName = /[a-zA-Z]/.test(searchLower) && !isUuidLike;
        
        if (isUuidLike) {
          // For UUID-like searches, use text filter on id
          query = query.filter("id", "ilike", `${searchLower}%`);
        } else if (mightBeName && !scopedUserId) {
          // First, find user IDs matching the name
          const { data: matchingProfiles } = await supabase
            .from("profiles")
            .select("id")
            .ilike("full_name", `%${searchLower}%`)
            .limit(50);
          
          const matchingUserIds = matchingProfiles?.map(p => p.id) || [];
          
          if (matchingUserIds.length > 0) {
            query = query.or(`phone_number.ilike.%${searchLower}%,user_id.in.(${matchingUserIds.join(',')})`);
          } else {
            query = query.ilike("phone_number", `%${searchLower}%`);
          }
        } else {
          // Pure numbers - search phone number only
          query = query.ilike("phone_number", `%${searchLower}%`);
        }
      }

      // Sorting
      const ascending = sortDir === "asc";
      if (sortField === "created_at") {
        query = query.order("created_at", { ascending });
      } else if (sortField === "amount") {
        query = query.order("amount", { ascending });
      } else {
        query = query.order("created_at", { ascending: false });
      }

      // Pagination
      query = query.range(from, to);

      const { data, error, count } = await query;
      if (error) throw error;

      const orders = data as Transaction[];
      
      // Fetch parent profiles for vendor display
      const parentIds = Array.from(
        new Set(
          orders
            .map((order) => order.profiles?.parent_id)
            .filter((id): id is string => !!id)
        )
      );

      let parentProfiles: { id: string; email: string; full_name: string | null; avatar_url: string | null }[] = [];
      if (parentIds.length > 0) {
        const { data: parents } = await supabase
          .from("profiles")
          .select("id, email, full_name, avatar_url")
          .in("id", parentIds);
        parentProfiles = parents || [];
      }

      const parentMap = new Map(parentProfiles.map((p) => [p.id, p]));

      const enrichedOrders = orders.map((order) => {
        const parentProfile = order.profiles?.parent_id ? parentMap.get(order.profiles.parent_id) : null;
        return {
          ...order,
          vendor_profile: parentProfile || order.profiles,
        };
      });

      return {
        orders: enrichedOrders,
        totalCount: count || 0,
      };
    },
    enabled: isSuperAdmin,
    staleTime: 30000, // Cache for 30 seconds
    placeholderData: (previousData) => previousData, // Keep previous data while loading
  });

  const orders = ordersData?.orders || [];
  const totalCount = ordersData?.totalCount || 0;

  // Fetch ALL status counts in a SINGLE database call using RPC function
  const { data: statusCountsData } = useQuery({
    queryKey: ["order-status-counts", scopedUserId, dateFrom, dateTo, showTrashed],
    queryFn: async () => {
      if (scopedUserId) {
        let query = supabase
          .from("transactions")
          .select("status")
          .eq("type", "purchase")
          .not("plan_id", "is", null)
          .eq("user_id", scopedUserId)
          .is("trashed_at", null);

        if (dateFrom) query = query.gte("created_at", dateFrom);
        if (dateTo) query = query.lte("created_at", `${dateTo}T23:59:59`);

        const { data, error } = await query;
        if (error) throw error;

        const counts: Record<string, number> = { all: 0 };
        (data || []).forEach((row: { status: string }) => {
          counts[row.status] = (counts[row.status] || 0) + 1;
          counts.all += 1;
        });
        return counts;
      }

      // Use the optimized RPC function that gets all counts in ONE query
      const { data, error } = await supabase.rpc('get_order_status_counts', {
        p_date_from: dateFrom ? new Date(dateFrom).toISOString() : null,
        p_date_to: dateTo ? new Date(`${dateTo}T23:59:59`).toISOString() : null
      });

      if (error) {
        console.error('Error fetching order counts:', error);
        return { all: 0 };
      }

      // Convert array of {status, count} to object
      const counts: Record<string, number> = { all: 0 };
      (data || []).forEach((row: { status: string; count: number }) => {
        counts[row.status] = Number(row.count);
        counts.all += Number(row.count);
      });

      return counts;
    },
    enabled: isSuperAdmin && !showTrashed,
    staleTime: 60000, // Cache for 1 minute
    refetchInterval: useVisibilityPolling(120000), // 2 min, visibility-aware
  });

  // Fetch active API providers for filter dropdown
  const { data: apiProviders } = useQuery({
    queryKey: ["api-providers-filter"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("external_api_providers")
        .select("id, name, is_active")
        .order("name");
      if (error) throw error;
      return data || [];
    },
    enabled: isSuperAdmin,
    staleTime: 300000,
  });

  // Fetch trashed count
  const { data: trashedCountData } = useQuery({
    queryKey: ["trashed-orders-count", scopedUserId, dateFrom, dateTo],
    queryFn: async () => {
      let query = supabase
        .from("transactions")
        .select("id", { count: "exact", head: true })
        .eq("type", "purchase")
        .not("plan_id", "is", null)
        .not("trashed_at", "is", null);

      if (scopedUserId) query = query.eq("user_id", scopedUserId);

      if (dateFrom) query = query.gte("created_at", dateFrom);
      if (dateTo) query = query.lte("created_at", `${dateTo}T23:59:59`);

      const { count } = await query;
      return count || 0;
    },
    enabled: isSuperAdmin,
    staleTime: 60000,
  });

  // Fetch order notes for selected order
  const { data: orderNotes } = useQuery({
    queryKey: ["order-notes", selectedOrder?.id],
    queryFn: async () => {
      if (!selectedOrder?.id) return [];
      const { data, error } = await supabase
        .from("order_notes")
        .select("*")
        .eq("transaction_id", selectedOrder.id)
        .order("created_at", { ascending: false });
      if (error) throw error;

      // Fetch user profiles separately
      const userIds = [...new Set(data.map((n) => n.user_id))];
      const { data: profiles } = await supabase.from("profiles").select("id, full_name, email").in("id", userIds);

      return data.map((note) => ({
        ...note,
        profiles: profiles?.find((p) => p.id === note.user_id) || { full_name: null, email: "System" },
      })) as OrderNote[];
    },
    enabled: !!selectedOrder?.id,
  });

  // With server-side pagination, orders are already filtered - apply only network filter client-side
  const filteredOrders = useMemo(() => {
    const allowedNetworks = ["mtn", "telecel", "ishare", "bigtime"];
    return orders.filter((order) => {
      const networkName = order.data_plans?.networks?.name?.toLowerCase() || "";
      const matchesNetwork = allowedNetworks.some((n) => networkName.includes(n));
      if (!matchesNetwork) return false;
      if (networkFilter !== "all" && !networkName.includes(networkFilter)) {
        return false;
      }
      return true;
    });
  }, [orders, networkFilter]);

  // Server-side pagination - calculate totals from server count
  const totalPages = Math.max(1, Math.ceil(totalCount / pageSize));
  
  // Orders are already paginated from server
  const paginatedOrders = filteredOrders;

  useEffect(() => {
    if (page > totalPages && totalPages > 0) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  const startIndex = totalCount === 0 ? 0 : (page - 1) * pageSize + 1;
  const endIndex = Math.min(totalCount, page * pageSize);

  // Use server-fetched status counts
  const statusCounts = statusCountsData || { all: 0 };

  // Use server-fetched trashed count
  const trashedCount = trashedCountData || 0;

  // Selected orders data
  const selectedOrdersData = useMemo(() => {
    return filteredOrders.filter((o) => selectedOrders.has(o.id));
  }, [filteredOrders, selectedOrders]);

  const totalSelectedAmount = useMemo(() => {
    return selectedOrdersData.reduce((acc, o) => acc + Number(o.amount), 0);
  }, [selectedOrdersData]);

  useEffect(() => {
    setPage(1);
  }, [statusFilter, searchTerm, dateFrom, dateTo, networkFilter, providerFilter, pageSize, showTrashed]);

  const activeFilterCount = [
    dateFrom,
    dateTo,
    networkFilter !== "all",
    providerFilter !== "all",
  ].filter(Boolean).length;

  const hasActiveFilters = activeFilterCount > 0;

  const clearFilters = () => {
    setDateFrom("");
    setDateTo("");
    setNetworkFilter("all");
    setProviderFilter("all");
    setPage(1);
  };

  // Mutations
  const updateStatusMutation = useMutation({
    mutationFn: async ({ orderId, status, reason }: { orderId: string; status: OrderStatus; reason?: string }) => {
      const order = orders?.find((o) => o.id === orderId);
      if (!order) throw new Error("Order not found");

      if (status === "refunded" && order.refunded_at) {
        throw new Error("This order has already been refunded");
      }

      if (status === "refunded") {
        const refundDescription = `Refund for order #${orderId.slice(0, 8)} - ${reason || "Manual refund by Super Admin"}`;
        const { data: creditResult, error: creditError } = await supabase.rpc("super_admin_credit_wallet_refund", {
          p_user_id: order.user_id,
          p_amount: order.amount,
          p_reference: `Refund for order ${orderId}`,
          p_idempotency_key: `refund_${orderId}`,
          p_description: refundDescription,
          p_initiated_by: user?.id,
        });

        if (creditError) throw creditError;
        const parsedCreditResult = typeof creditResult === 'string' ? JSON.parse(creditResult) : creditResult;
        if (!parsedCreditResult?.success) {
          throw new Error(parsedCreditResult?.error || "Failed to credit wallet");
        }

        const { error: updateError } = await supabase
          .from("transactions")
          .update({
            status,
            refunded_at: new Date().toISOString(),
            refunded_by: user?.id,
            refund_reference: `refund_${orderId}`,
            refund_reason: reason || "Manual refund by Super Admin",
          })
          .eq("id", orderId);

        if (updateError) throw updateError;
      } else {
        const { error } = await supabase.from("transactions").update({ status }).eq("id", orderId);
        if (error) throw error;
      }

      await supabase.from("order_notes").insert({
        transaction_id: orderId,
        user_id: user?.id,
        note_type: "system",
        message: `Status changed from ${order.status} to ${status}${reason ? `. Reason: ${reason}` : ""}`,
      });

      await logEvent({
        action: "status_change",
        entityType: "transaction",
        entityId: orderId,
        oldData: { status: order.status },
        newData: { status, reason },
      });

      return { orderId, status };
    },
    onSuccess: ({ orderId, status }) => {
      toast({
        title: "Status updated",
        description: `Order #${orderId.slice(0, 8)} changed to ${status}`,
      });
      queryClient.invalidateQueries({ queryKey: ["super-admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-status-counts"] });
      queryClient.invalidateQueries({ queryKey: ["trashed-orders-count"] });
      queryClient.invalidateQueries({ queryKey: ["order-notes"] });
      setIsStatusChangeOpen(false);
      setIsConfirmOpen(false);
      setStatusReason("");
      setPendingAction(null);
    },
    onError: (error) => {
      toast({
        title: "Failed to update status",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const bulkUpdateMutation = useMutation({
    mutationFn: async ({ orderIds, status, reason }: { orderIds: string[]; status: OrderStatus; reason?: string }) => {
      const results = { success: 0, failed: 0, errors: [] as string[] };

      if (status === "refunded") {
        // Refunds must be done individually (wallet credit per order)
        for (const orderId of orderIds) {
          try {
            const order = orders?.find((o) => o.id === orderId);
            if (!order) { results.failed++; continue; }
            if (order.refunded_at) { results.failed++; results.errors.push(`Order ${orderId.slice(0, 8)} already refunded`); continue; }

            const { data: creditResult, error: creditError } = await supabase.rpc("super_admin_credit_wallet_refund", {
              p_user_id: order.user_id, p_amount: order.amount,
              p_reference: `Bulk refund for order ${orderId}`,
              p_idempotency_key: `refund_${orderId}`,
              p_description: `Bulk refund for order #${orderId.slice(0, 8)} - ${reason || "Bulk refund by Super Admin"}`,
              p_initiated_by: user?.id,
            });
            const parsed = typeof creditResult === 'string' ? JSON.parse(creditResult) : creditResult;
            if (creditError || !parsed?.success) { results.failed++; continue; }

            await supabase.from("transactions").update({
              status, refunded_at: new Date().toISOString(), refunded_by: user?.id,
              refund_reference: `bulk_refund_${orderId}`, refund_reason: reason || "Bulk refund by Super Admin",
            }).eq("id", orderId);
            results.success++;
          } catch { results.failed++; }
        }
      } else {
        // Non-refund: single batch UPDATE for all orders at once
        const { error } = await supabase
          .from("transactions")
          .update({ status })
          .in("id", orderIds);

        if (error) {
          results.failed = orderIds.length;
          results.errors.push(error.message);
        } else {
          results.success = orderIds.length;
        }
      }

      // Batch insert all notes at once
      if (results.success > 0) {
        const successIds = status === "refunded"
          ? orderIds.filter(id => !results.errors.some(e => e.includes(id.slice(0, 8))))
          : orderIds;
        const notes = successIds.map(orderId => ({
          transaction_id: orderId,
          user_id: user?.id,
          note_type: "system",
          message: `Bulk status change to ${status}${reason ? `. Reason: ${reason}` : ""}`,
        }));
        await supabase.from("order_notes").insert(notes);
      }

      await logEvent({
        action: "bulk_status_change",
        entityType: "transactions",
        newData: { orderCount: orderIds.length, status, successCount: results.success, failedCount: results.failed },
      });

      return results;
    },
    onSuccess: (results) => {
      if (results.failed === 0) {
        toast({
          title: "Bulk update complete",
          description: `Successfully updated ${results.success} orders`,
        });
      } else {
        toast({
          title: "Bulk update partially complete",
          description: `${results.success} succeeded, ${results.failed} failed`,
          variant: "destructive",
        });
      }
      queryClient.invalidateQueries({ queryKey: ["super-admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-status-counts"] });
      queryClient.invalidateQueries({ queryKey: ["trashed-orders-count"] });
      setIsBulkStatusOpen(false);
      setIsConfirmOpen(false);
      setSelectedOrders(new Set());
      setStatusReason("");
      setPendingAction(null);
    },
    onError: (error) => {
      toast({
        title: "Bulk update failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const addNoteMutation = useMutation({
    mutationFn: async ({
      transactionId,
      message,
      noteType = "internal",
    }: {
      transactionId: string;
      message: string;
      noteType?: string;
    }) => {
      const { error } = await supabase.from("order_notes").insert({
        transaction_id: transactionId,
        user_id: user?.id,
        note_type: noteType,
        message,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Note added" });
      queryClient.invalidateQueries({ queryKey: ["order-notes"] });
      setNoteText("");
      setIsNoteDialogOpen(false);
    },
    onError: (error) => {
      toast({ title: "Failed to add note", description: error.message, variant: "destructive" });
    },
  });

  // Trash mutation
  const trashMutation = useMutation({
    mutationFn: async ({ orderIds }: { orderIds: string[] }) => {
      const results = { success: 0, failed: 0 };
      
      for (const orderId of orderIds) {
        const { error } = await supabase
          .from("transactions")
          .update({ 
            trashed_at: new Date().toISOString(),
            trashed_by: user?.id 
          })
          .eq("id", orderId);
        
        if (error) {
          results.failed++;
        } else {
          results.success++;
        }
      }
      
      await logEvent({
        action: "orders_trashed",
        entityType: "transactions",
        newData: { orderIds, count: orderIds.length },
      });
      
      return results;
    },
    onSuccess: (results) => {
      toast({
        title: "Orders trashed",
        description: `${results.success} order(s) moved to trash`,
      });
      queryClient.invalidateQueries({ queryKey: ["super-admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-status-counts"] });
      queryClient.invalidateQueries({ queryKey: ["trashed-orders-count"] });
      setSelectedOrders(new Set());
    },
    onError: (error) => {
      toast({ title: "Failed to trash orders", description: error.message, variant: "destructive" });
    },
  });

  // Restore mutation
  const restoreMutation = useMutation({
    mutationFn: async ({ orderIds }: { orderIds: string[] }) => {
      const results = { success: 0, failed: 0 };
      
      for (const orderId of orderIds) {
        const { error } = await supabase
          .from("transactions")
          .update({ 
            trashed_at: null,
            trashed_by: null 
          })
          .eq("id", orderId);
        
        if (error) {
          results.failed++;
        } else {
          results.success++;
        }
      }
      
      await logEvent({
        action: "orders_restored",
        entityType: "transactions",
        newData: { orderIds, count: orderIds.length },
      });
      
      return results;
    },
    onSuccess: (results) => {
      toast({
        title: "Orders restored",
        description: `${results.success} order(s) restored from trash`,
      });
      queryClient.invalidateQueries({ queryKey: ["super-admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-status-counts"] });
      queryClient.invalidateQueries({ queryKey: ["trashed-orders-count"] });
      setSelectedOrders(new Set());
    },
    onError: (error) => {
      toast({ title: "Failed to restore orders", description: error.message, variant: "destructive" });
    },
  });

  // Permanent delete mutation
  const permanentDeleteMutation = useMutation({
    mutationFn: async ({ orderIds }: { orderIds: string[] }) => {
      const results = { success: 0, failed: 0, errors: [] as string[] };
      
      for (const orderId of orderIds) {
        try {
          // First verify the order is trashed
          const { data: order, error: checkError } = await supabase
            .from("transactions")
            .select("id, trashed_at")
            .eq("id", orderId)
            .single();
          
          if (checkError || !order) {
            results.failed++;
            results.errors.push(`Order ${orderId.slice(0, 8)} not found`);
            continue;
          }
          
          if (!order.trashed_at) {
            results.failed++;
            results.errors.push(`Order ${orderId.slice(0, 8)} is not in trash`);
            continue;
          }
          
          // Delete related order_notes first
          await supabase
            .from("order_notes")
            .delete()
            .eq("transaction_id", orderId);
          
          // Then delete the transaction
          const { error } = await supabase
            .from("transactions")
            .delete()
            .eq("id", orderId);
          
          if (error) {
            results.failed++;
            results.errors.push(`Failed to delete ${orderId.slice(0, 8)}: ${error.message}`);
          } else {
            results.success++;
          }
        } catch (err) {
          results.failed++;
          results.errors.push(`Error processing ${orderId.slice(0, 8)}`);
        }
      }
      
      await logEvent({
        action: "orders_permanently_deleted",
        entityType: "transactions",
        newData: { orderIds, count: orderIds.length },
      });
      
      return results;
    },
    onSuccess: (results) => {
      toast({
        title: "Orders permanently deleted",
        description: `${results.success} order(s) permanently deleted`,
      });
      queryClient.invalidateQueries({ queryKey: ["super-admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-status-counts"] });
      queryClient.invalidateQueries({ queryKey: ["trashed-orders-count"] });
      setSelectedOrders(new Set());
      setIsPermanentDeleteOpen(false);
      setPendingDeleteIds([]);
    },
    onError: (error) => {
      toast({ title: "Failed to delete orders", description: error.message, variant: "destructive" });
    },
  });

  // Fetch available data plans for editing
  const { data: allDataPlans } = useQuery({
    queryKey: ["all-data-plans-for-edit"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plans")
        .select("id, size_gb, networks(id, name)")
        .eq("is_active", true)
        .order("size_gb", { ascending: true });
      if (error) throw error;
      return (data || []).map((p) => ({
        id: p.id,
        size_gb: p.size_gb,
        network_name: (p.networks as { name: string } | null)?.name || "Unknown",
      }));
    },
    enabled: isSuperAdmin,
  });

  // Edit order mutation
  const editOrderMutation = useMutation({
    mutationFn: async ({
      orderId,
      phone_number,
      plan_id,
    }: {
      orderId: string;
      phone_number: string;
      plan_id: string;
    }) => {
      const order = orders?.find((o) => o.id === orderId);
      if (!order) throw new Error("Order not found");

      // Normalize phone number
      const normalizedPhone = normalizePhoneNumber(phone_number);

      // Update the transaction
      const { error } = await supabase
        .from("transactions")
        .update({ phone_number: normalizedPhone, plan_id })
        .eq("id", orderId);

      if (error) throw error;

      // Add a note about the edit
      const changes: string[] = [];
      if (order.phone_number !== normalizedPhone) {
        changes.push(`Phone: ${order.phone_number} → ${normalizedPhone}`);
      }
      if (order.plan_id !== plan_id) {
        const oldPlan = order.data_plans?.size_gb;
        const newPlan = allDataPlans?.find((p) => p.id === plan_id);
        if (oldPlan && newPlan) {
          changes.push(`Plan: ${oldPlan}GB → ${newPlan.size_gb}GB`);
        }
      }

      if (changes.length > 0) {
        await supabase.from("order_notes").insert({
          transaction_id: orderId,
          user_id: user?.id,
          note_type: "system",
          message: `Order edited: ${changes.join(", ")}`,
        });

        await logEvent({
          action: "order_edited",
          entityType: "transaction",
          entityId: orderId,
          oldData: { phone_number: order.phone_number, plan_id: order.plan_id },
          newData: { phone_number: normalizedPhone, plan_id },
        });
      }

      return { orderId, changes };
    },
    onSuccess: ({ orderId, changes }) => {
      toast({
        title: "Order updated",
        description: changes.length > 0 ? `Order #${orderId.slice(0, 8)} updated` : "No changes made",
      });
      queryClient.invalidateQueries({ queryKey: ["super-admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-status-counts"] });
      queryClient.invalidateQueries({ queryKey: ["order-notes"] });
      setIsEditDialogOpen(false);
      setEditingOrder(null);
    },
    onError: (error) => {
      toast({
        title: "Failed to update order",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Handler for edit dialog
  const handleEditOrder = (order: Transaction) => {
    setEditingOrder(order);
    setIsEditDialogOpen(true);
  };

  const handleSaveEdit = async (orderId: string, data: { phone_number: string; plan_id: string }) => {
    await editOrderMutation.mutateAsync({
      orderId,
      phone_number: data.phone_number,
      plan_id: data.plan_id,
    });
  };

  // Handler for trash confirmation
  const handleTrashWithConfirmation = (orderIds: string[]) => {
    setPendingTrashIds(orderIds);
    setIsTrashConfirmOpen(true);
  };

  const confirmTrash = () => {
    trashMutation.mutate({ orderIds: pendingTrashIds });
    setIsTrashConfirmOpen(false);
    setPendingTrashIds([]);
  };

  // Handler for permanent delete
  const handlePermanentDelete = (orderIds: string[]) => {
    setPendingDeleteIds(orderIds);
    setIsPermanentDeleteOpen(true);
  };

  const confirmPermanentDelete = () => {
    permanentDeleteMutation.mutate({ orderIds: pendingDeleteIds });
  };

  // Handlers
  const toggleSelectOrder = (orderId: string) => {
    setSelectedOrders((prev) => {
      const next = new Set(prev);
      if (next.has(orderId)) {
        next.delete(orderId);
      } else {
        next.add(orderId);
      }
      return next;
    });
  };

  const toggleSelectAll = () => {
    const currentPageIds = new Set(paginatedOrders.map((o) => o.id));
    const allCurrentPageSelected = paginatedOrders.length > 0 && 
      paginatedOrders.every((o) => selectedOrders.has(o.id));
    
    if (allCurrentPageSelected) {
      // Deselect only current page orders
      setSelectedOrders((prev) => {
        const next = new Set(prev);
        paginatedOrders.forEach((o) => next.delete(o.id));
        return next;
      });
    } else {
      // Select all current page orders (add to existing selection)
      setSelectedOrders((prev) => {
        const next = new Set(prev);
        paginatedOrders.forEach((o) => next.add(o.id));
        return next;
      });
    }
  };

  const handleStatusChange = (order: Transaction, status: OrderStatus) => {
    const requiresReason =
      REQUIRES_REASON.includes(status) || RISKY_TRANSITIONS.some((t) => t.from === order.status && t.to === status);

    if (requiresReason) {
      setPendingAction({ type: "single", targetStatus: status, orderId: order.id });
      setNewStatus(status);
      setIsStatusChangeOpen(true);
    } else {
      updateStatusMutation.mutate({ orderId: order.id, status });
    }
  };

  const handleBulkStatusChange = (status: OrderStatus) => {
    setBulkStatus(status);
    setIsBulkStatusOpen(true);
  };

  const handleBulkStatusSubmit = () => {
    const requiresReason = REQUIRES_REASON.includes(bulkStatus);
    if (requiresReason && !statusReason.trim()) {
      toast({
        title: "Reason required",
        description: "Please provide a reason for this status change",
        variant: "destructive",
      });
      return;
    }

    setPendingAction({ type: "bulk", targetStatus: bulkStatus, orderIds: Array.from(selectedOrders) });
    setIsConfirmOpen(true);
  };

  const confirmAction = () => {
    if (!pendingAction) return;

    if (pendingAction.type === "single" && pendingAction.orderId) {
      updateStatusMutation.mutate({
        orderId: pendingAction.orderId,
        status: pendingAction.targetStatus,
        reason: statusReason,
      });
    } else if (pendingAction.type === "bulk" && pendingAction.orderIds) {
      bulkUpdateMutation.mutate({
        orderIds: pendingAction.orderIds,
        status: pendingAction.targetStatus,
        reason: statusReason,
      });
    }
  };

  const handleExport = (exportAll = false) => {
    const dataToExport = exportAll ? filteredOrders : selectedOrdersData;

    const WHOLESALE_PRICES: Record<number, number> = {
      1: 4, 2: 8, 3: 12, 4: 16, 5: 20, 6: 24, 7: 28, 8: 32.5,
      10: 39, 15: 59, 20: 78, 25: 97, 30: 117, 40: 156, 50: 183, 100: 360,
    };

    const rows = dataToExport.map((order) => {
      const gb = order.data_plans?.size_gb ?? 0;
      const cost = WHOLESALE_PRICES[gb] ?? (Number(order.amount) || 0);
      return [
        order.phone_number || "N/A",
        order.profiles?.full_name || "",
        gb,
        gb * 1024,
        cost,
      ];
    });

    const totalCost = rows.reduce((sum, r) => sum + (r[4] as number), 0);

    const header = ["Beneficiary Msisdn", "Beneficiary Name", "GB", "Data (MB) (1024MB = 1GB)", "Total Cost"];
    const sheetData = [header, ...rows];

    const ws = XLSX.utils.aoa_to_sheet(sheetData);
    XLSX.utils.sheet_add_aoa(ws, [[totalCost]], { origin: "F1" });

    ws["!cols"] = [
      { wch: 18 }, { wch: 22 }, { wch: 6 }, { wch: 28 }, { wch: 12 }, { wch: 12 },
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Orders");
    XLSX.writeFile(wb, `orders_export_${format(new Date(), "yyyy-MM-dd_HHmm")}.xlsx`);
    toast({ title: "Export complete", description: `Exported ${rows.length} orders` });
  };

  // Copy pending MTN orders and mark as processing
  
  const handleCopyAndProcessMtn = async () => {
    setIsCopyingMtn(true);
    try {
      let mtnQuery = supabase
        .from("transactions")
        .select("id, phone_number, data_plans(size_gb, networks(name))")
        .eq("type", "purchase")
        .eq("status", "pending")
        .not("plan_id", "is", null)
        .is("trashed_at", null)
        .order("created_at", { ascending: true })
        .limit(500);

      if (scopedUserId) {
        mtnQuery = mtnQuery.eq("user_id", scopedUserId);
      }

      const { data: mtnOrders, error } = await mtnQuery;

      if (error) throw error;

      // Filter to MTN only
      const mtnOnly = (mtnOrders || []).filter((o: any) => {
        const networkName = o.data_plans?.networks?.name?.toLowerCase() || "";
        return networkName.includes("mtn");
      });

      if (mtnOnly.length === 0) {
        toast({ title: "No pending MTN orders", description: "There are no pending MTN orders to process." });
        setIsCopyingMtn(false);
        return;
      }

      // Format: phone\tsize per line
      const clipboardText = mtnOnly
        .map((o: any) => `${o.phone_number || ""}\t${o.data_plans?.size_gb || ""}`)
        .join("\n");

      // Copy to clipboard
      await navigator.clipboard.writeText(clipboardText);

      // Update all to the selected target status
      const orderIds = mtnOnly.map((o: any) => o.id);
      const { error: updateError } = await supabase
        .from("transactions")
        .update({ status: copyTargetStatus as any })
        .in("id", orderIds);

      if (updateError) throw updateError;

      // Add notes
      for (const orderId of orderIds) {
        await supabase.from("order_notes").insert({
          transaction_id: orderId,
          user_id: user?.id,
          note_type: "system",
          message: `Status changed from pending to ${copyTargetStatus} (bulk MTN copy & process)`,
        });
      }

      await logEvent({
        action: "bulk_mtn_copy_process",
        entityType: "transactions",
        newData: { count: orderIds.length, status: copyTargetStatus },
      });

      toast({
        title: `${mtnOnly.length} MTN orders copied & set to ${copyTargetStatus}`,
        description: "Phone numbers and data sizes copied to clipboard",
      });

      queryClient.invalidateQueries({ queryKey: ["super-admin-orders"] });
      queryClient.invalidateQueries({ queryKey: ["order-status-counts"] });
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setIsCopyingMtn(false);
    }
  };

  const toggleSort = (field: "created_at" | "amount" | "network") => {
    if (sortField === field) {
      setSortDir(sortDir === "desc" ? "asc" : "desc");
    } else {
      setSortField(field);
      setSortDir("desc");
    }
  };

  const getStatusConfig = (status: string) => {
    return ORDER_STATUSES.find((s) => s.value === status) || ORDER_STATUSES[0];
  };

  const getStatusBadge = (status: string) => {
    const config = getStatusConfig(status);
    const Icon = statusIcons[status as keyof typeof statusIcons] || Clock;
    return (
      <Badge className={cn("font-medium", config.color)}>
        <Icon className="h-3 w-3 mr-1" />
        {config.label}
      </Badge>
    );
  };

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="glass max-w-md">
          <CardContent className="pt-6 text-center">
            <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">Access Denied</h2>
            <p className="text-muted-foreground">Only Super Admins can access order management.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="orders-sneat-page w-full min-w-0 space-y-5 sm:space-y-6 animate-fade-in">
      <div className="orders-heading">
        <div className="flex items-start gap-3 min-w-0">
          {scopedUserId && (
            <Button
              variant="outline"
              size="icon"
              className="h-10 w-10 shrink-0 rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
              onClick={() => navigate(backHref)}
              title="Back to User Management"
            >
              <ArrowLeft className="h-4 w-4" />
            </Button>
          )}
          <div className="min-w-0">
            <h1 className="text-2xl font-bold text-[#566a7f]">
              {scopedUserId ? "User Orders" : "Order Management"}
            </h1>
            <p className="text-sm text-[#697a8d] mt-1 truncate">
              {scopedUserId
                ? `Orders for ${scopedUser?.full_name || scopedUser?.email || "this user"}`
                : "View and manage all orders across the platform"}
            </p>
          </div>
        </div>
        <div className="orders-heading-actions flex-wrap">
          <Button
            variant="outline"
            size="icon"
            className="h-10 w-10 rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={() => {
              queryClient.invalidateQueries({ queryKey: ["super-admin-orders"] });
              queryClient.invalidateQueries({ queryKey: ["order-status-counts"] });
              queryClient.invalidateQueries({ queryKey: ["trashed-orders-count"] });
            }}
            disabled={isFetching}
            title="Refresh orders"
          >
            <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
          </Button>
          <Button
            variant="outline"
            className="h-10 rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={() => setIsStatsOpen(true)}
          >
            <BarChart3 className="h-4 w-4 mr-2" />
            Stats
          </Button>
          <div className="flex items-center">
            <Button
              className="h-10 rounded-l-lg rounded-r-none bg-[#f97316] hover:bg-[#ea580c] text-white"
              onClick={handleCopyAndProcessMtn}
              disabled={isCopyingMtn}
              title={`Copy all pending MTN orders and change to ${copyTargetStatus}`}
            >
              {isCopyingMtn ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <ClipboardCopy className="h-4 w-4 mr-2" />}
              <span className="hidden sm:inline">Copy MTN</span>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  className="h-10 rounded-l-none rounded-r-lg bg-[#f97316] hover:bg-[#ea580c] px-2 border-l border-white/20"
                  disabled={isCopyingMtn}
                >
                  <ChevronDown className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {ORDER_STATUSES.map((status) => {
                  const Icon = statusIcons[status.value as keyof typeof statusIcons] || Clock;
                  return (
                    <DropdownMenuItem
                      key={status.value}
                      onClick={() => setCopyTargetStatus(status.value as OrderStatus)}
                      className={cn(copyTargetStatus === status.value && "bg-[#fff7ed] font-semibold")}
                    >
                      <Icon className="h-4 w-4 mr-2" />
                      {status.label}
                    </DropdownMenuItem>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline" className="h-10 rounded-lg border-[#d9dee3]">
                <Download className="h-4 w-4 mr-2" />
                Export
                <ChevronDown className="h-4 w-4 ml-2" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => handleExport(true)}>
                Export Current Page ({filteredOrders.length})
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleExport(false)} disabled={selectedOrders.size === 0}>
                Export Selected ({selectedOrders.size})
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="sneat-pill-tabs flex-wrap">
        <button
          type="button"
          className={cn("sneat-pill-tab", !showTrashed && statusFilter === "all" && "is-active")}
          onClick={() => { setShowTrashed(false); setStatusFilter("all"); setPage(1); }}
        >
          All
          <span className="orders-pill-count orders-pill-count--active">
            {statusCounts.all || 0}
          </span>
        </button>
        {ORDER_STATUSES.filter((status) => (statusCounts[status.value] || 0) > 0).map((status) => {
          const Icon = statusIcons[status.value as keyof typeof statusIcons] || Clock;
          return (
            <button
              key={status.value}
              type="button"
              className={cn(
                "sneat-pill-tab",
                !showTrashed && statusFilter === status.value && "is-active",
              )}
              onClick={() => { setShowTrashed(false); setStatusFilter(status.value); setPage(1); }}
            >
              <Icon className="h-4 w-4" />
              {status.label}
              <span className="orders-pill-count">
                {statusCounts[status.value] || 0}
              </span>
            </button>
          );
        })}
        <button
          type="button"
          className={cn(
            "sneat-pill-tab",
            showTrashed && "is-active sneat-pill-tab--danger",
          )}
          onClick={() => { setShowTrashed(true); setStatusFilter("all"); setPage(1); }}
        >
          <Trash2 className="h-4 w-4" />
          Trashed
          <span className="orders-pill-count orders-pill-count--danger">{trashedCount}</span>
        </button>
        {!showTrashed && (statusCounts["initiated"] || 0) > 0 && (
          <button
            type="button"
            className="sneat-pill-tab sneat-pill-tab--success"
            onClick={() => { setCompleteAllTargetStatus("initiated"); setIsCompleteAllOpen(true); }}
          >
            <CheckCircle className="h-4 w-4" />
            Complete Initiated ({statusCounts["initiated"] || 0})
          </button>
        )}
        {!showTrashed && (statusCounts["in_progress"] || 0) > 0 && (
          <button
            type="button"
            className="sneat-pill-tab sneat-pill-tab--success"
            onClick={() => { setCompleteAllTargetStatus("in_progress"); setIsCompleteAllOpen(true); }}
          >
            <CheckCircle className="h-4 w-4" />
            Complete In Progress ({statusCounts["in_progress"] || 0})
          </button>
        )}
      </div>

      <form
        className="orders-filter-card"
        onSubmit={(e) => {
          e.preventDefault();
          setPage(1);
        }}
      >
        <div className="flex flex-col lg:flex-row gap-3 lg:items-center lg:justify-between">
          <div className="relative flex-1 max-w-xl">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a1acb8]" />
            <Input
              placeholder="Search Order"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="pl-9 h-11 rounded-lg border-[#d9dee3] text-sm focus-visible:ring-[#f97316]/25"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className={cn(
                    "h-11 rounded-lg border-[#d9dee3]",
                    hasActiveFilters && "border-[#f97316] bg-[#fff7ed] text-[#f97316]"
                  )}
                >
                  <Filter className="h-4 w-4 mr-2" />
                  Filters
                  {hasActiveFilters ? (
                    <span className="ml-1.5 inline-flex h-5 min-w-[1.25rem] items-center justify-center rounded-full bg-[#f97316] px-1.5 text-[11px] font-semibold text-white">
                      {activeFilterCount}
                    </span>
                  ) : null}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="orders-filter-popover w-80 p-0" align={isMobile ? "center" : "end"}>
                <div className="border-b border-border px-4 py-3">
                  <p className="text-sm font-semibold text-[#233446]">Filter orders</p>
                  <p className="text-xs text-[#a1acb8]">Date range, network, and provider</p>
                </div>
                <div className="space-y-4 p-4">
                  <div className="grid grid-cols-2 gap-3">
                    <div className="space-y-1.5">
                      <Label htmlFor="orders-filter-from" className="text-xs font-medium text-[#697a8d]">
                        From
                      </Label>
                      <div className="relative">
                        <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a1acb8]" />
                        <Input
                          id="orders-filter-from"
                          type="date"
                          value={dateFrom}
                          onChange={(e) => setDateFrom(e.target.value)}
                          className="h-10 rounded-lg border-[#d9dee3] pl-9 text-sm"
                        />
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="orders-filter-to" className="text-xs font-medium text-[#697a8d]">
                        To
                      </Label>
                      <div className="relative">
                        <Calendar className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#a1acb8]" />
                        <Input
                          id="orders-filter-to"
                          type="date"
                          value={dateTo}
                          onChange={(e) => setDateTo(e.target.value)}
                          className="h-10 rounded-lg border-[#d9dee3] pl-9 text-sm"
                        />
                      </div>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#697a8d]">Network</Label>
                    <Select value={networkFilter} onValueChange={setNetworkFilter}>
                      <SelectTrigger className="h-10 rounded-lg border-[#d9dee3] text-sm">
                        <SelectValue placeholder="Network" />
                      </SelectTrigger>
                      <SelectContent>
                        {NETWORK_OPTIONS.map((network) => (
                          <SelectItem key={network.value} value={network.value}>
                            {network.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium text-[#697a8d]">Provider</Label>
                    <Select value={providerFilter} onValueChange={setProviderFilter}>
                      <SelectTrigger className="h-10 rounded-lg border-[#d9dee3] text-sm">
                        <SelectValue placeholder="Provider" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Providers</SelectItem>
                        <SelectItem value="none">No Provider</SelectItem>
                        {(apiProviders || []).map((provider) => (
                          <SelectItem key={provider.id} value={provider.id}>
                            {provider.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {hasActiveFilters ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-10 w-full rounded-lg border-[#d9dee3] text-sm"
                      onClick={clearFilters}
                    >
                      Clear filters
                    </Button>
                  ) : null}
                </div>
              </PopoverContent>
            </Popover>
            <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
              <SelectTrigger className="h-11 w-[88px] rounded-lg border-[#d9dee3] text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {PAGE_SIZE_OPTIONS.map((size) => (
                  <SelectItem key={size} value={String(size)}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="outline" className="h-11 rounded-lg border-[#d9dee3]">
                  <Download className="h-4 w-4 mr-2" />
                  Export
                  <ChevronDown className="h-4 w-4 ml-1" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onClick={() => handleExport(true)}>Current page</DropdownMenuItem>
                <DropdownMenuItem onClick={() => handleExport(false)} disabled={selectedOrders.size === 0}>
                  Selected rows
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>
      </form>

      {/* Bulk Actions */}
      <BulkActions
        selectedCount={selectedOrders.size}
        totalAmount={totalSelectedAmount}
        onBulkStatusChange={handleBulkStatusChange}
        onExport={() => handleExport(false)}
        onClear={() => setSelectedOrders(new Set())}
        onBulkTrash={() => handleTrashWithConfirmation(Array.from(selectedOrders))}
        onBulkRestore={() => restoreMutation.mutate({ orderIds: Array.from(selectedOrders) })}
        onBulkPermanentDelete={() => handlePermanentDelete(Array.from(selectedOrders))}
        showRestore={showTrashed}
      />

      {/* Orders Table */}
      {isLoading ? (
        <OrderTableSkeleton rows={10} />
      ) : (
        <OrderTable
          orders={paginatedOrders}
          totalCount={totalCount}
          isLoading={isLoading}
          selectedOrders={selectedOrders}
          onToggleSelect={toggleSelectOrder}
          onToggleSelectAll={toggleSelectAll}
          onViewDetails={(order) => {
            setSelectedOrder(order);
            setIsDetailsOpen(true);
          }}
          onStatusChange={handleStatusChange}
          onAddNote={(order) => {
            setSelectedOrder(order);
            setIsNoteDialogOpen(true);
          }}
          sortField={sortField}
          sortDir={sortDir}
          onToggleSort={toggleSort}
          onTrash={!showTrashed ? (order) => handleTrashWithConfirmation([order.id]) : undefined}
          onRestore={showTrashed ? (order) => restoreMutation.mutate({ orderIds: [order.id] }) : undefined}
          onPermanentDelete={showTrashed ? (order) => handlePermanentDelete([order.id]) : undefined}
          onEdit={!showTrashed ? handleEditOrder : undefined}
          hideVendorColumn={!!scopedUserId}
        />
      )}

        {totalCount > 0 && (
          <div className="orders-pagination orders-mgmt-pagination">
            <p className="text-sm text-[#697a8d]">
              Showing {startIndex} to {endIndex} of {totalCount.toLocaleString()} entries
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                className="h-9 rounded-lg border-[#d9dee3]"
                onClick={() => setPage((prev) => Math.max(1, prev - 1))}
                disabled={page === 1}
              >
                Prev
              </Button>
              <span className="text-sm text-[#697a8d]">
                Page {page} of {totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                className="h-9 rounded-lg border-[#d9dee3]"
                onClick={() => setPage((prev) => Math.min(totalPages, prev + 1))}
                disabled={page === totalPages}
              >
                Next
              </Button>
            </div>
          </div>
        )}

      <OrderDetailsDialog
        open={isDetailsOpen}
        onOpenChange={setIsDetailsOpen}
        order={selectedOrder}
        notes={orderNotes}
        viewerRole="admin"
        onAddNote={() => setIsNoteDialogOpen(true)}
        onStatusChange={handleStatusChange}
        onTrash={(orderId) => handleTrashWithConfirmation([orderId])}
        onRestore={(orderId) => restoreMutation.mutate({ orderIds: [orderId] })}
        onPermanentDelete={(orderId) => handlePermanentDelete([orderId])}
      />

      {/* Status Change Dialog (with reason) */}
      <Dialog open={isStatusChangeOpen} onOpenChange={setIsStatusChangeOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Change Order Status</DialogTitle>
            <DialogDescription>
              {pendingAction?.targetStatus === "refunded"
                ? "This will refund the order amount to the customer's wallet."
                : "Please provide a reason for this status change."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>New Status</Label>
              <div className="mt-2">{getStatusBadge(newStatus)}</div>
            </div>
            <div>
              <Label>Reason *</Label>
              <Textarea
                value={statusReason}
                onChange={(e) => setStatusReason(e.target.value)}
                placeholder="Enter reason for status change..."
                className="mt-2"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsStatusChangeOpen(false)}>
              Cancel
            </Button>
            <Button onClick={() => setIsConfirmOpen(true)} disabled={!statusReason.trim()}>
              Continue
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Bulk Status Dialog */}
      <Dialog open={isBulkStatusOpen} onOpenChange={setIsBulkStatusOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Bulk Status Change</DialogTitle>
            <DialogDescription>
              You're updating {selectedOrders.size} orders to {bulkStatus}.
              {bulkStatus === "refunded" && " Each order will be refunded to the customer's wallet."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-muted">
              <p className="text-sm">
                <strong>{selectedOrders.size}</strong> orders selected
              </p>
              <p className="text-sm text-muted-foreground">Total amount: GH₵ {totalSelectedAmount.toLocaleString()}</p>
            </div>
            {REQUIRES_REASON.includes(bulkStatus) && (
              <div>
                <Label>Reason *</Label>
                <Textarea
                  value={statusReason}
                  onChange={(e) => setStatusReason(e.target.value)}
                  placeholder="Enter reason for bulk status change..."
                  className="mt-2"
                />
              </div>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsBulkStatusOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleBulkStatusSubmit}>Update {selectedOrders.size} Orders</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Confirmation Dialog */}
      <AlertDialog open={isConfirmOpen} onOpenChange={setIsConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm Status Change</AlertDialogTitle>
            <AlertDialogDescription>
              {pendingAction?.type === "bulk" ? (
                <>
                  You're about to update <strong>{pendingAction.orderIds?.length}</strong> orders to{" "}
                  <strong>{pendingAction.targetStatus}</strong>.
                  {pendingAction.targetStatus === "refunded" && (
                    <span className="block mt-2 text-orange-600">
                      Total refund amount: GH₵ {totalSelectedAmount.toLocaleString()}
                    </span>
                  )}
                </>
              ) : (
                <>
                  You're about to change order #{pendingAction?.orderId?.slice(0, 8)}
                  to <strong>{pendingAction?.targetStatus}</strong>.
                  {pendingAction?.targetStatus === "refunded" && (
                    <span className="block mt-2 text-orange-600">This will credit the customer's wallet.</span>
                  )}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmAction}
              disabled={updateStatusMutation.isPending || bulkUpdateMutation.isPending}
            >
              {updateStatusMutation.isPending || bulkUpdateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Processing...
                </>
              ) : (
                "Confirm"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Add Note Dialog */}
      <Dialog open={isNoteDialogOpen} onOpenChange={setIsNoteDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Add Internal Note</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div>
              <Label>Note</Label>
              <Textarea
                value={noteText}
                onChange={(e) => setNoteText(e.target.value)}
                placeholder="Enter your note..."
                className="mt-2"
                rows={4}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setIsNoteDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => {
                if (selectedOrder && noteText.trim()) {
                  addNoteMutation.mutate({
                    transactionId: selectedOrder.id,
                    message: noteText,
                  });
                }
              }}
              disabled={!noteText.trim() || addNoteMutation.isPending}
            >
              {addNoteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Adding...
                </>
              ) : (
                "Add Note"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Trash Confirmation Dialog */}
      <AlertDialog open={isTrashConfirmOpen} onOpenChange={setIsTrashConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Move to Trash?</AlertDialogTitle>
            <AlertDialogDescription>
              You're about to move <strong>{pendingTrashIds.length}</strong> order(s) to trash. 
              Trashed orders can be restored later or permanently deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingTrashIds([])}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmTrash}
              disabled={trashMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {trashMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Moving...
                </>
              ) : (
                <>
                  <Trash2 className="h-4 w-4 mr-2" />
                  Move to Trash
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Permanent Delete Confirmation Dialog */}
      <AlertDialog open={isPermanentDeleteOpen} onOpenChange={setIsPermanentDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle className="text-destructive">Permanently Delete Orders?</AlertDialogTitle>
            <AlertDialogDescription>
              <span className="block mb-2">
                You're about to permanently delete <strong>{pendingDeleteIds.length}</strong> order(s).
              </span>
              <span className="block p-3 bg-destructive/10 border border-destructive/20 rounded-lg text-destructive">
                <strong>Warning:</strong> This action cannot be undone. All order data and associated notes will be permanently removed.
              </span>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setPendingDeleteIds([])}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmPermanentDelete}
              disabled={permanentDeleteMutation.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {permanentDeleteMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Deleting...
                </>
              ) : (
                "Delete Permanently"
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Order Stats Modal */}
      <OrderStatsModal open={isStatsOpen} onOpenChange={setIsStatsOpen} />

      {/* Edit Order Dialog */}
      <EditOrderDialog
        open={isEditDialogOpen}
        onOpenChange={setIsEditDialogOpen}
        order={editingOrder}
        availablePlans={allDataPlans || []}
        onSave={handleSaveEdit}
        isLoading={editOrderMutation.isPending}
      />

      {/* Complete All Confirmation Dialog */}
      <AlertDialog open={isCompleteAllOpen} onOpenChange={setIsCompleteAllOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Complete All {completeAllTargetStatus === "initiated" ? "Initiated" : "In Progress"} Orders?</AlertDialogTitle>
            <AlertDialogDescription>
              This will change all <strong>{completeAllTargetStatus === "initiated" ? statusCounts["initiated"] || 0 : statusCounts["in_progress"] || 0}</strong> {completeAllTargetStatus === "initiated" ? "initiated" : "in progress"} orders to <strong>completed</strong>. This action will be logged in the audit trail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => setCompleteAllTargetStatus(null)}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={async () => {
                if (!completeAllTargetStatus) return;
                setIsCompleteAllOpen(false);
                
                // Fetch all order IDs with the target status
                const { data: targetOrders, error } = await supabase
                  .from("transactions")
                  .select("id")
                  .eq("type", "purchase")
                  .not("plan_id", "is", null)
                  .is("trashed_at", null)
                  .eq("status", completeAllTargetStatus as any);
                
                if (error || !targetOrders?.length) {
                  toast({
                    title: error ? "Failed to fetch orders" : "No orders found",
                    description: error?.message || `No ${completeAllTargetStatus} orders to complete`,
                    variant: "destructive",
                  });
                  return;
                }
                
                const orderIds = targetOrders.map(o => o.id);
                bulkUpdateMutation.mutate({
                  orderIds,
                  status: "completed" as OrderStatus,
                });
                setCompleteAllTargetStatus(null);
              }}
              disabled={bulkUpdateMutation.isPending}
              className="bg-green-600 text-white hover:bg-green-700"
            >
              {bulkUpdateMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Completing...
                </>
              ) : (
                <>
                  <CheckCircle className="h-4 w-4 mr-2" />
                  Complete All
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
