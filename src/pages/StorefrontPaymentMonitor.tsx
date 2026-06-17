import { useState, useEffect } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { format, formatDistanceToNow } from "date-fns";
import Lottie from "lottie-react";
import successAnimation from "@/assets/sucess.json";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Search,
  RefreshCw,
  Clock,
  Phone,
  CheckCircle2,
  XCircle,
  Eye,
  ShoppingBag,
  Loader2,
  SearchCheck,
  Zap,
  CreditCard,
  ArrowRight,
  User,
  AlertTriangle,
} from "lucide-react";

import mtnIcon from "@/assets/networks/mtn.svg";
import telecelIcon from "@/assets/networks/telecel.svg";
import atIcon from "@/assets/networks/at.svg";

interface StorefrontPayment {
  id: string;
  agent_id: string;
  customer_phone: string;
  customer_name: string | null;
  order_type: string;
  product_details: any;
  amount: number;
  status: string;
  payment_reference: string | null;
  payment_status: string;
  moolre_transaction_id: string | null;
  created_at: string;
  updated_at: string;
  commission_credited: boolean;
  source: "order" | "intent";
  payer_phone?: string | null;
  expires_at?: string;
  notes?: string | null;
}

type StatusFilter = "all" | "pending" | "paid" | "failed";

interface VerificationResult {
  type: "success" | "not_paid" | "error";
  message: string;
}

const statusStyles: Record<string, { label: string; bg: string; text: string; icon: React.ReactNode }> = {
  pending: { label: "Pending", bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-400", icon: <Clock className="h-3 w-3" /> },
  awaiting_payment: { label: "Pending", bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-400", icon: <Clock className="h-3 w-3" /> },
  expired: { label: "Pending", bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-400", icon: <Clock className="h-3 w-3" /> },
  paid: { label: "Paid", bg: "bg-emerald-50 dark:bg-emerald-950/40", text: "text-emerald-700 dark:text-emerald-400", icon: <CheckCircle2 className="h-3 w-3" /> },
  completed: { label: "Paid", bg: "bg-emerald-50 dark:bg-emerald-950/40", text: "text-emerald-700 dark:text-emerald-400", icon: <CheckCircle2 className="h-3 w-3" /> },
  confirmed: { label: "Paid", bg: "bg-emerald-50 dark:bg-emerald-950/40", text: "text-emerald-700 dark:text-emerald-400", icon: <CheckCircle2 className="h-3 w-3" /> },
  processing: { label: "Pending", bg: "bg-amber-50 dark:bg-amber-950/40", text: "text-amber-700 dark:text-amber-400", icon: <Loader2 className="h-3 w-3 animate-spin" /> },
  failed: { label: "Failed", bg: "bg-rose-50 dark:bg-rose-950/40", text: "text-rose-700 dark:text-rose-400", icon: <XCircle className="h-3 w-3" /> },
  cancelled: { label: "Failed", bg: "bg-rose-50 dark:bg-rose-950/40", text: "text-rose-700 dark:text-rose-400", icon: <XCircle className="h-3 w-3" /> },
};

function getNetworkFromDetails(details: any, orderType: string): string {
  if (orderType === "afa_registration") return "mtn";
  if (!details) return "mtn";
  const item = Array.isArray(details) ? details[0] : details;
  if (!item) return "mtn";
  const name = (item.details?.networkName || item.network || "").toLowerCase();
  if (name.includes("telecel") || name.includes("vodafone")) return "telecel";
  if (name.includes("at") || name.includes("airteltigo") || name.includes("airtel") || name.includes("tigo")) return "at";
  return "mtn";
}

const networkIcons: Record<string, string> = { mtn: mtnIcon, telecel: telecelIcon, at: atIcon };

function getProductLabel(details: any, orderType: string): string {
  if (orderType === "afa_registration") return "AFA Registration";
  if (!details) return "Bundle";
  const item = Array.isArray(details) ? details[0] : details;
  if (!item) return "Bundle";
  if (item.details?.sizeGb) {
    return `${item.details.sizeGb}GB ${item.details?.networkName || ""}`.trim();
  }
  return item.name || "Bundle";
}

function getBeneficiaryPhone(details: any): string | null {
  if (!details) return null;
  const item = Array.isArray(details) ? details[0] : details;
  return item?.details?.phoneNumber || null;
}

export default function StorefrontPaymentMonitor() {
  const { user } = useAuth();
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [selectedPayment, setSelectedPayment] = useState<StorefrontPayment | null>(null);
  const [checkingOrderId, setCheckingOrderId] = useState<string | null>(null);
  const [verificationResult, setVerificationResult] = useState<VerificationResult | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 400);
    return () => clearTimeout(timer);
  }, [search]);

  const { data: ordersData, isLoading: loadingOrders, refetch: refetchOrders } = useQuery({
    queryKey: ["my-storefront-orders", user?.id, statusFilter, debouncedSearch],
    queryFn: async () => {
      if (!user?.id) return [];
      let query = supabase.from("storefront_orders").select("*").eq("agent_id", user.id);
      if (statusFilter === "paid") query = query.in("payment_status", ["paid", "confirmed"]);
      else if (statusFilter === "pending") query = query.in("payment_status", ["pending", "expired"]);
      else if (statusFilter === "failed") query = query.in("payment_status", ["failed", "cancelled"]);
      if (debouncedSearch.trim()) {
        const s = debouncedSearch.trim();
        query = query.or(`customer_phone.ilike.%${s}%,customer_name.ilike.%${s}%,payment_reference.ilike.%${s}%`);
      }
      const { data, error } = await query.order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data || []).map(o => ({ ...o, source: "order" as const }));
    },
    enabled: !!user?.id,
    refetchInterval: useVisibilityPolling(120000),
  });

  const { data: intentsData, isLoading: loadingIntents, refetch: refetchIntents } = useQuery({
    queryKey: ["my-storefront-intents", user?.id, statusFilter, debouncedSearch],
    queryFn: async () => {
      if (!user?.id) return [];
      if (statusFilter === "paid") return [];
      let query = supabase.from("storefront_payment_intents").select("*").eq("agent_id", user.id);
      if (statusFilter === "pending") query = query.in("payment_status", ["pending", "expired"]);
      else if (statusFilter === "failed") query = query.in("payment_status", ["failed", "cancelled"]);
      if (debouncedSearch.trim()) {
        const s = debouncedSearch.trim();
        query = query.or(`customer_phone.ilike.%${s}%,customer_name.ilike.%${s}%,payment_reference.ilike.%${s}%`);
      }
      const { data, error } = await query.order("created_at", { ascending: false }).limit(200);
      if (error) throw error;
      return (data || []).map((i: any) => ({
        id: i.id, agent_id: i.agent_id, customer_phone: i.customer_phone,
        customer_name: i.customer_name, order_type: i.order_type, product_details: i.product_details,
        amount: i.amount, status: i.payment_status === "pending" ? "awaiting_payment" : i.payment_status,
        payment_reference: i.payment_reference, payment_status: i.payment_status,
        moolre_transaction_id: i.moolre_transaction_id, created_at: i.created_at,
        updated_at: i.updated_at, commission_credited: false, source: "intent" as const,
        payer_phone: i.payer_phone, expires_at: i.expires_at,
      }));
    },
    enabled: !!user?.id,
    refetchInterval: useVisibilityPolling(120000),
  });

  const isLoading = loadingOrders || loadingIntents;

  const payments: StorefrontPayment[] = (() => {
    const orders = ordersData || [];
    const intents = intentsData || [];
    const orderRefs = new Set(orders.map(o => o.payment_reference).filter(Boolean));
    const uniqueIntents = intents.filter(i => !orderRefs.has(i.payment_reference));
    return [...orders, ...uniqueIntents].sort(
      (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
  })();

  const counts = payments.reduce(
    (acc, p) => {
      acc.all++;
      const ps = p.payment_status || p.status;
      if (["pending", "awaiting_payment", "expired", "processing"].includes(ps)) acc.pending++;
      else if (["paid", "confirmed", "completed"].includes(ps)) acc.paid++;
      else if (["failed", "cancelled"].includes(ps)) acc.failed++;
      return acc;
    },
    { all: 0, pending: 0, paid: 0, failed: 0 }
  );

  const refetch = () => { refetchOrders(); refetchIntents(); };

  const checkSingleMutation = useMutation({
    mutationFn: async (payment: StorefrontPayment) => {
      const isIntent = payment.source === "intent";
      const body = isIntent ? { intentId: payment.id } : { orderId: payment.id };
      const { data, error } = await supabase.functions.invoke("verify-storefront-payments", { body });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      if (data?.confirmed > 0) {
        setVerificationResult({
          type: "success",
          message: "Payment has been confirmed! The order has been placed and your commission has been distributed.",
        });
      } else {
        setVerificationResult({
          type: "not_paid",
          message: "Your customer has not completed the payment yet. Please ask them to complete the mobile money prompt on their phone.",
        });
      }
      refetch();
      setCheckingOrderId(null);
    },
    onError: (error) => {
      setVerificationResult({
        type: "error",
        message: `Verification failed: ${error.message}. Please try again later.`,
      });
      setCheckingOrderId(null);
    },
  });

  const handleCheckPayment = (payment: StorefrontPayment) => {
    setCheckingOrderId(payment.id);
    checkSingleMutation.mutate(payment);
  };

  const canVerify = (ps: string) => ["pending", "awaiting_payment", "expired"].includes(ps);

  const filterButtons: { key: StatusFilter; label: string; count: number; color: string; activeColor: string }[] = [
    { key: "all", label: "All", count: counts.all, color: "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300", activeColor: "bg-slate-800 dark:bg-slate-200 text-white dark:text-slate-900 border-slate-800 dark:border-slate-200" },
    { key: "pending", label: "Pending", count: counts.pending, color: "border-amber-200 dark:border-amber-800 text-amber-700 dark:text-amber-400", activeColor: "bg-amber-500 text-white border-amber-500" },
    { key: "paid", label: "Paid", count: counts.paid, color: "border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400", activeColor: "bg-emerald-500 text-white border-emerald-500" },
    { key: "failed", label: "Failed", count: counts.failed, color: "border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400", activeColor: "bg-rose-500 text-white border-rose-500" },
  ];

  const getStatusStyle = (ps: string) => statusStyles[ps] || statusStyles["pending"];

  return (
    <div className="space-y-5 p-4 md:p-6 max-w-5xl mx-auto">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 shadow-lg shadow-indigo-500/20">
              <CreditCard className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-foreground">Payment Monitor</h1>
              <p className="text-xs text-muted-foreground">
                Track & verify your storefront customer payments
              </p>
            </div>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={refetch}
          disabled={isLoading}
          className="shrink-0 border-indigo-200 dark:border-indigo-800 text-indigo-600 dark:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-950"
        >
          <RefreshCw className={`h-4 w-4 mr-1.5 ${isLoading ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">Refresh</span>
        </Button>
      </div>

      {/* Search & Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by phone or name..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-10 bg-card"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          {filterButtons.map((f) => (
            <button
              key={f.key}
              onClick={() => setStatusFilter(f.key)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all duration-200 ${
                statusFilter === f.key ? f.activeColor : f.color + " bg-transparent hover:opacity-80"
              }`}
            >
              {f.label}
              <span className={`inline-flex items-center justify-center min-w-[18px] h-[18px] rounded-full text-[10px] px-1 ${
                statusFilter === f.key ? "bg-white/25" : "bg-black/5 dark:bg-white/10"
              }`}>
                {f.count}
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Payment List */}
      {isLoading ? (
        <div className="space-y-3">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-20 w-full rounded-xl" />
          ))}
        </div>
      ) : payments.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border/60 bg-card p-12 text-center">
          <div className="inline-flex items-center justify-center w-16 h-16 rounded-2xl bg-gradient-to-br from-indigo-100 to-purple-100 dark:from-indigo-950 dark:to-purple-950 mb-4">
            <ShoppingBag className="h-8 w-8 text-indigo-500" />
          </div>
          <p className="text-muted-foreground font-medium">No payment records found</p>
          <p className="text-xs text-muted-foreground/70 mt-1">Customer payments will appear here when they shop on your storefront.</p>
        </div>
      ) : (
        <div className="space-y-2">
          {payments.map((payment) => {
            const ps = payment.payment_status || payment.status;
            const style = getStatusStyle(ps);
            const product = getProductLabel(payment.product_details, payment.order_type);
            const isChecking = checkingOrderId === payment.id && checkSingleMutation.isPending;
            const network = getNetworkFromDetails(payment.product_details, payment.order_type);
            const networkIcon = networkIcons[network] || networkIcons.mtn;
            const beneficiary = getBeneficiaryPhone(payment.product_details);
            const payerPhone = payment.payer_phone || payment.customer_phone;

            return (
              <div
                key={`${payment.source}-${payment.id}`}
                className="group rounded-xl border border-border/50 bg-card hover:shadow-md hover:border-border transition-all duration-200 overflow-hidden"
              >
                <div className="p-3 sm:p-4">
                  <div className="flex items-center gap-2.5 sm:gap-3">
                    {/* Network Icon */}
                    <img
                      src={networkIcon}
                      alt={network}
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg object-contain bg-muted/30 p-1 shrink-0"
                    />

                    {/* Center info */}
                    <div className="flex-1 min-w-0 space-y-0.5 sm:space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-foreground text-sm truncate max-w-[120px] sm:max-w-none">
                          {payment.customer_name || "Customer"}
                        </span>
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${style.bg} ${style.text}`}>
                          {style.icon}
                          {style.label}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 sm:gap-3 text-xs text-muted-foreground flex-wrap">
                        <span className="flex items-center gap-1" title="Payment phone">
                          <Phone className="h-3 w-3 text-slate-400" />
                          {payerPhone}
                        </span>
                        {/* Hide beneficiary and product on mobile to save space */}
                        <span className="hidden sm:flex items-center gap-1">
                          <ShoppingBag className="h-3 w-3 text-slate-400" />
                          {product}
                        </span>
                        <span className="flex items-center gap-1">
                          <Clock className="h-3 w-3 text-slate-400" />
                          {formatDistanceToNow(new Date(payment.created_at), { addSuffix: true })}
                        </span>
                      </div>
                      {/* Show product on mobile below */}
                      <div className="sm:hidden text-xs text-muted-foreground flex items-center gap-1">
                        <ShoppingBag className="h-3 w-3 text-slate-400" />
                        {product} · GHS {payment.amount.toFixed(2)}
                      </div>
                    </div>

                    {/* Right section */}
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <span className="hidden sm:block text-base font-bold text-foreground">
                        GHS {payment.amount.toFixed(2)}
                      </span>
                      <div className="flex gap-1.5">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 dark:hover:bg-indigo-950"
                          onClick={() => setSelectedPayment(payment)}
                        >
                          <Eye className="h-4 w-4" />
                        </Button>
                        {canVerify(ps) && (
                          <Button
                            size="sm"
                            onClick={() => handleCheckPayment(payment)}
                            disabled={isChecking}
                            className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs shadow-sm shadow-emerald-500/20 border-0 px-2.5 sm:px-3"
                          >
                            {isChecking ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : (
                              <>
                                <SearchCheck className="h-3.5 w-3.5 sm:mr-1" />
                                <span className="hidden sm:inline">Verify</span>
                              </>
                            )}
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Detail Dialog */}
      <Dialog open={!!selectedPayment} onOpenChange={(open) => { if (!open) setSelectedPayment(null); }}>
        <DialogContent className="max-w-md rounded-2xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <div className="p-1.5 rounded-lg bg-gradient-to-br from-indigo-500 to-purple-600">
                <Zap className="h-4 w-4 text-white" />
              </div>
              Payment Details
            </DialogTitle>
            <DialogDescription>Review payment info and verify status.</DialogDescription>
          </DialogHeader>

          {selectedPayment && (() => {
            const ps = selectedPayment.payment_status || selectedPayment.status;
            const style = getStatusStyle(ps);
            const network = getNetworkFromDetails(selectedPayment.product_details, selectedPayment.order_type);
            const networkIcon = networkIcons[network] || networkIcons.mtn;
            const beneficiary = getBeneficiaryPhone(selectedPayment.product_details);
            const payerPhone = selectedPayment.payer_phone || selectedPayment.customer_phone;

            return (
              <div className="space-y-4">
                {/* Network icon centered */}
                <div className="flex justify-center">
                  <img src={networkIcon} alt={network} className="w-14 h-14 rounded-xl object-contain bg-muted/30 p-2" />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  {[
                    { label: "Customer", value: selectedPayment.customer_name || "N/A" },
                    { label: "Payment Phone", value: payerPhone },
                    { label: "Beneficiary", value: beneficiary || payerPhone },
                    { label: "Product", value: getProductLabel(selectedPayment.product_details, selectedPayment.order_type) },
                    { label: "Amount", value: `GHS ${selectedPayment.amount.toFixed(2)}`, bold: true },
                  ].map((item) => (
                    <div key={item.label} className="rounded-lg bg-muted/40 p-2.5">
                      <p className="text-muted-foreground text-[10px] uppercase tracking-wider font-medium">{item.label}</p>
                      <p className={`text-sm ${item.bold ? "font-bold" : "font-medium"} text-foreground mt-0.5`}>{item.value}</p>
                    </div>
                  ))}
                  <div className="rounded-lg bg-muted/40 p-2.5">
                    <p className="text-muted-foreground text-[10px] uppercase tracking-wider font-medium">Status</p>
                    <span className={`inline-flex items-center gap-1 mt-1 px-2 py-0.5 rounded-full text-[11px] font-semibold ${style.bg} ${style.text}`}>
                      {style.icon} {style.label}
                    </span>
                  </div>
                  <div className="col-span-2 rounded-lg bg-muted/40 p-2.5">
                    <p className="text-muted-foreground text-[10px] uppercase tracking-wider font-medium">Date</p>
                    <p className="text-xs font-medium text-foreground mt-0.5">
                      {format(new Date(selectedPayment.created_at), "MMM d, yyyy h:mm a")}
                    </p>
                  </div>
                </div>

                {canVerify(ps) && (
                  <Button
                    className="w-full bg-emerald-600 hover:bg-emerald-700 text-white shadow-lg shadow-emerald-500/20 border-0"
                    onClick={() => handleCheckPayment(selectedPayment)}
                    disabled={checkingOrderId === selectedPayment.id && checkSingleMutation.isPending}
                  >
                    {checkingOrderId === selectedPayment.id && checkSingleMutation.isPending ? (
                      <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : (
                      <SearchCheck className="h-4 w-4 mr-2" />
                    )}
                    Verify Payment & Process Order
                    <ArrowRight className="h-4 w-4 ml-2" />
                  </Button>
                )}
              </div>
            );
          })()}
        </DialogContent>
      </Dialog>

      {/* Verification Result Modal - Success */}
      <Dialog
        open={verificationResult?.type === "success"}
        onOpenChange={(open) => { if (!open) setVerificationResult(null); }}
      >
        <DialogContent className="max-w-sm rounded-2xl text-center">
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="w-28 h-28">
              <Lottie
                animationData={successAnimation}
                loop={false}
                autoplay={true}
              />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-emerald-600">
                Payment Confirmed!
              </h2>
              <p className="text-sm text-muted-foreground px-2">
                {verificationResult?.message}
              </p>
            </div>
            <Button
              onClick={() => setVerificationResult(null)}
              className="mt-3 w-full max-w-[200px] bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              <CheckCircle2 className="h-4 w-4 mr-2" />
              Done
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Verification Result Modal - Not Paid */}
      <Dialog
        open={verificationResult?.type === "not_paid"}
        onOpenChange={(open) => { if (!open) setVerificationResult(null); }}
      >
        <DialogContent className="max-w-sm rounded-2xl text-center">
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="w-16 h-16 rounded-full bg-amber-50 dark:bg-amber-950/40 flex items-center justify-center">
              <AlertTriangle className="h-8 w-8 text-amber-500" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-amber-600 dark:text-amber-400">
                Payment Not Completed
              </h2>
              <p className="text-sm text-muted-foreground px-2">
                {verificationResult?.message}
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => setVerificationResult(null)}
              className="mt-3 w-full max-w-[200px]"
            >
              Okay, Got It
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Verification Result Modal - Error */}
      <Dialog
        open={verificationResult?.type === "error"}
        onOpenChange={(open) => { if (!open) setVerificationResult(null); }}
      >
        <DialogContent className="max-w-sm rounded-2xl text-center">
          <div className="flex flex-col items-center gap-3 py-4">
            <div className="w-16 h-16 rounded-full bg-rose-50 dark:bg-rose-950/40 flex items-center justify-center">
              <XCircle className="h-8 w-8 text-rose-500" />
            </div>
            <div className="space-y-2">
              <h2 className="text-xl font-bold text-rose-600 dark:text-rose-400">
                Verification Failed
              </h2>
              <p className="text-sm text-muted-foreground px-2">
                {verificationResult?.message}
              </p>
            </div>
            <Button
              variant="outline"
              onClick={() => setVerificationResult(null)}
              className="mt-3 w-full max-w-[200px]"
            >
              Close
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
