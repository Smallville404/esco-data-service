import { useState, useMemo } from "react";
import { sendWalletCreditSms } from "@/lib/sms";
import { useAuth } from "@/contexts/AuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Search,
  Filter,
  RefreshCw,
  Wallet,
  Clock,
  CheckCircle2,
  XCircle,
  Zap,
  FileText,
  Download,
  ArrowUpDown,
  Calendar,
  CheckCheck,
  Loader2,
  AlertTriangle,
} from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import * as XLSX from "xlsx";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarComponent } from "@/components/ui/calendar";
import { toast } from "sonner";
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

interface InstantTopup {
  id: string;
  amount: number;
  status: string;
  type: string;
  description: string | null;
  created_at: string;
  user_id: string;
  external_reference: string | null;
  profiles: {
    full_name: string | null;
    email: string;
    phone_number: string | null;
    role: string;
  } | null;
}

interface ManualTopup {
  id: string;
  amount: number;
  status: string;
  reference_code: string;
  created_at: string;
  expires_at: string;
  user_id: string;
  momo_transaction_id: string | null;
  sender_name: string | null;
  matched_at: string | null;
  credited_at: string | null;
  profiles: {
    full_name: string | null;
    email: string;
    phone_number: string | null;
    role: string;
  } | null;
}

type SortDirection = "asc" | "desc";
type SortField = "created_at" | "amount" | "status";

export default function WalletTopups() {
  const { role, user } = useAuth();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"instant" | "manual">("instant");
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [sortField, setSortField] = useState<SortField>("created_at");
  const [sortDirection, setSortDirection] = useState<SortDirection>("desc");
  const [dateRange, setDateRange] = useState<{
    from: Date | undefined;
    to: Date | undefined;
  }>({ from: undefined, to: undefined });
  const [confirmDialogOpen, setConfirmDialogOpen] = useState(false);
  const [selectedTopup, setSelectedTopup] = useState<{ id: string; type: "instant" | "manual"; amount: number; userName: string; phone?: string; userId?: string } | null>(null);

  // Mutation to complete instant topup
  const completeInstantMutation = useMutation({
    mutationFn: async (transactionId: string) => {
      const { data, error } = await supabase.rpc("super_admin_complete_instant_topup", {
        p_transaction_id: transactionId,
      });
      if (error) throw error;
      const result = data as { success: boolean; error?: string; amount_credited?: number; new_balance?: number } | null;
      if (!result?.success) throw new Error(result?.error || "Failed to complete topup");
      return result;
    },
    onSuccess: async (data) => {
      toast.success(`Successfully credited GHS ${(data.amount_credited ?? 0).toFixed(2)}`);
      queryClient.invalidateQueries({ queryKey: ["instant-topups"] });
      // Send SMS notification
      if (selectedTopup?.phone) {
        try {
          await sendWalletCreditSms(
            selectedTopup.phone,
            selectedTopup.userName,
            data.amount_credited ?? 0,
            data.new_balance ?? 0
          );
        } catch (e) {
          console.error("Failed to send topup SMS:", e);
        }
      }
      setConfirmDialogOpen(false);
      setSelectedTopup(null);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  // Mutation to complete manual topup
  const completeManualMutation = useMutation({
    mutationFn: async (topupId: string) => {
      const { data, error } = await supabase.rpc("super_admin_complete_manual_topup", {
        p_topup_id: topupId,
      });
      if (error) throw error;
      const result = data as { success: boolean; error?: string; amount_credited?: number; new_balance?: number } | null;
      if (!result?.success) throw new Error(result?.error || "Failed to complete topup");
      return result;
    },
    onSuccess: async (data) => {
      toast.success(`Successfully credited GHS ${(data.amount_credited ?? 0).toFixed(2)}`);
      queryClient.invalidateQueries({ queryKey: ["manual-topups"] });
      // Send SMS notification
      if (selectedTopup?.phone) {
        try {
          await sendWalletCreditSms(
            selectedTopup.phone,
            selectedTopup.userName,
            data.amount_credited ?? 0,
            data.new_balance ?? 0
          );
        } catch (e) {
          console.error("Failed to send topup SMS:", e);
        }
      }
      setConfirmDialogOpen(false);
      setSelectedTopup(null);
    },
    onError: (error: Error) => {
      toast.error(error.message);
    },
  });

  const handleCompleteTopup = (id: string, type: "instant" | "manual", amount: number, userName: string, phone?: string, userId?: string) => {
    setSelectedTopup({ id, type, amount, userName, phone, userId });
    setConfirmDialogOpen(true);
  };

  const confirmComplete = () => {
    if (!selectedTopup) return;
    if (selectedTopup.type === "instant") {
      completeInstantMutation.mutate(selectedTopup.id);
    } else {
      completeManualMutation.mutate(selectedTopup.id);
    }
  };

  const isCompleting = completeInstantMutation.isPending || completeManualMutation.isPending;

  // Fetch instant topups (credit transactions - only wallet topups, not storefront commissions)
  const { data: instantTopups, isLoading: loadingInstant, refetch: refetchInstant } = useQuery({
    queryKey: ["instant-topups", dateRange.from?.toISOString(), dateRange.to?.toISOString()],
    queryFn: async () => {
      // Default to last 30 days if no date range selected
      const fromDate = dateRange.from || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const toDate = dateRange.to ? new Date(new Date(dateRange.to).setHours(23, 59, 59, 999)) : new Date();

      let query = supabase
        .from("transactions")
        .select(`
          id,
          amount,
          status,
          type,
          description,
          created_at,
          user_id,
          external_reference
        `)
        .eq("type", "credit")
        .or("description.ilike.%top-up%,description.ilike.%topup%,description.ilike.%top up%,description.ilike.%Moolre%,description.ilike.%manual MoMo deposit%")
        .gte("created_at", fromDate.toISOString())
        .lte("created_at", toDate.toISOString())
        .order("created_at", { ascending: false })
        .limit(500);

      const { data: transactions, error: txError } = await query;

      if (txError) throw txError;
      if (!transactions?.length) return [];

      // Get unique user IDs
      const userIds = [...new Set(transactions.map(t => t.user_id))];
      
      // Fetch profiles for all users
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, full_name, email, phone_number, role")
        .in("id", userIds);

      if (profilesError) throw profilesError;

      // Map profiles to transactions
      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
      
      return transactions.map(t => ({
        ...t,
        profiles: profileMap.get(t.user_id) || null,
      })) as InstantTopup[];
    },
    enabled: role === "super_admin",
  });

  // Fetch manual topups
  const { data: manualTopups, isLoading: loadingManual, refetch: refetchManual } = useQuery({
    queryKey: ["manual-topups", dateRange.from?.toISOString(), dateRange.to?.toISOString()],
    queryFn: async () => {
      const fromDate = dateRange.from || new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const toDate = dateRange.to ? new Date(new Date(dateRange.to).setHours(23, 59, 59, 999)) : new Date();

      const { data: topups, error: topupsError } = await supabase
        .from("pending_manual_topups")
        .select(`
          id,
          amount,
          status,
          reference_code,
          created_at,
          expires_at,
          user_id,
          momo_transaction_id,
          sender_name,
          matched_at,
          credited_at
        `)
        .gte("created_at", fromDate.toISOString())
        .lte("created_at", toDate.toISOString())
        .order("created_at", { ascending: false })
        .limit(500);

      if (topupsError) throw topupsError;
      if (!topups?.length) return [];

      const userIds = [...new Set(topups.map(t => t.user_id))];
      
      const { data: profiles, error: profilesError } = await supabase
        .from("profiles")
        .select("id, full_name, email, phone_number, role")
        .in("id", userIds);

      if (profilesError) throw profilesError;

      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
      
      return topups.map(t => ({
        ...t,
        profiles: profileMap.get(t.user_id) || null,
      })) as ManualTopup[];
    },
    enabled: role === "super_admin",
  });

  // Filter and sort instant topups
  const filteredInstantTopups = useMemo(() => {
    if (!instantTopups) return [];

    let filtered = [...instantTopups];

    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (t) =>
          t.profiles?.full_name?.toLowerCase().includes(query) ||
          t.profiles?.email?.toLowerCase().includes(query) ||
          t.profiles?.phone_number?.includes(query) ||
          t.description?.toLowerCase().includes(query) ||
          t.external_reference?.toLowerCase().includes(query)
      );
    }

    // Status filter
    if (statusFilter !== "all") {
      filtered = filtered.filter((t) => t.status === statusFilter);
    }

    // Date range filter
    if (dateRange.from) {
      filtered = filtered.filter((t) => new Date(t.created_at) >= dateRange.from!);
    }
    if (dateRange.to) {
      const toEnd = new Date(dateRange.to);
      toEnd.setHours(23, 59, 59, 999);
      filtered = filtered.filter((t) => new Date(t.created_at) <= toEnd);
    }

    // Sort
    filtered.sort((a, b) => {
      let aVal: string | number = a[sortField];
      let bVal: string | number = b[sortField];

      if (sortField === "amount") {
        aVal = Number(aVal);
        bVal = Number(bVal);
      }

      if (sortDirection === "asc") {
        return aVal > bVal ? 1 : -1;
      }
      return aVal < bVal ? 1 : -1;
    });

    return filtered;
  }, [instantTopups, searchQuery, statusFilter, sortField, sortDirection, dateRange]);

  // Filter and sort manual topups
  const filteredManualTopups = useMemo(() => {
    if (!manualTopups) return [];

    let filtered = [...manualTopups];

    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (t) =>
          t.profiles?.full_name?.toLowerCase().includes(query) ||
          t.profiles?.email?.toLowerCase().includes(query) ||
          t.profiles?.phone_number?.includes(query) ||
          t.reference_code.includes(query) ||
          t.sender_name?.toLowerCase().includes(query)
      );
    }

    // Status filter
    if (statusFilter !== "all") {
      filtered = filtered.filter((t) => t.status === statusFilter);
    }

    // Date range filter
    if (dateRange.from) {
      filtered = filtered.filter((t) => new Date(t.created_at) >= dateRange.from!);
    }
    if (dateRange.to) {
      const toEnd = new Date(dateRange.to);
      toEnd.setHours(23, 59, 59, 999);
      filtered = filtered.filter((t) => new Date(t.created_at) <= toEnd);
    }

    // Sort
    filtered.sort((a, b) => {
      let aVal: string | number = a[sortField];
      let bVal: string | number = b[sortField];

      if (sortField === "amount") {
        aVal = Number(aVal);
        bVal = Number(bVal);
      }

      if (sortDirection === "asc") {
        return aVal > bVal ? 1 : -1;
      }
      return aVal < bVal ? 1 : -1;
    });

    return filtered;
  }, [manualTopups, searchQuery, statusFilter, sortField, sortDirection, dateRange]);

  // Calculate stats
  const instantStats = useMemo(() => {
    if (!instantTopups) return { total: 0, completed: 0, pending: 0, totalAmount: 0 };
    const completed = instantTopups.filter((t) => t.status === "completed");
    const pending = instantTopups.filter((t) => t.status === "pending");
    return {
      total: instantTopups.length,
      completed: completed.length,
      pending: pending.length,
      totalAmount: completed.reduce((sum, t) => sum + Number(t.amount), 0),
    };
  }, [instantTopups]);

  const manualStats = useMemo(() => {
    if (!manualTopups) return { total: 0, credited: 0, pending: 0, expired: 0, totalAmount: 0 };
    const credited = manualTopups.filter((t) => t.status === "credited");
    const pending = manualTopups.filter((t) => t.status === "pending");
    const expired = manualTopups.filter((t) => t.status === "expired");
    return {
      total: manualTopups.length,
      credited: credited.length,
      pending: pending.length,
      expired: expired.length,
      totalAmount: credited.reduce((sum, t) => sum + Number(t.amount), 0),
    };
  }, [manualTopups]);

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "completed":
      case "credited":
        return (
          <span className="wallet-tx-badge success">
            <CheckCircle2 className="h-3 w-3" />
            {status === "credited" ? "Credited" : "Completed"}
          </span>
        );
      case "pending":
      case "matched":
        return (
          <span className="wallet-tx-badge topup">
            <Clock className="h-3 w-3" />
            {status === "matched" ? "Matched" : "Pending"}
          </span>
        );
      case "failed":
      case "expired":
        return (
          <span className="wallet-tx-badge debit">
            <XCircle className="h-3 w-3" />
            {status.charAt(0).toUpperCase() + status.slice(1)}
          </span>
        );
      default:
        return <Badge variant="secondary">{status}</Badge>;
    }
  };

  const activeStats =
    activeTab === "instant"
      ? [
          {
            label: "Total Credited",
            value: `GHS ${instantStats.totalAmount.toFixed(2)}`,
            icon: Wallet,
            cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
            accentClass: "bg-[#f97316]",
          },
          {
            label: "Successful",
            value: String(instantStats.completed),
            icon: CheckCircle2,
            cardClass: "border-emerald-200 from-emerald-50 to-white",
            accentClass: "bg-emerald-500",
          },
          {
            label: "Pending",
            value: String(instantStats.pending),
            icon: Clock,
            cardClass: "border-amber-200 from-amber-50 to-white",
            accentClass: "bg-amber-500",
          },
          {
            label: "Total Records",
            value: String(instantStats.total),
            icon: FileText,
            cardClass: "border-slate-200 from-slate-50 to-white",
            accentClass: "bg-slate-500",
          },
        ]
      : [
          {
            label: "Total Credited",
            value: `GHS ${manualStats.totalAmount.toFixed(2)}`,
            icon: Wallet,
            cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
            accentClass: "bg-[#f97316]",
          },
          {
            label: "Credited",
            value: String(manualStats.credited),
            icon: CheckCircle2,
            cardClass: "border-emerald-200 from-emerald-50 to-white",
            accentClass: "bg-emerald-500",
          },
          {
            label: "Awaiting Review",
            value: String(manualStats.pending),
            icon: Clock,
            cardClass: "border-amber-200 from-amber-50 to-white",
            accentClass: "bg-amber-500",
          },
          {
            label: "Total Records",
            value: String(manualStats.total),
            icon: FileText,
            cardClass: "border-slate-200 from-slate-50 to-white",
            accentClass: "bg-slate-500",
          },
        ];

  const tabItems = [
    {
      id: "instant" as const,
      label: "Instant MoMo",
      description: "Auto prompt top-ups",
      icon: Zap,
      count: instantStats.total,
    },
    {
      id: "manual" as const,
      label: "Manual MoMo",
      description: "Verify then credit",
      icon: FileText,
      count: manualStats.total,
    },
  ];

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("desc");
    }
  };

  const handleExport = () => {
    const data = activeTab === "instant" 
      ? filteredInstantTopups.map((t) => ({
          Date: format(new Date(t.created_at), "yyyy-MM-dd HH:mm"),
          User: t.profiles?.full_name || t.profiles?.email || "Unknown",
          Phone: t.profiles?.phone_number || "-",
          Amount: t.amount,
          Status: t.status,
          Description: t.description || "-",
          Reference: t.external_reference || "-",
        }))
      : filteredManualTopups.map((t) => ({
          Date: format(new Date(t.created_at), "yyyy-MM-dd HH:mm"),
          User: t.profiles?.full_name || t.profiles?.email || "Unknown",
          Phone: t.profiles?.phone_number || "-",
          Amount: t.amount,
          Status: t.status,
          "Reference Code": t.reference_code,
          "Sender Name": t.sender_name || "-",
          "MoMo ID": t.momo_transaction_id || "-",
        }));

    const ws = XLSX.utils.json_to_sheet(data);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, activeTab === "instant" ? "Instant Topups" : "Manual Topups");
    XLSX.writeFile(wb, `${activeTab}-topups-${format(new Date(), "yyyy-MM-dd")}.xlsx`);
  };

  const handleRefresh = () => {
    if (activeTab === "instant") {
      refetchInstant();
    } else {
      refetchManual();
    }
  };

  const clearFilters = () => {
    setSearchQuery("");
    setStatusFilter("all");
    setDateRange({ from: undefined, to: undefined });
  };

  if (role !== "super_admin") {
    return (
      <div className="wallet-sneat-page flex min-h-[400px] items-center justify-center">
        <div className="wallet-history-card max-w-md p-8 text-center">
          <XCircle className="mx-auto mb-4 h-12 w-12 text-red-500" />
          <h2 className="text-xl font-extrabold text-[#233446]">Access Denied</h2>
          <p className="mt-2 text-sm text-[#697a8d]">You don&apos;t have permission to view this page.</p>
        </div>
      </div>
    );
  }

  const isLoading = activeTab === "instant" ? loadingInstant : loadingManual;
  const hasActiveFilters = Boolean(searchQuery || statusFilter !== "all" || dateRange.from);

  return (
    <div className="wallet-sneat-page wallet-topups-page pb-20 md:pb-2">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="wallet-page-title min-w-0">
          <p>Review instant and manual MoMo deposits, then credit merchant wallets.</p>
        </div>
        <div className="wallet-topups-header-actions shrink-0">
          <button type="button" onClick={handleRefresh} className="flex-1 sm:flex-none">
            <RefreshCw className="h-4 w-4" />
            <span>Refresh</span>
          </button>
          <button type="button" onClick={handleExport} className="flex-1 sm:flex-none">
            <Download className="h-4 w-4" />
            <span>Export</span>
          </button>
        </div>
      </div>

      <div className="wallet-topups-stat-grid">
        {activeStats.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className={cn("wallet-topups-stat-card bg-gradient-to-br", stat.cardClass)}
            >
              <div className={cn("stat-accent", stat.accentClass)} />
              <div className="flex items-center justify-between gap-3">
                <div className={cn("stat-icon", stat.accentClass)}>
                  <Icon className="h-5 w-5" />
                </div>
              </div>
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
            </div>
          );
        })}
      </div>

      <div className="wallet-tabs wallet-topups-tabs" role="tablist" aria-label="Top-up type">
        {tabItems.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={cn("wallet-tab", isActive && "active")}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon className="wallet-tab-icon" />
              <span className="wallet-tab-copy">
                <span>{tab.label}</span>
                <small>{tab.description}</small>
              </span>
              <span className="wallet-tab-count">{tab.count}</span>
            </button>
          );
        })}
      </div>

      <div className="wallet-history-card">
        {activeTab === "manual" && manualStats.pending > 0 && (
          <div className="wallet-topups-alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <strong>{manualStats.pending} manual top-up{manualStats.pending === 1 ? "" : "s"} awaiting review</strong>
              Confirm the MoMo payment on your phone before tapping Complete to credit the wallet.
            </div>
          </div>
        )}

        <div className="wallet-topups-toolbar">
          <div className="wallet-topups-search">
            <Search />
            <input
              type="search"
              placeholder="Search name, email, phone, reference..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </div>
          <div className="wallet-topups-filter-row">
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="wallet-topups-filter-btn h-11 w-full min-w-[140px] border-[#e6e9ef] font-bold sm:w-[150px]">
                <Filter className="h-4 w-4" />
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                {activeTab === "instant" && <SelectItem value="failed">Failed</SelectItem>}
                {activeTab === "manual" && (
                  <>
                    <SelectItem value="credited">Credited</SelectItem>
                    <SelectItem value="matched">Matched</SelectItem>
                    <SelectItem value="expired">Expired</SelectItem>
                  </>
                )}
              </SelectContent>
            </Select>
            <Popover>
              <PopoverTrigger asChild>
                <button type="button" className="wallet-topups-filter-btn">
                  <Calendar className="h-4 w-4" />
                  {dateRange.from
                    ? dateRange.to
                      ? `${format(dateRange.from, "MMM d")} – ${format(dateRange.to, "MMM d")}`
                      : format(dateRange.from, "MMM d, yyyy")
                    : "Date range"}
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align={isMobile ? "center" : "end"}>
                <CalendarComponent
                  initialFocus
                  mode="range"
                  selected={{ from: dateRange.from, to: dateRange.to }}
                  onSelect={(range) => setDateRange({ from: range?.from, to: range?.to })}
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

        <div className="wallet-table-wrap">
          {activeTab === "instant" ? (
            <table className="wallet-table">
              <thead>
                <tr>
                  <th>
                    <button type="button" className="inline-flex items-center gap-1" onClick={() => handleSort("created_at")}>
                      Date <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th>User</th>
                  <th>Phone</th>
                  <th>
                    <button type="button" className="inline-flex items-center gap-1" onClick={() => handleSort("amount")}>
                      Amount <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th>
                    <button type="button" className="inline-flex items-center gap-1" onClick={() => handleSort("status")}>
                      Status <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th>Description</th>
                  <th>Reference</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 8 }).map((_, j) => (
                        <td key={j}>
                          <Skeleton className="h-4 w-full" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : filteredInstantTopups.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-[#697a8d]">
                      No instant top-ups found
                    </td>
                  </tr>
                ) : (
                  filteredInstantTopups.map((topup) => (
                    <tr key={topup.id} className={cn(topup.status === "pending" && "is-pending")}>
                      <td data-label="Date">{format(new Date(topup.created_at), "MMM d, yyyy HH:mm")}</td>
                      <td data-label="User" className="wallet-user-cell">
                        <strong>{topup.profiles?.full_name || "Unknown"}</strong>
                        <span>{topup.profiles?.email}</span>
                      </td>
                      <td data-label="Phone">{topup.profiles?.phone_number || "—"}</td>
                      <td data-label="Amount" className="font-extrabold text-[#233446]">
                        GHS {Number(topup.amount).toFixed(2)}
                      </td>
                      <td data-label="Status">{getStatusBadge(topup.status)}</td>
                      <td data-label="Description" className="wallet-topups-desc-cell">
                        {topup.description || "—"}
                      </td>
                      <td data-label="Reference" className="wallet-mono-cell">
                        {topup.external_reference?.slice(0, 16) || "—"}
                      </td>
                      <td data-label="Action">
                        {topup.status === "pending" && (
                          <button
                            type="button"
                            className="wallet-topups-credit-btn"
                            onClick={() =>
                              handleCompleteTopup(
                                topup.id,
                                "instant",
                                Number(topup.amount),
                                topup.profiles?.full_name || topup.profiles?.email || "Unknown",
                                topup.profiles?.phone_number,
                                topup.user_id,
                              )
                            }
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                            Credit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="wallet-table">
              <thead>
                <tr>
                  <th>
                    <button type="button" className="inline-flex items-center gap-1" onClick={() => handleSort("created_at")}>
                      Date <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th>User</th>
                  <th>Phone</th>
                  <th>
                    <button type="button" className="inline-flex items-center gap-1" onClick={() => handleSort("amount")}>
                      Amount <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th>
                    <button type="button" className="inline-flex items-center gap-1" onClick={() => handleSort("status")}>
                      Status <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th>Reference</th>
                  <th>Sender</th>
                  <th>MoMo ID</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i}>
                      {Array.from({ length: 9 }).map((_, j) => (
                        <td key={j}>
                          <Skeleton className="h-4 w-full" />
                        </td>
                      ))}
                    </tr>
                  ))
                ) : filteredManualTopups.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-12 text-center text-[#697a8d]">
                      No manual top-ups found
                    </td>
                  </tr>
                ) : (
                  filteredManualTopups.map((topup) => (
                    <tr
                      key={topup.id}
                      className={cn(
                        (topup.status === "pending" || topup.status === "matched") && "is-pending",
                      )}
                    >
                      <td data-label="Date">{format(new Date(topup.created_at), "MMM d, yyyy HH:mm")}</td>
                      <td data-label="User" className="wallet-user-cell">
                        <strong>{topup.profiles?.full_name || "Unknown"}</strong>
                        <span>{topup.profiles?.email}</span>
                      </td>
                      <td data-label="Phone">{topup.profiles?.phone_number || "—"}</td>
                      <td data-label="Amount" className="font-extrabold text-[#233446]">
                        GHS {Number(topup.amount).toFixed(2)}
                      </td>
                      <td data-label="Status">{getStatusBadge(topup.status)}</td>
                      <td data-label="Reference" className="wallet-mono-cell">
                        {topup.reference_code}
                      </td>
                      <td data-label="Sender">{topup.sender_name || "—"}</td>
                      <td data-label="MoMo ID" className="wallet-mono-cell">
                        {topup.momo_transaction_id || "—"}
                      </td>
                      <td data-label="Action">
                        {(topup.status === "pending" ||
                          topup.status === "matched" ||
                          topup.status === "expired") && (
                          <button
                            type="button"
                            className="wallet-topups-credit-btn"
                            onClick={() =>
                              handleCompleteTopup(
                                topup.id,
                                "manual",
                                Number(topup.amount),
                                topup.profiles?.full_name || topup.profiles?.email || "Unknown",
                                topup.profiles?.phone_number,
                                topup.user_id,
                              )
                            }
                          >
                            <CheckCheck className="h-3.5 w-3.5" />
                            Credit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </div>

      <AlertDialog open={confirmDialogOpen} onOpenChange={setConfirmDialogOpen}>
        <AlertDialogContent className="wallet-topup-dialog sm:max-w-md">
          <AlertDialogHeader className="wallet-topup-dialog-header text-left border-b-0 pb-0">
            <AlertDialogTitle className="text-lg font-extrabold text-[#233446]">
              Confirm wallet credit
            </AlertDialogTitle>
            <AlertDialogDescription className="text-sm text-[#697a8d]">
              Credit <strong className="text-[#233446]">GHS {selectedTopup?.amount.toFixed(2)}</strong> to{" "}
              <strong className="text-[#233446]">{selectedTopup?.userName}</strong>&apos;s wallet?
              <br />
              <br />
              Only confirm after you have verified the MoMo payment. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter className="gap-2 px-5 pb-5 sm:gap-3">
            <AlertDialogCancel disabled={isCompleting} className="rounded-lg">
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              onClick={confirmComplete}
              disabled={isCompleting}
              className="wallet-topups-credit-btn min-h-10 px-4 text-sm"
            >
              {isCompleting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Processing...
                </>
              ) : (
                <>
                  <CheckCheck className="h-4 w-4" />
                  Confirm credit
                </>
              )}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
