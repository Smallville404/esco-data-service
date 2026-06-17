import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { format, formatDistanceToNow } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  CreditCard,
  Eye,
  Loader2,
  Phone,
  RefreshCw,
  Search,
  ShoppingBag,
  Store,
  XCircle,
  Zap,
  RefreshCcw,
} from "lucide-react";
import { cn } from "@/lib/utils";
import mtnIcon from "@/assets/networks/mtn.svg";
import telecelIcon from "@/assets/networks/telecel.svg";
import atIcon from "@/assets/networks/at.svg";

type StatusFilter = "all" | "pending" | "paid" | "failed";

interface StorefrontPaymentRow {
  id: string;
  agent_id: string;
  customer_phone: string;
  customer_name: string | null;
  order_type: string;
  product_details: unknown;
  amount: number;
  status: string;
  payment_reference: string | null;
  payment_status: string;
  gateway_reference: string | null;
  created_at: string;
  updated_at: string;
  commission_credited?: boolean;
  source: "order" | "intent";
  payer_phone?: string | null;
  profiles?: {
    full_name: string | null;
    email: string | null;
    store_name: string | null;
  } | null;
}

const LIST_QUERY_KEY = ["super-admin-storefront-payments"] as const;

const statusStyles: Record<string, { label: string; bg: string; text: string }> = {
  pending: { label: "Pending", bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-400" },
  awaiting_payment: { label: "Pending", bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-400" },
  expired: { label: "Pending", bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-400" },
  processing: { label: "Processing", bg: "bg-sky-50 dark:bg-sky-950/40", text: "text-sky-700 dark:text-sky-400" },
  paid: { label: "Paid", bg: "bg-emerald-50 dark:bg-emerald-950/40", text: "text-emerald-700 dark:text-emerald-400" },
  confirmed: { label: "Paid", bg: "bg-emerald-50 dark:bg-emerald-950/40", text: "text-emerald-700 dark:text-emerald-400" },
  completed: { label: "Paid", bg: "bg-emerald-50 dark:bg-emerald-950/40", text: "text-emerald-700 dark:text-emerald-400" },
  failed: { label: "Failed", bg: "bg-rose-50 dark:bg-rose-950/40", text: "text-rose-700 dark:text-rose-400" },
  cancelled: { label: "Cancelled", bg: "bg-rose-50 dark:bg-rose-950/40", text: "text-rose-700 dark:text-rose-400" },
};

function getNetworkFromDetails(details: unknown, orderType: string): string {
  if (orderType === "afa_registration") return "mtn";
  const item = Array.isArray(details) ? details[0] : details;
  if (!item || typeof item !== "object") return "mtn";
  const d = item as { details?: { networkName?: string }; network?: string };
  const name = (d.details?.networkName || d.network || "").toLowerCase();
  if (name.includes("telecel") || name.includes("vodafone")) return "telecel";
  if (name.includes("at") || name.includes("airteltigo") || name.includes("airtel") || name.includes("tigo")) return "at";
  return "mtn";
}

const networkIcons: Record<string, string> = { mtn: mtnIcon, telecel: telecelIcon, at: atIcon };

function getProductLabel(details: unknown, orderType: string): string {
  if (orderType === "afa_registration") return "AFA Registration";
  const item = Array.isArray(details) ? details[0] : details;
  if (!item || typeof item !== "object") return "Store order";
  const p = item as { name?: string; details?: { sizeGb?: number; networkName?: string } };
  if (p.details?.sizeGb) {
    return `${p.details.sizeGb}GB ${p.details.networkName || ""}`.trim();
  }
  return p.name || "Store order";
}

function isPendingStatus(status: string) {
  return ["pending", "awaiting_payment", "expired", "processing"].includes(status);
}

function isPaidStatus(status: string) {
  return ["paid", "confirmed", "completed"].includes(status);
}

function isFailedStatus(status: string) {
  return ["failed", "cancelled"].includes(status);
}

function matchesStatusFilter(row: StorefrontPaymentRow, filter: StatusFilter) {
  const ps = row.payment_status || row.status;
  if (filter === "all") return true;
  if (filter === "pending") return isPendingStatus(ps);
  if (filter === "paid") return isPaidStatus(ps);
  return isFailedStatus(ps);
}

export default function PendingStorefrontOrders() {
  const { role } = useAuth();
  const queryClient = useQueryClient();
  const { paymentGateway } = usePlatformDefaults();
  const isPaystack = paymentGateway === "paystack";

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selected, setSelected] = useState<StorefrontPaymentRow | null>(null);
  const [checkingId, setCheckingId] = useState<string | null>(null);
  const [dismissTarget, setDismissTarget] = useState<StorefrontPaymentRow | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search.trim()), 350);
    return () => clearTimeout(timer);
  }, [search]);

  const { data: rows = [], isLoading, refetch, isFetching } = useQuery({
    queryKey: [...LIST_QUERY_KEY, debouncedSearch],
    queryFn: async (): Promise<StorefrontPaymentRow[]> => {
      const searchFilter = debouncedSearch
        ? `customer_phone.ilike.%${debouncedSearch}%,customer_name.ilike.%${debouncedSearch}%,payment_reference.ilike.%${debouncedSearch}%`
        : null;

      let ordersQuery = supabase
        .from("storefront_orders")
        .select(`
          *,
          profiles:agent_id ( full_name, email, store_name )
        `)
        .order("created_at", { ascending: false })
        .limit(300);

      if (searchFilter) ordersQuery = ordersQuery.or(searchFilter);

      let intentsQuery = supabase
        .from("storefront_payment_intents")
        .select(`
          *,
          profiles:agent_id ( full_name, email, store_name )
        `)
        .order("created_at", { ascending: false })
        .limit(300);

      if (searchFilter) intentsQuery = intentsQuery.or(searchFilter);

      const [{ data: orders, error: ordersError }, { data: intents, error: intentsError }] =
        await Promise.all([ordersQuery, intentsQuery]);

      if (ordersError) throw ordersError;
      if (intentsError) throw intentsError;

      const orderRows: StorefrontPaymentRow[] = (orders || []).map((o) => ({
        id: o.id,
        agent_id: o.agent_id,
        customer_phone: o.customer_phone,
        customer_name: o.customer_name,
        order_type: o.order_type,
        product_details: o.product_details,
        amount: Number(o.amount),
        status: o.status,
        payment_reference: o.payment_reference,
        payment_status: o.payment_status,
        gateway_reference: o.moolre_transaction_id,
        created_at: o.created_at,
        updated_at: o.updated_at,
        commission_credited: o.commission_credited,
        source: "order",
        profiles: o.profiles as StorefrontPaymentRow["profiles"],
      }));

      const orderRefs = new Set(orderRows.map((o) => o.payment_reference).filter(Boolean));

      const intentRows: StorefrontPaymentRow[] = (intents || [])
        .filter((i) => !orderRefs.has(i.payment_reference))
        .map((i) => ({
          id: i.id,
          agent_id: i.agent_id,
          customer_phone: i.customer_phone,
          customer_name: i.customer_name,
          order_type: i.order_type,
          product_details: i.product_details,
          amount: Number(i.amount),
          status: i.payment_status === "pending" ? "awaiting_payment" : i.payment_status,
          payment_reference: i.payment_reference,
          payment_status: i.payment_status,
          gateway_reference: i.moolre_transaction_id,
          created_at: i.created_at,
          updated_at: i.updated_at,
          commission_credited: false,
          source: "intent",
          payer_phone: i.payer_phone,
          profiles: i.profiles as StorefrontPaymentRow["profiles"],
        }));

      return [...orderRows, ...intentRows].sort(
        (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
      );
    },
    enabled: role === "super_admin",
    staleTime: 30_000,
  });

  useEffect(() => {
    if (role !== "super_admin") return;

    const invalidate = () => {
      void queryClient.invalidateQueries({ queryKey: LIST_QUERY_KEY });
    };

    const channel = supabase
      .channel("super-admin-storefront-payments")
      .on("postgres_changes", { event: "*", schema: "public", table: "storefront_orders" }, invalidate)
      .on("postgres_changes", { event: "*", schema: "public", table: "storefront_payment_intents" }, invalidate)
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [role, queryClient]);

  const filteredRows = useMemo(
    () => rows.filter((row) => matchesStatusFilter(row, statusFilter)),
    [rows, statusFilter],
  );

  const counts = useMemo(
    () =>
      rows.reduce(
        (acc, row) => {
          acc.all++;
          const ps = row.payment_status || row.status;
          if (isPendingStatus(ps)) acc.pending++;
          else if (isPaidStatus(ps)) acc.paid++;
          else if (isFailedStatus(ps)) acc.failed++;
          return acc;
        },
        { all: 0, pending: 0, paid: 0, failed: 0 },
      ),
    [rows],
  );

  const syncMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("verify-storefront-payments");
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast.success(data?.message || `Synced — ${data?.confirmed || 0} payment(s) confirmed`);
      void refetch();
    },
    onError: (error: Error) => {
      toast.error(error.message || "Could not sync payments");
    },
  });

  const verifyOneMutation = useMutation({
    mutationFn: async (row: StorefrontPaymentRow) => {
      const body = row.source === "intent" ? { intentId: row.id } : { orderId: row.id };
      const { data, error } = await supabase.functions.invoke("verify-storefront-payments", { body });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      if (data?.confirmed > 0) {
        toast.success("Payment confirmed — order is being fulfilled.");
      } else {
        toast.info(data?.message || "Customer has not completed payment on their phone yet.");
      }
      void refetch();
      setCheckingId(null);
    },
    onError: (error: Error) => {
      toast.error(error.message || "Verification failed");
      setCheckingId(null);
    },
  });

  const dismissMutation = useMutation({
    mutationFn: async (row: StorefrontPaymentRow) => {
      const note = `Dismissed by platform admin at ${new Date().toISOString()}`;
      if (row.source === "intent") {
        const { error } = await supabase
          .from("storefront_payment_intents")
          .update({ payment_status: "cancelled", updated_at: new Date().toISOString() })
          .eq("id", row.id);
        if (error) throw error;
        return;
      }
      const { error } = await supabase
        .from("storefront_orders")
        .update({
          payment_status: "cancelled",
          status: "cancelled",
          notes: note,
          updated_at: new Date().toISOString(),
        })
        .eq("id", row.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Payment request dismissed");
      setDismissTarget(null);
      void refetch();
    },
    onError: (error: Error) => {
      toast.error(error.message || "Could not dismiss");
    },
  });

  if (role !== "super_admin") {
    return (
      <div className="wallet-sneat-page storefront-payments-page flex min-h-[400px] items-center justify-center pb-20 md:pb-8">
        <div className="max-w-md rounded-xl border border-[#e6e9ef] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/10 text-amber-600">
            <AlertTriangle className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-extrabold text-[#233446]">Access denied</h2>
          <p className="mt-2 text-sm text-[#697a8d]">Only platform admins can view storefront payments.</p>
        </div>
      </div>
    );
  }

  const gatewayLabel = isPaystack ? "Paystack MoMo" : "Moolre MoMo";
  const searchPlaceholder = isPaystack
    ? "Search phone, merchant, or Paystack reference…"
    : "Search phone, merchant, or payment reference…";

  const statusTabs: { id: StatusFilter; label: string; description: string; icon: typeof ShoppingBag }[] = [
    { id: "all", label: "All", description: "Every checkout", icon: ShoppingBag },
    { id: "pending", label: "Pending", description: "Awaiting MoMo", icon: Clock },
    { id: "paid", label: "Paid", description: "Confirmed", icon: CheckCircle2 },
    { id: "failed", label: "Failed", description: "Cancelled / failed", icon: XCircle },
  ];

  const statCards = [
    {
      label: "Total",
      value: String(counts.all),
      icon: ShoppingBag,
      cardClass: "border-[#f97316]/20 from-[#fff7ed] to-white",
      accentClass: "bg-[#f97316]",
    },
    {
      label: "Pending",
      value: String(counts.pending),
      icon: Clock,
      cardClass: "border-amber-200 from-amber-50 to-white",
      accentClass: "bg-amber-500",
    },
    {
      label: "Paid",
      value: String(counts.paid),
      icon: CheckCircle2,
      cardClass: "border-emerald-200 from-emerald-50 to-white",
      accentClass: "bg-emerald-500",
    },
    {
      label: "Failed",
      value: String(counts.failed),
      icon: XCircle,
      cardClass: "border-rose-200 from-rose-50 to-white",
      accentClass: "bg-rose-500",
    },
  ];

  return (
    <div className="wallet-sneat-page wallet-topups-page storefront-payments-page pb-20 md:pb-8">
      <section className="storefront-payments-hero">
        <div className="storefront-payments-hero__backdrop" aria-hidden="true">
          <div className="storefront-payments-hero__gradient" />
          <span className="storefront-payments-hero__glow storefront-payments-hero__glow--a" />
          <span className="storefront-payments-hero__glow storefront-payments-hero__glow--b" />
        </div>
        <div className="storefront-payments-hero__content">
          <div className="storefront-payments-hero__main">
            <div className="storefront-payments-hero__badge">
              <ShoppingBag className="h-3.5 w-3.5" />
              Store checkout
            </div>
            <h1>Storefront Payments</h1>
            <p>
              Customer checkout on merchant stores · <strong>{gatewayLabel}</strong>
            </p>
            <div className="storefront-payments-hero__actions">
              <button
                type="button"
                className="storefront-payments-hero__sync-btn"
                disabled={syncMutation.isPending}
                onClick={() => syncMutation.mutate()}
              >
                {syncMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCcw className="h-4 w-4" />
                )}
                {isPaystack ? "Sync Paystack" : "Sync payments"}
              </button>
              <button
                type="button"
                className="storefront-payments-hero__refresh-btn"
                onClick={() => refetch()}
                disabled={isFetching}
              >
                <RefreshCw className={cn("h-4 w-4", isFetching && "animate-spin")} />
                Refresh
              </button>
            </div>
          </div>
          <div className="storefront-payments-hero__stat-pill">
            <Store className="h-4 w-4 shrink-0 text-[#fdba74]" />
            <div>
              <span>Live monitor</span>
              <strong>{counts.pending} pending</strong>
            </div>
          </div>
        </div>
      </section>

      <div className="wallet-topups-stat-grid storefront-payments-stat-grid">
        {statCards.map((stat) => {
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

      <div className="storefront-payments-panel">
        <div className="sneat-line-tabs storefront-payments-tabs" role="tablist" aria-label="Payment status">
          {statusTabs.map((tab) => {
            const Icon = tab.icon;
            const isActive = statusFilter === tab.id;
            const count = counts[tab.id];
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={cn("sneat-line-tab", isActive && "is-active")}
                onClick={() => setStatusFilter(tab.id)}
              >
                <Icon />
                <span className="storefront-payments-tab-label">
                  <span>{tab.label}</span>
                  <small>{tab.description}</small>
                </span>
                <span
                  className={cn(
                    "sneat-line-tab-count",
                    tab.id === "pending" && count > 0 && !isActive && "is-pending",
                  )}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="storefront-payments-panel__body">
          {isPaystack && counts.pending > 0 && (
            <div className="wallet-topups-alert storefront-payments-paystack-alert">
              <CreditCard className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
              <div>
                <strong>Pending MoMo approvals</strong>
                Use <strong>Verify</strong> on a row or <strong>Sync Paystack</strong> to pull the latest status.
              </div>
            </div>
          )}

          <div className="wallet-topups-toolbar storefront-payments-toolbar">
            <div className="wallet-topups-search">
              <Search />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={searchPlaceholder}
              />
            </div>
          </div>

          {isLoading ? (
            <div className="storefront-payments-list">
              {[1, 2, 3, 4].map((i) => (
                <Skeleton key={i} className="h-28 w-full rounded-xl" />
              ))}
            </div>
          ) : filteredRows.length === 0 ? (
            <div className="storefront-payments-empty">
              <ShoppingBag className="h-12 w-12 text-[#d9dee3]" />
              <p>No storefront payments</p>
              <span>
                {rows.length === 0
                  ? "Payments from public store links will show up here."
                  : "Nothing matches this filter or search."}
              </span>
            </div>
          ) : (
            <div className="storefront-payments-list">
              {filteredRows.map((row, index) => {
                const ps = row.payment_status || row.status;
                const style = statusStyles[ps] || statusStyles.pending;
                const network = getNetworkFromDetails(row.product_details, row.order_type);
                const product = getProductLabel(row.product_details, row.order_type);
                const merchant = row.profiles?.store_name || row.profiles?.full_name || "Merchant";
                const pending = isPendingStatus(ps);

                return (
                  <div
                    key={`${row.source}-${row.id}`}
                    className={cn("storefront-payment-card", pending && "is-pending")}
                    style={{ animationDelay: `${Math.min(index, 10) * 0.04}s` }}
                  >
                    <div className="storefront-payment-card__glow" aria-hidden="true" />
                    <div className="storefront-payment-card__main">
                      <img
                        src={networkIcons[network] || networkIcons.mtn}
                        alt=""
                        className="storefront-payment-card__network"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="storefront-payment-card__title-row">
                          <strong className="truncate">{product}</strong>
                          <span className={cn("storefront-payment-card__status", style.bg, style.text)}>
                            {style.label}
                          </span>
                          {row.source === "intent" && pending && (
                            <span className="storefront-payment-card__intent-badge">Awaiting checkout</span>
                          )}
                        </div>
                        <div className="storefront-payment-card__meta">
                          <span>
                            <Store className="h-3 w-3" />
                            {merchant}
                          </span>
                          <span>
                            <Phone className="h-3 w-3" />
                            {row.customer_phone}
                          </span>
                          <span>
                            <Clock className="h-3 w-3" />
                            {formatDistanceToNow(new Date(row.created_at), { addSuffix: true })}
                          </span>
                        </div>
                      </div>
                      <div className="storefront-payment-card__amount">
                        GHS {row.amount.toFixed(2)}
                      </div>
                    </div>
                    <div className="storefront-payment-card__actions">
                      <button
                        type="button"
                        className="storefront-payment-card__action-btn"
                        onClick={() => setSelected(row)}
                      >
                        <Eye className="h-3.5 w-3.5" />
                        Details
                      </button>
                      {pending && (
                        <>
                          <button
                            type="button"
                            className="storefront-payment-card__action-btn storefront-payment-card__action-btn--primary"
                            disabled={checkingId === row.id}
                            onClick={() => {
                              setCheckingId(row.id);
                              verifyOneMutation.mutate(row);
                            }}
                          >
                            {checkingId === row.id ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <Zap className="h-3.5 w-3.5" />
                            )}
                            Verify
                          </button>
                          <button
                            type="button"
                            className="storefront-payment-card__action-btn storefront-payment-card__action-btn--muted"
                            onClick={() => setDismissTarget(row)}
                          >
                            Dismiss
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <Dialog open={!!selected} onOpenChange={(open) => !open && setSelected(null)}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Payment details</DialogTitle>
            <DialogDescription>
              {selected?.source === "intent" ? "Checkout started — payment not completed yet" : "Storefront order record"}
            </DialogDescription>
          </DialogHeader>
          {selected && (
            <div className="space-y-3 text-sm">
              <div className="grid grid-cols-2 gap-2">
                <span className="text-muted-foreground">Product</span>
                <span className="font-medium text-right">{getProductLabel(selected.product_details, selected.order_type)}</span>
                <span className="text-muted-foreground">Amount</span>
                <span className="font-medium text-right">GHS {selected.amount.toFixed(2)}</span>
                <span className="text-muted-foreground">Status</span>
                <span className="font-medium text-right capitalize">{selected.payment_status || selected.status}</span>
                <span className="text-muted-foreground">Merchant</span>
                <span className="font-medium text-right truncate">
                  {selected.profiles?.store_name || selected.profiles?.full_name || "—"}
                </span>
                <span className="text-muted-foreground">Customer</span>
                <span className="font-medium text-right">{selected.customer_phone}</span>
                {selected.customer_name && (
                  <>
                    <span className="text-muted-foreground">Name</span>
                    <span className="font-medium text-right">{selected.customer_name}</span>
                  </>
                )}
                <span className="text-muted-foreground">Reference</span>
                <span className="font-mono text-xs text-right break-all">{selected.payment_reference || "—"}</span>
                <span className="text-muted-foreground">Created</span>
                <span className="text-right">{format(new Date(selected.created_at), "MMM d, yyyy · HH:mm")}</span>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <Dialog open={!!dismissTarget} onOpenChange={(open) => !open && setDismissTarget(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Dismiss payment request?</DialogTitle>
            <DialogDescription>
              This marks the checkout as cancelled. Only do this if the customer abandoned payment — it does not refund a completed Paystack charge.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setDismissTarget(null)}>
              Keep
            </Button>
            <Button
              variant="destructive"
              disabled={dismissMutation.isPending}
              onClick={() => dismissTarget && dismissMutation.mutate(dismissTarget)}
            >
              {dismissMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Dismiss"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
