import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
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
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import * as XLSX from "xlsx";
import { useAuditLog } from "@/hooks/useAuditLog";

// Import refactored components
import { 
  OrderFilters, 
  OrderTable,
  OrderTableSkeleton,
  BulkActions,
  OrderDetailsDialog,
  ORDER_STATUSES,
  REQUIRES_REASON,
  RISKY_TRANSITIONS,
  Transaction,
  OrderNote,
  OrderStatus
} from "@/components/orders";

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

export default function SuperAdminOrderHistory() {
  const { role, user } = useAuth();
  const queryClient = useQueryClient();
  const { logEvent } = useAuditLog();

  // State
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [sortField, setSortField] = useState<"created_at" | "amount" | "network">("created_at");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  // Selection state
  const [selectedOrders, setSelectedOrders] = useState<Set<string>>(new Set());

  // Dialog states
  const [selectedOrder, setSelectedOrder] = useState<Transaction | null>(null);
  const [isDetailsOpen, setIsDetailsOpen] = useState(false);
  const [isStatusChangeOpen, setIsStatusChangeOpen] = useState(false);
  const [isBulkStatusOpen, setIsBulkStatusOpen] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isNoteDialogOpen, setIsNoteDialogOpen] = useState(false);

  // Form state
  const [newStatus, setNewStatus] = useState<OrderStatus>("pending");
  const [statusReason, setStatusReason] = useState("");
  const [bulkStatus, setBulkStatus] = useState<OrderStatus>("processing");
  const [noteText, setNoteText] = useState("");
  const [pendingAction, setPendingAction] = useState<{
    type: "single" | "bulk";
    targetStatus: OrderStatus;
    orderId?: string;
    orderIds?: string[];
  } | null>(null);

  const isSuperAdmin = role === "super_admin";

  // Fetch orders with pagination to bypass 1000 row limit
  const { data: orders, isLoading } = useQuery({
    queryKey: ["super-admin-orders", dateFrom, dateTo],
    queryFn: async () => {
      const allOrders: Transaction[] = [];
      const batchSize = 1000;
      let from = 0;
      let hasMore = true;

      while (hasMore) {
        let query = supabase
          .from("transactions")
          .select(`
            *,
            profiles!transactions_user_id_fkey(email, full_name, parent_id, avatar_url, role),
            data_plans(size_gb, networks(name))
          `)
          .eq("type", "purchase")
          .not("plan_id", "is", null)
          .order("created_at", { ascending: false })
          .range(from, from + batchSize - 1);

        if (dateFrom) {
          query = query.gte("created_at", dateFrom);
        }

        if (dateTo) {
          query = query.lte("created_at", `${dateTo}T23:59:59`);
        }

        const { data, error } = await query;
        if (error) throw error;

        if (data && data.length > 0) {
          allOrders.push(...(data as Transaction[]));
          from += batchSize;
          hasMore = data.length === batchSize;
        } else {
          hasMore = false;
        }
      }
      
      // For agents, we need to fetch their parent admin's profile
      const parentIds = Array.from(
        new Set(
          allOrders
            .filter((order) => order.profiles?.parent_id && (order.profiles as any)?.role === "agent")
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

      return allOrders.map((order) => {
        const orderRole = (order.profiles as any)?.role;
        // For admins placing orders: vendor is the admin themselves
        // For agents placing orders: vendor is their parent admin
        let vendorProfile;
        if (orderRole === "admin") {
          vendorProfile = order.profiles;
        } else {
          vendorProfile = order.profiles?.parent_id 
            ? parentMap.get(order.profiles.parent_id) 
            : order.profiles;
        }
        return {
          ...order,
          vendor_profile: vendorProfile,
          order_placer_role: orderRole,
        };
      });
    },
    enabled: isSuperAdmin,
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

  // Network-filtered orders (used for counts and base data)
  const networkFilteredOrders = useMemo(() => {
    const allowedNetworks = ["mtn", "telecel", "ishare", "bigtime"];
    return (orders || []).filter((order) => {
      const networkName = order.data_plans?.networks?.name?.toLowerCase() || "";
      return allowedNetworks.some((n) => networkName.includes(n));
    });
  }, [orders]);

  // Filtered and sorted orders
  const filteredOrders = useMemo(() => {
    let list = networkFilteredOrders;
    if (statusFilter !== "all") {
      list = list.filter((order) => order.status === statusFilter);
    }

    const searchLower = searchTerm.toLowerCase();
    list = list.filter((order) => {
      const phoneMatches = order.phone_number?.toLowerCase().includes(searchLower) ?? false;
      const profileEmailMatches = order.profiles?.email?.toLowerCase().includes(searchLower) ?? false;
      const profileNameMatches = order.profiles?.full_name?.toLowerCase().includes(searchLower) ?? false;
      const vendorEmailMatches = order.vendor_profile?.email?.toLowerCase().includes(searchLower) ?? false;
      const vendorNameMatches = order.vendor_profile?.full_name?.toLowerCase().includes(searchLower) ?? false;
      return (
        order.id.toLowerCase().includes(searchLower) ||
        phoneMatches ||
        profileEmailMatches ||
        profileNameMatches ||
        vendorEmailMatches ||
        vendorNameMatches
      );
    });

    list = list.sort((a, b) => {
      if (sortField === "created_at") {
        return sortDir === "desc"
          ? new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          : new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      }
      if (sortField === "amount") {
        return sortDir === "desc" ? b.amount - a.amount : a.amount - b.amount;
      }
      if (sortField === "network") {
        const aNetwork = a.data_plans?.networks?.name || "";
        const bNetwork = b.data_plans?.networks?.name || "";
        return sortDir === "desc" ? bNetwork.localeCompare(aNetwork) : aNetwork.localeCompare(bNetwork);
      }
      return 0;
    });

    return list;
  }, [networkFilteredOrders, statusFilter, searchTerm, sortField, sortDir]);

  // Status counts
  const statusCounts = useMemo(() => {
    const counts: Record<string, number> = { all: networkFilteredOrders.length };
    ORDER_STATUSES.forEach((s) => {
      counts[s.value] = filteredOrders.filter((o) => o.status === s.value).length;
    });
    return counts;
  }, [filteredOrders]);

  // Selected orders data
  const selectedOrdersData = useMemo(() => {
    return filteredOrders.filter((o) => selectedOrders.has(o.id));
  }, [filteredOrders, selectedOrders]);

  const totalSelectedAmount = useMemo(() => {
    return selectedOrdersData.reduce((acc, o) => acc + Number(o.amount), 0);
  }, [selectedOrdersData]);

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

      for (const orderId of orderIds) {
        try {
          const order = orders?.find((o) => o.id === orderId);
          if (!order) {
            results.failed++;
            results.errors.push(`Order ${orderId} not found`);
            continue;
          }

          if (status === "refunded" && order.refunded_at) {
            results.failed++;
            results.errors.push(`Order ${orderId.slice(0, 8)} already refunded`);
            continue;
          }

          if (status === "refunded") {
            const bulkRefundDescription = `Bulk refund for order #${orderId.slice(0, 8)} - ${reason || "Bulk refund by Super Admin"}`;
            const { data: creditResult, error: creditError } = await supabase.rpc("super_admin_credit_wallet_refund", {
              p_user_id: order.user_id,
              p_amount: order.amount,
              p_reference: `Bulk refund for order ${orderId}`,
              p_idempotency_key: `refund_${orderId}`,
              p_description: bulkRefundDescription,
              p_initiated_by: user?.id,
            });

            const parsedBulkCreditResult = typeof creditResult === 'string' ? JSON.parse(creditResult) : creditResult;
            if (creditError || !parsedBulkCreditResult?.success) {
              results.failed++;
              results.errors.push(`Failed to refund order ${orderId.slice(0, 8)}`);
              continue;
            }

            await supabase
              .from("transactions")
              .update({
                status,
                refunded_at: new Date().toISOString(),
                refunded_by: user?.id,
                refund_reference: `bulk_refund_${orderId}`,
                refund_reason: reason || "Bulk refund by Super Admin",
              })
              .eq("id", orderId);
          } else {
            await supabase.from("transactions").update({ status }).eq("id", orderId);
          }

          await supabase.from("order_notes").insert({
            transaction_id: orderId,
            user_id: user?.id,
            note_type: "system",
            message: `Bulk status change to ${status}${reason ? `. Reason: ${reason}` : ""}`,
          });

          results.success++;
        } catch (err) {
          results.failed++;
          results.errors.push(`Error processing order ${orderId.slice(0, 8)}`);
        }
      }

      await logEvent({
        action: "bulk_status_change",
        entityType: "transactions",
        newData: {
          orderCount: orderIds.length,
          status,
          successCount: results.success,
          failedCount: results.failed,
        },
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
    if (selectedOrders.size === filteredOrders.length) {
      setSelectedOrders(new Set());
    } else {
      setSelectedOrders(new Set(filteredOrders.map((o) => o.id)));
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
            <p className="text-muted-foreground">Only Super Admins can access order history.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Order History</h1>
          <p className="text-muted-foreground">Manage and track all orders across the platform</p>
        </div>
        <div className="flex gap-2">
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="outline">
                <Download className="h-4 w-4 mr-2" />
                Export
                <ChevronDown className="h-4 w-4 ml-2" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => handleExport(true)}>
                Export All Filtered ({filteredOrders.length})
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => handleExport(false)} disabled={selectedOrders.size === 0}>
                Export Selected ({selectedOrders.size})
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Bulk Actions */}
      <BulkActions
        selectedCount={selectedOrders.size}
        totalAmount={totalSelectedAmount}
        onBulkStatusChange={handleBulkStatusChange}
        onExport={() => handleExport(false)}
        onClear={() => setSelectedOrders(new Set())}
      />

      {/* Filters */}
      <OrderFilters
        searchTerm={searchTerm}
        onSearchChange={setSearchTerm}
        statusFilter={statusFilter}
        onStatusChange={setStatusFilter}
        dateFrom={dateFrom}
        onDateFromChange={setDateFrom}
        dateTo={dateTo}
        onDateToChange={setDateTo}
        statusCounts={statusCounts}
      />

      {/* Orders Table */}
      {isLoading ? (
        <OrderTableSkeleton rows={10} />
      ) : (
        <OrderTable
          orders={filteredOrders}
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
        />
      )}

      <OrderDetailsDialog
        open={isDetailsOpen}
        onOpenChange={setIsDetailsOpen}
        order={selectedOrder}
        notes={orderNotes}
        viewerRole="super_admin"
        onAddNote={() => setIsNoteDialogOpen(true)}
        onStatusChange={handleStatusChange}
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
    </div>
  );
}
