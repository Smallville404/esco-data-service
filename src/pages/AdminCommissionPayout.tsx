import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { STOREFRONT_COMMISSION_FILTER } from "@/lib/commissionFilters";
import {
  TrendingUp,
  Wallet,
  ArrowUpRight,
  Loader2,
  Phone,
  Store,
  Package,
  CheckCircle2,
  Clock,
  XCircle,
  ShoppingBag,
  Calendar,
  Percent,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format, formatDistanceToNow } from "date-fns";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";

const WALLET_FEE_PERCENTAGE = 0.04;

interface AgentCommissionRecord {
  id: string;
  amount: number;
  commission_earned_by_parent: number;
  created_at: string;
  phone_number: string | null;
  status: string;
  agent: {
    full_name: string | null;
    email: string;
    avatar_url: string | null;
  } | null;
  plan: {
    size_gb: number;
    network: {
      name: string;
      logo_url: string | null;
    } | null;
  } | null;
}

interface MergedRow {
  id: string;
  source: "agent" | "storefront";
  title: string;
  subtitle: string;
  networkName: string | null;
  logoUrl: string | null;
  amount: number;
  date: string;
}

const emptyCommissionTotals = {
  agentTotal: 0,
  agentCount: 0,
  sfTotal: 0,
  sfCount: 0,
  grandTotal: 0,
};

function formatGhs(amount: number, decimals = 2) {
  return Number(amount || 0).toLocaleString("en-GH", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function extractOrderIdFromCommissionRef(reference: string | null | undefined): string {
  if (!reference) return "";
  return reference
    .replace(/^SF_ADMIN_COMM_/, "")
    .replace(/^SF_GP_COMM_/, "")
    .replace(/^SF_COMM_AFA_/, "")
    .replace(/^SF_COMM_CHECKER_/, "")
    .replace(/^SF_COMM_/, "")
    .trim();
}

function parseStorefrontOrderProduct(order: {
  order_type: string;
  product_details: unknown;
}): { label: string; network: string | null } {
  const raw = order.product_details as Record<string, unknown> | Record<string, unknown>[] | null;
  const item = Array.isArray(raw) && raw.length > 0 ? raw[0] : raw;
  const details = ((item as Record<string, unknown>)?.details || item || {}) as Record<string, unknown>;

  const displayName = (item as Record<string, unknown>)?.name || details.name || details.plan_name;
  if (typeof displayName === "string" && displayName.trim()) {
    const network =
      (details.networkName || details.network_name || details.network) as string | undefined;
    return { label: displayName.trim(), network: network?.trim() || null };
  }

  const orderType = order.order_type;
  if (orderType === "data_bundle") {
    const sizeGb = details.sizeGb ?? details.size_gb ?? details.bundle_value;
    const network = (details.networkName || details.network_name || details.network) as
      | string
      | undefined;
    const parts: string[] = [];
    if (sizeGb != null && Number(sizeGb) > 0) parts.push(`${sizeGb}GB`);
    if (network) parts.push(String(network).trim());
    return {
      label: parts.length ? parts.join(" ") : "Data bundle",
      network: network?.trim() || null,
    };
  }

  if (orderType === "afa_registration" || orderType === "afa") {
    const cardType = (details.cardType || details.card_type) as string | undefined;
    return {
      label: cardType ? `AFA · ${cardType}` : "AFA registration",
      network: null,
    };
  }

  if (orderType === "result_checker") {
    const examType = (details.examType || details.exam_type || "WASSCE") as string;
    return { label: `${examType} result checker`, network: null };
  }

  return { label: "Storefront sale", network: null };
}

function formatProductLabelForCommission(label: string, orderType?: string): string {
  const trimmed = label.trim();
  if (!trimmed) return "storefront product";
  if (orderType === "data_bundle" && !/\bdata\b/i.test(trimmed)) {
    return `${trimmed} data`;
  }
  return trimmed;
}

function formatCommissionEarningSubtitle(
  productLabel: string,
  date: string,
  options?: { orderType?: string; agentName?: string },
): string {
  const product = formatProductLabelForCommission(productLabel, options?.orderType).toLowerCase();
  const when = formatDistanceToNow(new Date(date), { addSuffix: true });
  if (options?.agentName) {
    return `Profit from ${options.agentName}'s sale of ${product} · ${when}`;
  }
  return `Profit from sale of ${product} · ${when}`;
}

const AdminCommissionPayout = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isPayoutDialogOpen, setIsPayoutDialogOpen] = useState(false);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutNumber, setPayoutNumber] = useState("");
  const [payoutName, setPayoutName] = useState("");
  const [payoutStep, setPayoutStep] = useState<"form" | "confirm" | "processing">("form");
  const [isValidatingPayout, setIsValidatingPayout] = useState(false);
  const [historyView, setHistoryView] = useState<"earnings" | "payouts">("earnings");
  const { minimumCommissionPayout } = usePlatformDefaults();
  const minPayout = minimumCommissionPayout > 0 ? minimumCommissionPayout : 20;

  // Fetch wallet
  const { data: wallet } = useQuery({
    queryKey: ["admin-wallet-balance", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wallets")
        .select("balance, commission_balance")
        .eq("user_id", user?.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  // Fetch agents
  const { data: agents } = useQuery({
    queryKey: ["my-agents", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, avatar_url")
        .eq("parent_id", user?.id)
        .eq("role", "agent");
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const agentIds = useMemo(() => agents?.map((agent) => agent.id) ?? [], [agents]);

  // Agent commissions history
  const { data: agentCommissions, isLoading: agentCommissionsLoading } = useQuery({
    queryKey: ["admin-agent-commissions", user?.id, agentIds],
    queryFn: async () => {
      if (!agentIds.length) return [];
      const { data, error } = await supabase
        .from("transactions")
        .select(`
          id, amount, commission_earned_by_parent, created_at, plan_id, phone_number, status, user_id,
          data_plans!transactions_plan_id_fkey (
            size_gb,
            networks!data_plans_network_id_fkey ( name, logo_url )
          )
        `)
        .in("user_id", agentIds)
        .eq("type", "purchase")
        .gt("commission_earned_by_parent", 0)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data.map((tx) => {
        const agent = agents.find((a) => a.id === tx.user_id);
        return {
          id: tx.id, amount: tx.amount, commission_earned_by_parent: tx.commission_earned_by_parent,
          created_at: tx.created_at, phone_number: tx.phone_number, status: tx.status,
          agent: agent ? { full_name: agent.full_name, email: agent.email, avatar_url: agent.avatar_url } : null,
          plan: tx.data_plans ? { size_gb: tx.data_plans.size_gb, network: tx.data_plans.networks } : null,
        } as AgentCommissionRecord;
      });
    },
    enabled: agentIds.length > 0,
  });

  // Storefront commission credits enriched with linked order product details
  const { data: storefrontCommissionCredits, isLoading: storefrontCreditsLoading } = useQuery({
    queryKey: ["admin-storefront-commission-credits", user?.id],
    queryFn: async () => {
      const { data: credits, error } = await supabase
        .from("transactions")
        .select("id, reference, amount, created_at")
        .eq("user_id", user?.id)
        .or(STOREFRONT_COMMISSION_FILTER)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;

      const orderIds = [
        ...new Set(
          (credits || [])
            .map((c) => extractOrderIdFromCommissionRef(c.reference))
            .filter(Boolean),
        ),
      ];

      const ordersById = new Map<string, Record<string, unknown>>();
      if (orderIds.length) {
        const { data: orders } = await supabase
          .from("storefront_orders")
          .select("id, order_type, product_details, customer_phone, amount")
          .in("id", orderIds);
        (orders || []).forEach((order) => ordersById.set(order.id, order));
      }

      return (credits || []).map((comm) => {
        const orderId = extractOrderIdFromCommissionRef(comm.reference);
        const order = orderId ? ordersById.get(orderId) : undefined;
        const { label, network } = order
          ? parseStorefrontOrderProduct({
              order_type: String(order.order_type || ""),
              product_details: order.product_details,
            })
          : { label: "storefront product", network: null };

        return {
          ...comm,
          productLabel: label,
          orderType: order ? String(order.order_type || "") : undefined,
          network,
        };
      });
    },
    enabled: !!user?.id,
  });

  // All-time totals
  const { data: commissionTotals } = useQuery({
    queryKey: ["admin-commission-totals-accurate", user?.id, agentIds],
    queryFn: async () => {
      if (!user?.id) return emptyCommissionTotals;

      const batchSize = 1000;

      const [agentTotals, storefrontTotals] = await Promise.all([
        (async () => {
          if (!agentIds.length) {
            return { agentTotal: 0, agentCount: 0 };
          }

          const agentRows: { commission_earned_by_parent: number | null }[] = [];
          let from = 0;

          while (true) {
            const { data, error } = await supabase
              .from("transactions")
              .select("commission_earned_by_parent")
              .in("user_id", agentIds)
              .eq("type", "purchase")
              .gt("commission_earned_by_parent", 0)
              .order("created_at", { ascending: false })
              .range(from, from + batchSize - 1);

            if (error) throw error;
            if (!data?.length) break;

            agentRows.push(...data);

            if (data.length < batchSize) break;
            from += batchSize;
          }

          return {
            agentTotal: agentRows.reduce(
              (sum, row) => sum + Number(row.commission_earned_by_parent || 0),
              0,
            ),
            agentCount: agentRows.length,
          };
        })(),
        (async () => {
          const storefrontRows: { amount: number | null }[] = [];
          let from = 0;

          while (true) {
            const { data, error } = await supabase
              .from("transactions")
              .select("amount")
              .eq("user_id", user.id)
              .or(STOREFRONT_COMMISSION_FILTER)
              .order("created_at", { ascending: false })
              .range(from, from + batchSize - 1);

            if (error) throw error;
            if (!data?.length) break;

            storefrontRows.push(...data);

            if (data.length < batchSize) break;
            from += batchSize;
          }

          return {
            sfTotal: storefrontRows.reduce((sum, row) => sum + Number(row.amount || 0), 0),
            sfCount: storefrontRows.length,
          };
        })(),
      ]);

      return {
        ...agentTotals,
        ...storefrontTotals,
        grandTotal: agentTotals.agentTotal + storefrontTotals.sfTotal,
      };
    },
    enabled: !!user?.id,
  });

  // Payout requests
  const { data: payoutRequests, isLoading: payoutsLoading } = useQuery({
    queryKey: ["admin-commission-payouts", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("withdrawal_escrow")
        .select("*")
        .eq("user_id", user?.id)
        .ilike("external_ref", "COMM_PAYOUT_%")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  // === DERIVED VALUES ===
  const commissionBalance = wallet?.commission_balance || 0;

  const completedPayouts = useMemo(
    () => (payoutRequests || []).filter((p) => p.status === "completed").reduce((acc, p) => acc + Number(p.amount), 0),
    [payoutRequests]
  );

  // All-time totals
  const allTimeTotal = commissionTotals?.grandTotal ?? 0;

  // This-month figures (from loaded history rows)
  const now = new Date();
  const inThisMonth = (d: string) => {
    const dt = new Date(d);
    return dt.getMonth() === now.getMonth() && dt.getFullYear() === now.getFullYear();
  };
  const thisMonthAgent = (agentCommissions || [])
    .filter((t) => inThisMonth(t.created_at))
    .reduce((s, t) => s + Number(t.commission_earned_by_parent || 0), 0);
  const thisMonthSfCredits = (storefrontCommissionCredits || [])
    .filter((t) => inThisMonth(t.created_at))
    .reduce((s, t) => s + Number(t.amount || 0), 0);
  const thisMonthSf = thisMonthSfCredits;
  const thisMonthTotal = thisMonthAgent + thisMonthSf;
  const thisMonthCount =
    (agentCommissions || []).filter((t) => inThisMonth(t.created_at)).length +
    (storefrontCommissionCredits || []).filter((t) => inThisMonth(t.created_at)).length;

  const payoutProgress = Math.min(100, (commissionBalance / minPayout) * 100);
  const payoutRemaining = Math.max(0, minPayout - commissionBalance);
  const isPayoutReady = payoutRemaining <= 0;

  const payoutFee = useMemo(() => {
    const amount = parseFloat(payoutAmount);
    return isNaN(amount) || amount <= 0 ? 0 : amount * WALLET_FEE_PERCENTAGE;
  }, [payoutAmount]);

  const payoutTotal = useMemo(() => {
    const amount = parseFloat(payoutAmount);
    return isNaN(amount) || amount <= 0 ? 0 : amount + payoutFee;
  }, [payoutAmount, payoutFee]);

  // Merged earnings history (agent + storefront), most recent first
  const mergedHistory = useMemo<MergedRow[]>(() => {
    const rows: MergedRow[] = [];
    (agentCommissions || []).forEach((tx) => {
      const planLabel = tx.plan
        ? `${tx.plan.size_gb}GB ${tx.plan.network?.name ?? ""}`.trim()
        : "data bundle";
      const agentName = tx.agent?.full_name || tx.agent?.email || "agent";
      rows.push({
        id: `agent-${tx.id}`,
        source: "agent",
        title: "Commission Earned",
        subtitle: formatCommissionEarningSubtitle(planLabel, tx.created_at, {
          orderType: "data_bundle",
          agentName,
        }),
        networkName: tx.plan?.network?.name ?? null,
        logoUrl: tx.plan?.network?.logo_url ?? null,
        amount: Number(tx.commission_earned_by_parent || 0),
        date: tx.created_at,
      });
    });

    (storefrontCommissionCredits || []).forEach((tx) => {
      rows.push({
        id: `sf-credit-${tx.id}`,
        source: "storefront",
        title: "Commission Earned",
        subtitle: formatCommissionEarningSubtitle(tx.productLabel, tx.created_at, {
          orderType: tx.orderType,
        }),
        networkName: tx.network,
        logoUrl: null,
        amount: Number(tx.amount || 0),
        date: tx.created_at,
      });
    });

    return rows.sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  }, [agentCommissions, storefrontCommissionCredits]);

  const detectNetworkLabel = (phone: string) => {
    const cleaned = phone.replace(/\D/g, "");
    const local = cleaned.startsWith("233") ? `0${cleaned.slice(3)}` : cleaned;
    const prefix = local.slice(0, 3);
    const map: Record<string, string> = {
      "024": "MTN", "054": "MTN", "055": "MTN", "053": "MTN", "025": "MTN", "059": "MTN",
      "020": "Telecel", "050": "Telecel",
      "027": "AirtelTigo", "026": "AirtelTigo", "056": "AirtelTigo", "057": "AirtelTigo",
    };
    return map[prefix] ?? "Auto-detect";
  };

  // Payout mutation (unchanged logic)
  const payoutMutation = useMutation({
    mutationFn: async () => {
      const amount = parseFloat(payoutAmount);
      if (isNaN(amount) || amount < minPayout) throw new Error(`Minimum payout is GHS ${minPayout.toFixed(2)}`);
      if (!payoutNumber || payoutNumber.length < 10) throw new Error("Enter a valid 10-digit mobile number");
      if (payoutTotal > commissionBalance) throw new Error("Insufficient commission balance for payout and fee");
      const reference = `COMM_PAYOUT_${user?.id}_${Date.now()}`;
      const { data, error } = await supabase.functions.invoke("moolre-payment", {
        body: { action: "transfer", phone: payoutNumber, amount, fee: payoutFee, userId: user?.id, externalRef: reference },
      });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.message || "Withdrawal failed");
      return data;
    },
    onSuccess: () => {
      toast({ title: "Withdrawal initiated", description: "Your payout has been sent to MoMo." });
      queryClient.invalidateQueries({ queryKey: ["admin-wallet-balance", user?.id] });
      queryClient.invalidateQueries({ queryKey: ["admin-commission-payouts", user?.id] });
      closePayoutDialog();
    },
    onError: (error) => {
      toast({ title: "Withdrawal failed", description: error.message.includes("Failed to fetch") ? "Service unreachable." : error.message, variant: "destructive" });
      setPayoutStep("form");
    },
  });

  const handleStartPayout = async () => {
    const amount = parseFloat(payoutAmount);
    if (isNaN(amount) || amount < minPayout) { toast({ title: "Error", description: `Minimum payout is GHS ${minPayout.toFixed(2)}`, variant: "destructive" }); return; }
    if (!payoutNumber || payoutNumber.length < 10) { toast({ title: "Error", description: "Enter a valid 10-digit number", variant: "destructive" }); return; }
    if (payoutTotal > commissionBalance) { toast({ title: "Error", description: "Insufficient commission balance", variant: "destructive" }); return; }
    setIsValidatingPayout(true);
    try {
      const { data, error } = await supabase.functions.invoke("moolre-payment", { body: { action: "validate", phone: payoutNumber } });
      if (error) throw error;
      if (!data?.success) throw new Error(data?.message || "Validation failed");
      setPayoutName(data?.name || "");
      setPayoutStep("confirm");
    } catch (error) {
      toast({ title: "Validation failed", description: error instanceof Error ? error.message : "Could not validate number.", variant: "destructive" });
    } finally { setIsValidatingPayout(false); }
  };

  const closePayoutDialog = () => { setIsPayoutDialogOpen(false); setPayoutAmount(""); setPayoutNumber(""); setPayoutName(""); setPayoutStep("form"); };

  const isHistoryLoading = agentCommissionsLoading || storefrontCreditsLoading;

  return (
    <div className="commission-sneat-page w-full min-w-0 space-y-5 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col gap-1">
        <h1 className="text-xl font-extrabold tracking-tight text-[#233446] sm:text-2xl">
          Commissions &amp; Earnings
        </h1>
        <p className="text-sm text-slate-500">
          Track your earnings from sales and withdraw available commissions
        </p>
      </div>

      {/* Overview: earnings + withdraw */}
      <div className="grid gap-4 lg:grid-cols-[1.45fr_0.85fr]">
        {/* Earnings panel */}
        <div className="relative overflow-hidden rounded-xl p-5 text-white shadow-[0_8px_30px_rgba(67,89,113,0.15)] bg-[linear-gradient(135deg,#f97316_0%,#4f8cff_52%,#20c997_100%)]">
          <div
            className="pointer-events-none absolute inset-0 opacity-40 bg-[length:32px_32px] bg-[linear-gradient(rgba(255,255,255,0.14)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.14)_1px,transparent_1px)]"
            aria-hidden
          />
          <div className="relative z-10 flex h-full flex-col justify-between gap-5">
            <div className="flex items-start justify-between gap-4">
              <div>
                <span className="block text-sm font-semibold text-white/80">Available to withdraw</span>
                <h2 className="mt-1.5 text-3xl font-extrabold leading-none sm:text-4xl">
                  GHS {formatGhs(commissionBalance)}
                </h2>
              </div>
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg bg-white/20 text-2xl">
                <TrendingUp className="h-6 w-6" />
              </div>
            </div>
            <div className="flex items-end justify-between gap-4 border-t border-white/20 pt-4">
              <div>
                <small className="block text-sm font-semibold text-white/80">This month</small>
                <strong className="block text-base">GHS {formatGhs(thisMonthTotal)}</strong>
              </div>
              <div className="text-right">
                <small className="block text-sm font-semibold text-white/80">Status</small>
                <span className="mt-1 inline-flex rounded-md bg-white/90 px-2 py-0.5 text-xs font-bold text-[#f97316]">
                  {isPayoutReady ? "Ready" : "Building"}
                </span>
              </div>
            </div>
          </div>
        </div>

        {/* Withdraw panel */}
        <div className="flex flex-col rounded-xl border border-[#edf0f5] bg-white p-4 shadow-[0_8px_30px_rgba(67,89,113,0.09)]">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <h6 className="m-0 font-extrabold text-[#233446]">Withdraw earnings</h6>
            <span className="inline-flex rounded-md bg-[#f97316]/10 px-2 py-0.5 text-xs font-bold text-[#f97316]">
              Commissions
            </span>
          </div>
          <p className="mb-3 text-sm text-slate-500">
            Your available commission balance is ready for payout.
          </p>

          <div className="mb-3 grid gap-2 rounded-lg border border-[#edf0f5] bg-[#fbfcff] p-2.5">
            <div className="flex items-center justify-between gap-4">
              <span className="text-[0.82rem] font-bold text-[#697a8d]">Payout readiness</span>
              <strong className={cn("font-extrabold", isPayoutReady ? "text-[#20c997]" : "text-[#697a8d]")}>
                {Math.round(payoutProgress)}%
              </strong>
            </div>
            <div className="relative h-2.5 overflow-hidden rounded-full bg-[#eef1f5]">
              <span
                className="absolute inset-y-0 left-0 rounded-full bg-[linear-gradient(90deg,#20c997,#03a9f4,#f97316)] transition-all duration-700"
                style={{ width: `${payoutProgress}%` }}
              />
            </div>
          </div>

          <Button
            className="h-10 w-full bg-[#f97316] font-bold text-white hover:bg-[#5b5df0]"
            onClick={() => setIsPayoutDialogOpen(true)}
            disabled={commissionBalance < minPayout}
          >
            <ArrowUpRight className="mr-1 h-4 w-4" />
            Withdraw Commission
          </Button>

          <div className="mt-auto grid gap-1.5 pt-3">
            <div className="flex justify-between gap-4 border-t border-[#edf0f5] pt-2">
              <span className="text-sm font-semibold text-[#697a8d]">Minimum payout</span>
              <strong className="text-[#233446]">GHS {minPayout}</strong>
            </div>
            <div className="flex justify-between gap-4 border-t border-[#edf0f5] pt-2">
              <span className="text-sm font-semibold text-[#697a8d]">Processing</span>
              <strong className="text-[#233446]">24 hours</strong>
            </div>
          </div>
        </div>
      </div>

      {/* KPI cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            label: "This Month",
            value: `GHS ${formatGhs(thisMonthTotal)}`,
            sub: format(now, "MMMM yyyy"),
            icon: Calendar,
            accent: "#f97316",
            badgeBg: "bg-[#20c997]/10 text-[#20c997]",
          },
          {
            label: "Sales Count",
            value: `${thisMonthCount}`,
            sub: "This month",
            icon: ShoppingBag,
            accent: "#20c997",
            badgeBg: "bg-[#03a9f4]/10 text-[#03a9f4]",
          },
          {
            label: "All-Time Earnings",
            value: `GHS ${formatGhs(allTimeTotal)}`,
            sub: "All sources combined",
            icon: Percent,
            accent: "#f5a400",
            badgeBg: "bg-[#f5a400]/10 text-[#f5a400]",
          },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="relative overflow-hidden rounded-lg border border-[#edf0f5] bg-white p-4 shadow-[0_0.25rem_0.9rem_rgba(67,89,113,0.08)]"
          >
            <span className="absolute inset-x-0 top-0 h-1" style={{ backgroundColor: kpi.accent }} />
            <div className="flex items-start justify-between">
              <div>
                <small className="mb-1 block text-xs text-[#697a8d]">{kpi.label}</small>
                <h3 className="m-0 text-xl font-extrabold text-[#233446]">{kpi.value}</h3>
              </div>
              <span className={cn("inline-flex h-9 w-9 items-center justify-center rounded-lg", kpi.badgeBg)}>
                <kpi.icon className="h-4 w-4" />
              </span>
            </div>
            <small className="mt-2 block text-xs text-[#697a8d]">{kpi.sub}</small>
          </div>
        ))}
      </div>

      {/* Transaction history */}
      <div className="overflow-hidden rounded-lg border border-[#edf0f5] bg-white shadow-[0_0.5rem_1.5rem_rgba(67,89,113,0.09)]">
        <div className="flex flex-col gap-3 border-b border-[#edf0f5] p-4 sm:flex-row sm:items-center sm:justify-between sm:px-5">
          <div className="inline-flex items-center gap-2.5">
            <Wallet className="h-5 w-5 text-[#233446]" />
            <h5 className="m-0 font-extrabold text-[#233446]">Transaction History</h5>
          </div>
          <div className="inline-flex rounded-lg border border-[#e6e9ef] bg-[#f8f9fb] p-1">
            <button
              type="button"
              onClick={() => setHistoryView("earnings")}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                historyView === "earnings" ? "bg-white text-[#f97316] shadow-sm" : "text-slate-500",
              )}
            >
              Earnings
            </button>
            <button
              type="button"
              onClick={() => setHistoryView("payouts")}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-semibold transition-colors",
                historyView === "payouts" ? "bg-white text-[#f97316] shadow-sm" : "text-slate-500",
              )}
            >
              Payouts
            </button>
          </div>
        </div>

        {historyView === "earnings" ? (
          <div>
            {isHistoryLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
              </div>
            ) : !mergedHistory.length ? (
              <p className="py-12 text-center text-sm text-slate-500">No commission earnings yet.</p>
            ) : (
              <ul className="divide-y divide-[#edf0f5]">
                {mergedHistory.map((row) => (
                  <li key={row.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-[#eef8f1]">
                        {row.logoUrl ? (
                          <img src={row.logoUrl} alt={row.networkName ?? ""} className="max-h-6 max-w-6 object-contain" />
                        ) : row.source === "storefront" ? (
                          <Store className="h-5 w-5 text-[#20c997]" />
                        ) : (
                          <Package className="h-5 w-5 text-[#f97316]" />
                        )}
                      </span>
                      <div className="min-w-0">
                        <strong className="block text-sm font-bold text-[#0f1f33]">{row.title}</strong>
                        <small className="block truncate text-xs text-[#566a7f]">{row.subtitle}</small>
                      </div>
                    </div>
                    <div className="shrink-0 text-right">
                      <span className="block text-sm font-extrabold text-[#00a854]">+ GHS {formatGhs(row.amount)}</span>
                      <span className="block text-[11px] text-slate-400">{format(new Date(row.date), "hh:mm a")}</span>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <div>
            {payoutsLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-6 w-6 animate-spin text-slate-400" />
              </div>
            ) : !payoutRequests?.length ? (
              <p className="py-12 text-center text-sm text-slate-500">
                No payouts yet. Withdraw your earnings to see history here.
              </p>
            ) : (
              <ul className="divide-y divide-[#edf0f5]">
                {payoutRequests.map((p) => {
                  const fee = Number(p.total_debit || p.amount) - Number(p.amount);
                  const s = p.status;
                  return (
                    <li key={p.id} className="flex items-center justify-between gap-3 px-4 py-3 sm:px-5">
                      <div className="flex min-w-0 items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#f97316]/10">
                          <ArrowUpRight className="h-5 w-5 text-[#f97316]" />
                        </span>
                        <div className="min-w-0">
                          <strong className="block text-sm font-bold text-[#0f1f33]">Withdrawal · MoMo</strong>
                          <small className="block text-xs text-[#566a7f]">
                            Fee: GHS {formatGhs(fee)} · {format(new Date(p.created_at), "MMM dd, yyyy")}
                          </small>
                        </div>
                      </div>
                      <div className="shrink-0 text-right">
                        <span className="block text-sm font-extrabold text-[#233446]">GHS {formatGhs(Number(p.amount))}</span>
                        <span
                          className={cn(
                            "mt-0.5 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize",
                            s === "completed" ? "bg-[#20c997]/10 text-[#20c997]"
                              : s === "failed" ? "bg-rose-500/10 text-rose-500"
                              : "bg-[#f5a400]/10 text-[#f5a400]",
                          )}
                        >
                          {s === "completed" ? <CheckCircle2 className="h-3 w-3" /> : s === "failed" ? <XCircle className="h-3 w-3" /> : <Clock className="h-3 w-3" />}
                          {s}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}
      </div>

      {/* Payout Dialog */}
      <Dialog open={isPayoutDialogOpen} onOpenChange={(open) => !open && closePayoutDialog()}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Withdraw Commission</DialogTitle>
            <DialogDescription>Enter amount and MoMo number. Minimum: GHS {minPayout.toFixed(2)}.</DialogDescription>
          </DialogHeader>
          {payoutStep === "form" && (
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="payout-amount">Amount (GHS)</Label>
                <Input id="payout-amount" type="number" placeholder="0.00" value={payoutAmount} onChange={(e) => setPayoutAmount(e.target.value)} className="text-lg h-12" />
                <p className="text-xs text-muted-foreground">Available balance: GHS {formatGhs(commissionBalance)} · {Math.round(WALLET_FEE_PERCENTAGE * 100)}% service fee applies.</p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="payout-momo">Mobile Money Number</Label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input id="payout-momo" type="tel" placeholder="024XXXXXXXX" value={payoutNumber}
                    onChange={(e) => { setPayoutNumber(e.target.value.replace(/\D/g, "").slice(0, 10)); setPayoutName(""); }} className="pl-10 h-12" />
                </div>
              </div>
              <div className="rounded-xl border border-border bg-muted/40 p-3 text-sm">
                <div className="flex items-center justify-between"><span className="text-muted-foreground">Network</span><span className="font-medium">{detectNetworkLabel(payoutNumber)}</span></div>
                <div className="flex items-center justify-between"><span className="text-muted-foreground">Total Deduction</span><span className="font-semibold">GHS {payoutTotal.toFixed(2)}</span></div>
              </div>
              <Button className="w-full h-12" onClick={handleStartPayout} disabled={!payoutAmount || !payoutNumber || isValidatingPayout}>
                {isValidatingPayout ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Validating...</> : "Continue"}
              </Button>
            </div>
          )}
          {payoutStep === "confirm" && (
            <div className="space-y-4">
              <div className="bg-muted/50 rounded-xl p-4 space-y-3">
                <div className="flex justify-between"><span className="text-muted-foreground">Amount</span><span className="font-semibold">GHS {Number(payoutAmount).toFixed(2)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Fee</span><span className="font-semibold text-destructive">GHS {payoutFee.toFixed(2)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Total Deduction</span><span className="font-semibold">GHS {payoutTotal.toFixed(2)}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Mobile Number</span><span className="font-mono">{payoutNumber}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Account Name</span><span className="font-medium">{payoutName || "-"}</span></div>
                <div className="flex justify-between"><span className="text-muted-foreground">Network</span><span className="font-medium">{detectNetworkLabel(payoutNumber)}</span></div>
              </div>
              <p className="text-sm text-muted-foreground text-center">You will receive a MoMo payout on <strong>{payoutNumber}</strong>.</p>
              <div className="flex gap-3">
                <Button variant="outline" className="flex-1 h-12" onClick={() => setPayoutStep("form")}>Back</Button>
                <Button className="flex-1 h-12" onClick={() => { setPayoutStep("processing"); payoutMutation.mutate(); }} disabled={payoutMutation.isPending}>
                  {payoutMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" />Sending...</> : "Confirm & Withdraw"}
                </Button>
              </div>
            </div>
          )}
          {payoutStep === "processing" && (
            <div className="space-y-4 text-center">
              <div className="h-16 w-16 rounded-full bg-primary/10 flex items-center justify-center mx-auto"><Loader2 className="h-8 w-8 text-primary animate-spin" /></div>
              <div><h3 className="font-semibold text-lg">Processing Withdrawal</h3><p className="text-sm text-muted-foreground mt-1">Please wait...</p></div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AdminCommissionPayout;
