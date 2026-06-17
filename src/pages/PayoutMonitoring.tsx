import { useState, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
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
import {
  ArrowUpRight,
  CheckCircle2,
  XCircle,
  Clock,
  Loader2,
  Search,
  AlertTriangle,
  Calendar,
  RefreshCw,
  User,
  Phone,
  Eye,
  Code,
  Zap,
  RotateCcw,
  Banknote,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { format } from "date-fns";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useIsMobile } from "@/hooks/use-mobile";

interface PayoutTransaction {
  id: string;
  user_id: string;
  amount: number;
  fee: number;
  total_debit: number;
  status: string;
  reference: string | null;
  recipient_phone: string | null;
  created_at: string;
  processed_at: string | null;
  moolre_response?: Record<string, unknown> | null;
  moolre_transaction_id?: string | null;
  balance_before?: number | null;
  balance_after?: number | null;
  profile?: {
    full_name: string | null;
    email: string;
    phone_number: string | null;
    role: string;
  };
}

type EscrowStatus = "locked" | "completed" | "failed" | "processing";

const formatGhs = (amount: number) =>
  `GHS ${Number(amount || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PayoutMonitoring = () => {
  const isMobile = useIsMobile();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<Date | undefined>(undefined);
  const [dateTo, setDateTo] = useState<Date | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [selectedPayout, setSelectedPayout] = useState<PayoutTransaction | null>(null);
  const [verifyingAll, setVerifyingAll] = useState(false);
  const [actionPayout, setActionPayout] = useState<{ payout: PayoutTransaction; action: "complete" | "refund" } | null>(null);
  const [isActioning, setIsActioning] = useState(false);
  const pageSize = 20;

  const { data: payouts, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["payout-monitoring", statusFilter, dateFrom, dateTo],
    queryFn: async () => {
      let query = supabase
        .from("withdrawal_escrow")
        .select("*")
        .ilike("external_ref", "COMM_PAYOUT_%")
        .order("created_at", { ascending: false });

      if (statusFilter !== "all") {
        query = query.eq("status", statusFilter as EscrowStatus);
      }

      if (dateFrom) {
        query = query.gte("created_at", dateFrom.toISOString());
      }

      if (dateTo) {
        const endOfDay = new Date(dateTo);
        endOfDay.setHours(23, 59, 59, 999);
        query = query.lte("created_at", endOfDay.toISOString());
      }

      const { data, error } = await query;
      if (error) throw error;

      const escrows = data || [];
      const userIds = [...new Set(escrows.map((e) => e.user_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email, phone_number, role")
        .in("id", userIds);

      const profileMap = new Map(profiles?.map((p) => [p.id, p]) || []);

      return escrows.map((e) => ({
        id: e.id,
        user_id: e.user_id,
        amount: e.amount,
        fee: e.fee,
        total_debit: e.total_debit,
        status: e.status,
        reference: e.external_ref,
        recipient_phone: e.recipient_phone,
        created_at: e.created_at,
        processed_at: e.processed_at,
        moolre_response: e.moolre_response as Record<string, unknown> | null,
        moolre_transaction_id: e.moolre_transaction_id,
        balance_before: e.balance_before as number | null,
        balance_after: e.balance_after as number | null,
        profile: profileMap.get(e.user_id),
      })) as PayoutTransaction[];
    },
  });

  const stats = useMemo(() => {
    if (!payouts) return { total: 0, completed: 0, pending: 0, failed: 0, totalAmount: 0, completedAmount: 0 };

    const completed = payouts.filter((p) => p.status === "completed");
    const pending = payouts.filter((p) => p.status === "locked" || p.status === "processing");
    const failed = payouts.filter((p) => p.status === "failed");

    return {
      total: payouts.length,
      completed: completed.length,
      pending: pending.length,
      failed: failed.length,
      totalAmount: payouts.reduce((acc, p) => acc + Math.abs(p.total_debit || p.amount), 0),
      completedAmount: completed.reduce((acc, p) => acc + Math.abs(p.amount), 0),
    };
  }, [payouts]);

  const filteredPayouts = useMemo(() => {
    if (!payouts) return [];
    if (!search.trim()) return payouts;

    const searchLower = search.toLowerCase();
    return payouts.filter(
      (p) =>
        p.reference?.toLowerCase().includes(searchLower) ||
        p.profile?.full_name?.toLowerCase().includes(searchLower) ||
        p.profile?.email?.toLowerCase().includes(searchLower) ||
        p.profile?.phone_number?.includes(search) ||
        p.recipient_phone?.includes(search),
    );
  }, [payouts, search]);

  const totalPages = Math.ceil(filteredPayouts.length / pageSize);
  const paginatedPayouts = filteredPayouts.slice((page - 1) * pageSize, page * pageSize);
  const hasActiveFilters = Boolean(search.trim() || statusFilter !== "all" || dateFrom || dateTo);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "completed":
        return (
          <span className="orders-status-badge orders-badge--completed">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            Completed
          </span>
        );
      case "locked":
        return (
          <span className="orders-status-badge orders-badge--pending">
            <Clock className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            Pending
          </span>
        );
      case "processing":
        return (
          <span className="orders-status-badge orders-badge--processing">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin opacity-80" aria-hidden />
            Processing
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

  const getRoleBadge = (role?: string) => {
    const label =
      role === "super_admin" ? "Super Admin" : role === "admin" || role === "agent" ? "User" : role || "Unknown";
    return (
      <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#566a7f]">
        {label}
      </span>
    );
  };

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setDateFrom(undefined);
    setDateTo(undefined);
    setPage(1);
  };

  const handleVerifyAll = async () => {
    setVerifyingAll(true);
    try {
      const { data, error } = await supabase.functions.invoke("verify-pending-payouts");
      if (error) throw error;

      toast.success(
        `Verification complete: ${data.results?.completed || 0} completed, ${data.results?.refunded || 0} refunded, ${data.results?.stillPending || 0} still pending`,
      );
      refetch();
    } catch (error) {
      console.error("Verification error:", error);
      toast.error("Failed to verify pending payouts");
    } finally {
      setVerifyingAll(false);
    }
  };

  const handleManualAction = async () => {
    if (!actionPayout) return;

    setIsActioning(true);
    try {
      const { error } = await supabase.rpc("complete_withdrawal", {
        p_escrow_id: actionPayout.payout.id,
        p_success: actionPayout.action === "complete",
        p_moolre_response: { manual: true, action: actionPayout.action, timestamp: new Date().toISOString() },
      });

      if (error) throw error;

      toast.success(`Payout ${actionPayout.action === "complete" ? "completed" : "refunded"} successfully`);
      setActionPayout(null);
      setSelectedPayout(null);
      refetch();
    } catch (error) {
      console.error("Action error:", error);
      toast.error(`Failed to ${actionPayout.action} payout`);
    } finally {
      setIsActioning(false);
    }
  };

  const statCards = [
    {
      label: "Total Payouts",
      value: String(stats.total),
      meta: formatGhs(stats.totalAmount),
      icon: ArrowUpRight,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "All",
    },
    {
      label: "Completed",
      value: String(stats.completed),
      meta: formatGhs(stats.completedAmount),
      icon: CheckCircle2,
      cardClass: "border-emerald-200 from-emerald-50 to-white",
      accentClass: "bg-emerald-500",
      chip: "Paid",
    },
    {
      label: "Pending",
      value: String(stats.pending),
      meta: "Awaiting processing",
      icon: Clock,
      cardClass: "border-amber-200 from-amber-50 to-white",
      accentClass: "bg-amber-500",
      chip: "Queue",
    },
    {
      label: "Failed",
      value: String(stats.failed),
      meta: "Require attention",
      icon: AlertTriangle,
      cardClass: "border-rose-200 from-rose-50 to-white",
      accentClass: "bg-rose-500",
      chip: "Alert",
    },
  ];

  const statusTabs = [
    { id: "all", label: "All", count: stats.total },
    { id: "locked", label: "Pending", count: payouts?.filter((p) => p.status === "locked").length ?? 0 },
    { id: "processing", label: "Processing", count: payouts?.filter((p) => p.status === "processing").length ?? 0 },
    { id: "completed", label: "Completed", count: stats.completed },
    { id: "failed", label: "Failed", count: stats.failed },
  ] as const;

  return (
    <div className="orders-sneat-page wallet-topups-page payout-monitoring-page pb-20 md:pb-8">
      <div className="orders-heading">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f97316]/20 bg-[#f97316]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#f97316]">
            <Banknote className="h-3.5 w-3.5" />
            MoMo Payouts
          </div>
          <p className="text-sm text-[#697a8d] mt-2">
            Track commission withdrawal requests and resolve stuck transfers.
          </p>
        </div>
        <div className="orders-heading-actions flex-wrap w-full sm:w-auto">
          <Button
            className="h-10 flex-1 sm:flex-none rounded-lg bg-[#f97316] hover:bg-[#ea580c] text-white"
            onClick={handleVerifyAll}
            disabled={verifyingAll || stats.pending === 0}
          >
            {verifyingAll ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Zap className="h-4 w-4 mr-2" />
            )}
            Verify Stuck ({stats.pending})
          </Button>
          <Button
            variant="outline"
            className="h-10 flex-1 sm:flex-none rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={cn("h-4 w-4 mr-2", isFetching && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="wallet-topups-stat-grid">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className={cn("wallet-topups-stat-card bg-gradient-to-br", stat.cardClass)}>
              <div className={cn("stat-accent", stat.accentClass)} />
              <div className="flex items-center justify-between gap-3">
                <div className={cn("stat-icon", stat.accentClass)}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/80 text-[#697a8d]">
                  {stat.chip}
                </span>
              </div>
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
              <p className="mt-1 text-xs font-medium text-[#697a8d]">{stat.meta}</p>
            </div>
          );
        })}
      </div>

      <div className="sneat-pill-tabs flex-wrap">
        {statusTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            className={cn("sneat-pill-tab", statusFilter === tab.id && "is-active", tab.id === "failed" && statusFilter === "failed" && "sneat-pill-tab--danger")}
            onClick={() => {
              setStatusFilter(tab.id);
              setPage(1);
            }}
          >
            {tab.label}
            <span
              className={cn(
                "orders-pill-count",
                statusFilter === tab.id && "orders-pill-count--active",
                tab.id === "failed" && tab.count > 0 && "orders-pill-count--danger",
              )}
            >
              {tab.count}
            </span>
          </button>
        ))}
      </div>

      <div className="wallet-history-card">
        <div className="wallet-topups-toolbar">
          <div className="wallet-topups-search">
            <Search />
            <input
              type="search"
              placeholder="Search name, email, phone, or reference..."
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
            />
          </div>
          <div className="wallet-topups-filter-row">
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className="wallet-topups-filter-btn">
                  <Calendar className="h-4 w-4" />
                  {dateFrom
                    ? dateTo
                      ? `${format(dateFrom, "MMM d")} – ${format(dateTo, "MMM d")}`
                      : format(dateFrom, "MMM d, yyyy")
                    : "Date range"}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align={isMobile ? "center" : "end"}>
                <CalendarComponent
                  initialFocus
                  mode="range"
                  selected={{ from: dateFrom, to: dateTo }}
                  onSelect={(range) => {
                    setDateFrom(range?.from);
                    setDateTo(range?.to);
                    setPage(1);
                  }}
                  numberOfMonths={isMobile ? 1 : 2}
                />
              </PopoverContent>
            </Popover>
            {hasActiveFilters && (
              <button type="button" className="wallet-topups-filter-btn" onClick={clearFilters}>
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="orders-table-toolbar border-t border-[#e4e6ef]">
          <div>
            <h5>Payout Transactions</h5>
            <small>
              Showing {paginatedPayouts.length} of {filteredPayouts.length} payouts
            </small>
          </div>
        </div>

        <div className="wallet-table-wrap">
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
            </div>
          ) : filteredPayouts.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
              <div className="h-14 w-14 rounded-2xl bg-[#f97316]/10 flex items-center justify-center mb-4">
                <ArrowUpRight className="h-7 w-7 text-[#f97316]/40" />
              </div>
              <p className="text-sm font-semibold text-[#566a7f]">No payout transactions found</p>
              <p className="mt-1 text-xs text-[#a1acb8] max-w-sm">
                Adjust your filters or check back when agents request withdrawals.
              </p>
            </div>
          ) : (
            <table className="wallet-table">
              <thead>
                <tr>
                  <th>User</th>
                  <th>Amount</th>
                  <th>Fee</th>
                  <th>Status</th>
                  <th>Recipient</th>
                  <th>Date</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {paginatedPayouts.map((payout) => (
                  <tr
                    key={payout.id}
                    className={cn(
                      (payout.status === "locked" || payout.status === "processing") && "is-pending",
                      payout.status === "failed" && "bg-rose-50/40",
                    )}
                  >
                    <td data-label="User" className="wallet-user-cell">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong>{payout.profile?.full_name || "Unknown User"}</strong>
                        {getRoleBadge(payout.profile?.role)}
                      </div>
                      <span>{payout.profile?.email}</span>
                    </td>
                    <td data-label="Amount">
                      <strong className="text-base text-[#233446]">{formatGhs(Math.abs(payout.amount))}</strong>
                      <span className="block text-xs text-[#697a8d] mt-0.5">
                        Total {formatGhs(Math.abs(payout.total_debit))}
                      </span>
                    </td>
                    <td data-label="Fee">{formatGhs(payout.fee || 0)}</td>
                    <td data-label="Status">{getStatusBadge(payout.status)}</td>
                    <td data-label="Recipient">
                      {payout.recipient_phone ? (
                        <span className="inline-flex items-center gap-1.5 text-sm">
                          <Phone className="h-3.5 w-3.5 text-[#a1acb8]" />
                          {payout.recipient_phone}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td data-label="Date">
                      <span className="block text-sm font-medium text-[#697a8d]">
                        {format(new Date(payout.created_at), "MMM d, yyyy")}
                      </span>
                      <span className="block text-xs text-[#a1acb8]">
                        {format(new Date(payout.created_at), "h:mm a")}
                      </span>
                    </td>
                    <td data-label="Action">
                      <button
                        type="button"
                        className="wallet-topups-credit-btn bg-white border border-[#e4e6ef] text-[#f97316] hover:bg-[#f97316]/10 hover:border-[#f97316]/30"
                        onClick={() => setSelectedPayout(payout)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        View
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        {totalPages > 1 && (
          <div className="orders-pagination flex flex-col gap-3 border-t border-[#e4e6ef] px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-sm text-[#697a8d]">
              Page {page} of {totalPages}
            </p>
            <div className="flex gap-2">
              <Button
                variant="outline"
                size="sm"
                className="h-9 rounded-lg border-[#d9dee3] flex-1 sm:flex-none"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page === 1}
              >
                <ChevronLeft className="h-4 w-4 mr-1" />
                Previous
              </Button>
              <Button
                variant="outline"
                size="sm"
                className="h-9 rounded-lg border-[#d9dee3] flex-1 sm:flex-none"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page === totalPages}
              >
                Next
                <ChevronRight className="h-4 w-4 ml-1" />
              </Button>
            </div>
          </div>
        )}
      </div>

      <Dialog open={!!selectedPayout} onOpenChange={() => setSelectedPayout(null)}>
        <DialogContent className="max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl border-[#e4e6ef] p-0">
          <DialogHeader className="border-b border-[#e4e6ef] bg-gradient-to-r from-[#f97316]/10 to-white px-6 py-4">
            <DialogTitle className="flex items-center gap-3 text-[#566a7f]">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#f97316] text-white shadow-sm">
                <Code className="h-5 w-5" />
              </span>
              Payout Details
            </DialogTitle>
            <DialogDescription className="text-[#697a8d]">
              API response and transaction details
            </DialogDescription>
          </DialogHeader>

          {selectedPayout && (
            <div className="space-y-5 px-6 py-5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-xl border border-[#e4e6ef] bg-[#f8f9fa] p-3">
                  <p className="text-xs text-[#a1acb8]">User</p>
                  <p className="font-semibold text-[#566a7f]">{selectedPayout.profile?.full_name || "Unknown"}</p>
                </div>
                <div className="rounded-xl border border-[#e4e6ef] bg-[#f8f9fa] p-3">
                  <p className="text-xs text-[#a1acb8]">Amount</p>
                  <p className="font-semibold text-[#566a7f]">{formatGhs(Math.abs(selectedPayout.amount))}</p>
                </div>
                <div className="rounded-xl border border-[#e4e6ef] bg-[#f8f9fa] p-3">
                  <p className="text-xs text-[#a1acb8]">Status</p>
                  <div className="mt-1">{getStatusBadge(selectedPayout.status)}</div>
                </div>
                <div className="rounded-xl border border-[#e4e6ef] bg-[#f8f9fa] p-3">
                  <p className="text-xs text-[#a1acb8]">Recipient</p>
                  <p className="font-semibold text-[#566a7f]">{selectedPayout.recipient_phone || "N/A"}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-[#e4e6ef] bg-[#f8f9fa] p-4">
                <div>
                  <p className="text-xs text-[#a1acb8]">Commission balance before</p>
                  <p className="text-lg font-bold text-[#566a7f]">
                    {selectedPayout.balance_before != null ? formatGhs(selectedPayout.balance_before) : "N/A"}
                  </p>
                </div>
                <div>
                  <p className="text-xs text-[#a1acb8]">Commission balance after</p>
                  <p className="text-lg font-bold text-[#566a7f]">
                    {selectedPayout.balance_after != null ? formatGhs(selectedPayout.balance_after) : "N/A"}
                  </p>
                </div>
              </div>

              {selectedPayout.moolre_response && (
                <div className="rounded-xl border border-[#e4e6ef] p-3">
                  <p className="text-xs text-[#a1acb8] mb-2">Moolre txstatus</p>
                  {(() => {
                    const txstatus = (selectedPayout.moolre_response as { data?: { txstatus?: number } })?.data?.txstatus;
                    if (txstatus === 1) return <span className="orders-status-badge orders-badge--completed">1 — Successful</span>;
                    if (txstatus === 0) return <span className="orders-status-badge orders-badge--pending">0 — Pending</span>;
                    if (txstatus === 2) return <span className="orders-status-badge orders-badge--failed">2 — Failed</span>;
                    if (txstatus === 3) return <span className="orders-status-badge orders-badge--muted">3 — Unknown</span>;
                    return <span className="text-sm text-[#697a8d]">Not available</span>;
                  })()}
                </div>
              )}

              <div>
                <p className="text-sm font-semibold text-[#566a7f] mb-2">Reference</p>
                <div className="rounded-xl border border-[#e4e6ef] bg-[#f8f9fa] p-3 font-mono text-xs break-all text-[#697a8d]">
                  {selectedPayout.reference || "N/A"}
                </div>
              </div>

              <div>
                <p className="text-sm font-semibold text-[#566a7f] mb-2 flex items-center gap-2">
                  <Code className="h-4 w-4" />
                  Moolre API Response
                </p>
                <div className="rounded-xl border border-[#e4e6ef] bg-[#f8f9fa] p-4 overflow-x-auto">
                  {selectedPayout.moolre_response ? (
                    <pre className="text-xs font-mono whitespace-pre-wrap text-[#566a7f]">
                      {JSON.stringify(selectedPayout.moolre_response, null, 2)}
                    </pre>
                  ) : (
                    <p className="text-sm text-[#697a8d] italic">No API response recorded yet</p>
                  )}
                </div>
              </div>

              {(selectedPayout.status === "locked" || selectedPayout.status === "processing") && (
                <DialogFooter className="flex-col gap-2 border-t border-[#e4e6ef] pt-4 sm:flex-row">
                  <p className="text-xs text-[#697a8d] flex-1 text-left">
                    If the transfer was received but status is stuck, mark complete. If it failed, refund the user.
                  </p>
                  <Button
                    variant="destructive"
                    size="sm"
                    className="h-10 rounded-lg w-full sm:w-auto"
                    onClick={() => setActionPayout({ payout: selectedPayout, action: "refund" })}
                  >
                    <RotateCcw className="h-4 w-4 mr-1" />
                    Refund
                  </Button>
                  <Button
                    size="sm"
                    className="h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 w-full sm:w-auto"
                    onClick={() => setActionPayout({ payout: selectedPayout, action: "complete" })}
                  >
                    <CheckCircle2 className="h-4 w-4 mr-1" />
                    Mark Complete
                  </Button>
                </DialogFooter>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={!!actionPayout} onOpenChange={() => setActionPayout(null)}>
        <AlertDialogContent className="rounded-2xl">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {actionPayout?.action === "complete" ? "Complete Payout?" : "Refund Payout?"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {actionPayout?.action === "complete" ? (
                <>
                  This will mark the payout as successful. Only do this if you&apos;ve confirmed the user received the money.
                  <br /><br />
                  <strong>Amount:</strong> {formatGhs(actionPayout?.payout.amount || 0)}
                  <br />
                  <strong>Recipient:</strong> {actionPayout?.payout.recipient_phone}
                </>
              ) : (
                <>
                  This will refund {formatGhs((actionPayout?.payout.amount || 0) + (actionPayout?.payout.fee || 0))} back to the user&apos;s commission balance.
                  <br /><br />
                  <strong>User:</strong> {actionPayout?.payout.profile?.full_name || "Unknown"}
                </>
              )}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isActioning}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleManualAction} disabled={isActioning}>
              {isActioning && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {actionPayout?.action === "complete" ? "Confirm Complete" : "Confirm Refund"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default PayoutMonitoring;
