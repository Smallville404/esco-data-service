import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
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
} from "@/components/ui/dialog";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

import { toast } from "@/hooks/use-toast";
import { 
  Wallet, 
  ArrowDownLeft, 
  Phone,
  Loader2,
  CheckCircle2,
  XCircle,
  Clock,
  ArrowUpRight,
  Copy,
  RefreshCw,
  AlertTriangle,
  Hash,
  HelpCircle,
  Receipt,
  CalendarCheck,
  ListFilter,
} from "lucide-react";
import { format, startOfDay } from "date-fns";
import { cn } from "@/lib/utils";
import mtnLogo from "@/assets/networks/mtn.svg";
import telecelLogo from "@/assets/networks/telecel.svg";
import atLogo from "@/assets/networks/at.svg";
import { TopupSuccessDialog } from "@/components/wallet/TopupSuccessDialog";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { isMainWalletLedgerTransaction } from "@/lib/walletTransactionFilters";

interface Transaction {
  id: string;
  amount: number;
  type: string;
  status: string;
  reference: string | null;
  phone_number: string | null;
  created_at: string;
  source?: string | null;
  description?: string | null;
}

interface PendingTopup {
  id: string;
  reference_code: string;
  amount: number;
  status: string;
  created_at: string;
  expires_at: string;
}

type NetworkType = "mtn" | "telecel" | "airteltigo";
type TopupMethod = "auto" | "manual";

// Channel IDs for PAYMENT endpoint (collect): MTN=13, Telecel=6, AirtelTigo=7
const NETWORKS: { value: NetworkType; label: string; channel: number; logo: string }[] = [
  { value: "mtn", label: "MTN", channel: 13, logo: mtnLogo },
  { value: "telecel", label: "Telecel", channel: 6, logo: telecelLogo },
  { value: "airteltigo", label: "AirtelTigo", channel: 7, logo: atLogo },
];

const AUTO_TOPUP_PRESETS = [10, 20, 50, 100];
const MIN_AUTO_TOPUP = 10;

// MTN MoMo account fetched from platform settings
interface MomoAccount {
  number: string;
  name: string;
}

const ITEMS_PER_PAGE = 10;

type WalletHistoryTab = "all" | "purchases" | "topups";

function formatGhs(amount: number, decimals = 2) {
  return `GHS ${amount.toLocaleString(undefined, {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;
}

function WalletFundIcon() {
  return (
    <span className="wallet-topup-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" focusable="false">
        <path d="M12 16V7" />
        <path d="m8.5 10.5 3.5-3.5 3.5 3.5" />
        <path d="M5 17.5c0 1.38 1.12 2.5 2.5 2.5h9c1.38 0 2.5-1.12 2.5-2.5v-7c0-1.38-1.12-2.5-2.5-2.5h-1" />
      </svg>
    </span>
  );
}

function getTxDescription(tx: Transaction) {
  const ref = tx.reference?.trim();
  const desc = (tx as { description?: string | null }).description?.trim();
  if (tx.type === "debit" || tx.type === "purchase") {
    return desc || (ref ? `Purchase - ${ref}` : "Purchase");
  }
  if (tx.type === "credit") {
    return desc || (ref ? `Wallet Topup - ${ref}` : "Wallet Topup - Transfer");
  }
  if (tx.type === "refund") {
    return desc || (ref ? `Refund - ${ref}` : "Refund");
  }
  return desc || ref || tx.type;
}

function getTxTypeBadge(tx: Transaction) {
  if (tx.type === "debit") return { label: "Debit", className: "debit" as const };
  if (tx.type === "credit") return { label: "Topup", className: "topup" as const };
  return { label: tx.type, className: "topup" as const };
}

export default function WalletPage() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();
  const { minimumTopupAmount, manualTopupMomo } = usePlatformDefaults();
  const [isTopupOpen, setIsTopupOpen] = useState(false);
  const [topupAmount, setTopupAmount] = useState("");
  const [momoNumber, setMomoNumber] = useState("");
  const [selectedNetwork, setSelectedNetwork] = useState<NetworkType>("mtn");
  const [pendingRef, setPendingRef] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [paymentStep, setPaymentStep] = useState<"form" | "confirm" | "pending" | "otp">("form");
  const [otpValue, setOtpValue] = useState("");
  const [submittingOtp, setSubmittingOtp] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [topupMethod, setTopupMethod] = useState<TopupMethod>("auto");
  const [manualStep, setManualStep] = useState<"amount" | "instructions" | "waiting">("amount");
  const [manualReferenceCode, setManualReferenceCode] = useState<string | null>(null);
  const [manualTopupId, setManualTopupId] = useState<string | null>(null);
  const [isGeneratingRef, setIsGeneratingRef] = useState(false);
  const [isHelpModalOpen, setIsHelpModalOpen] = useState(false);
  const [autoCheckCount, setAutoCheckCount] = useState(0);
  const [isAutoChecking, setIsAutoChecking] = useState(false);
  const [transactionIdInput, setTransactionIdInput] = useState("");
  const [isVerifyingTxId, setIsVerifyingTxId] = useState(false);
  const [showSuccessDialog, setShowSuccessDialog] = useState(false);
  const [creditedAmount, setCreditedAmount] = useState(0);
  const [historyTab, setHistoryTab] = useState<WalletHistoryTab>("all");

  // Fetch MoMo account settings
  const { data: momoSettings } = useQuery({
    queryKey: ["momo-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("value")
        .eq("key", "manual_topup_momo")
        .maybeSingle();
      if (error) throw error;
      if (data?.value && typeof data.value === 'object') {
        const value = data.value as Record<string, unknown>;
        if ('number' in value && 'name' in value) {
          return { number: String(value.number), name: String(value.name) } as MomoAccount;
        }
      }
      return null;
    },
    staleTime: 0,
  });

  const MOMO_ACCOUNT: MomoAccount =
    momoSettings ??
    manualTopupMomo ??
    { number: "0554303269", name: "Rexamart Ghana" };

  const rejectBelowMinimum = (amount: number, forManual: boolean) => {
    const min = forManual ? minimumTopupAmount : MIN_AUTO_TOPUP;
    if (amount < min) {
      toast({
        title: "Error",
        description: `Minimum top-up amount is GHS ${min}`,
        variant: "destructive",
      });
      return true;
    }
    return false;
  };

  const { data: wallet } = useQuery({
    queryKey: ["my-wallet", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wallets")
        .select("*")
        .eq("user_id", user?.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  // Query for pending manual topups
  const { data: pendingManualTopups, refetch: refetchPendingTopups } = useQuery({
    queryKey: ["pending-manual-topups", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("pending_manual_topups")
        .select("*")
        .eq("user_id", user?.id)
        .in("status", ["pending", "matched"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as PendingTopup[];
    },
    enabled: !!user?.id,
    refetchInterval: useVisibilityPolling(60000), // 1 min, visibility-aware
  });

  // Realtime subscription for manual topup status changes
  useEffect(() => {
    if (!user?.id || !manualTopupId) return;

    const channel = supabase
      .channel(`manual-topup-${manualTopupId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "pending_manual_topups",
          filter: `id=eq.${manualTopupId}`,
        },
        (payload) => {
          const newStatus = (payload.new as { status: string }).status;
          console.log("Manual topup status changed:", newStatus);
          
          if (newStatus === "credited") {
            toast({ title: "Success!", description: "Your wallet has been credited" });
            queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
            queryClient.invalidateQueries({ queryKey: ["wallet-transactions"] });
            closeManualTopup();
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, manualTopupId, queryClient]);

  const { data: transactions, isLoading } = useQuery({
    queryKey: ["wallet-transactions", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("*")
        .eq("user_id", user?.id)
        .in("type", ["credit", "debit", "refund", "purchase"])
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data as Transaction[]).filter(isMainWalletLedgerTransaction);
    },
    enabled: !!user?.id,
  });

  const totalCredits =
    transactions
      ?.filter((t) => t.type === "credit" && t.status === "completed")
      .reduce((acc, t) => acc + Number(t.amount), 0) ?? 0;

  const totalDebits =
    transactions
      ?.filter((t) => t.type === "debit" || t.type === "purchase")
      .reduce((acc, t) => acc + Number(t.amount), 0) ?? 0;

  const spentToday = useMemo(() => {
    const todayStart = startOfDay(new Date());
    return (
      transactions
        ?.filter((t) => (t.type === "debit" || t.type === "purchase") && new Date(t.created_at) >= todayStart)
        .reduce((acc, t) => acc + Number(t.amount), 0) ?? 0
    );
  }, [transactions]);

  const balanceByTxId = useMemo(() => {
    const map = new Map<string, number>();
    if (!transactions?.length) return map;

    let running = Number(wallet?.balance ?? 0);
    for (const tx of transactions) {
      map.set(tx.id, running);
      const amount = Number(tx.amount);
      if (tx.type === "debit" || tx.type === "purchase") {
        running += amount;
      } else {
        running -= amount;
      }
    }
    return map;
  }, [transactions, wallet?.balance]);

  const tabTransactions = useMemo(() => {
    if (!transactions) return [];
    if (historyTab === "purchases") {
      return transactions.filter((t) => t.type === "debit" || t.type === "purchase");
    }
    if (historyTab === "topups") {
      return transactions.filter((t) => t.type === "credit" || t.type === "refund" || t.type === "topup");
    }
    return transactions;
  }, [transactions, historyTab]);

  const transactionTabItems = useMemo(
    () => [
      {
        id: "all" as const,
        label: "All",
        description: "Complete ledger",
        count: transactions?.length ?? 0,
        icon: ListFilter,
      },
      {
        id: "purchases" as const,
        label: "Purchases",
        description: "Wallet debits",
        count: transactions?.filter((t) => t.type === "debit" || t.type === "purchase").length ?? 0,
        icon: ArrowUpRight,
      },
      {
        id: "topups" as const,
        label: "Topups",
        description: "Credits and refunds",
        count:
          transactions?.filter((t) => t.type === "credit" || t.type === "refund" || t.type === "topup").length ?? 0,
        icon: ArrowDownLeft,
      },
    ],
    [transactions],
  );

  const selectedNetworkData = NETWORKS.find(n => n.value === selectedNetwork);

  // Pagination calculations
  const totalPages = Math.ceil(tabTransactions.length / ITEMS_PER_PAGE);
  const paginatedTransactions = useMemo(() => {
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return tabTransactions.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [tabTransactions, currentPage]);

  const accountHolder =
    profile?.full_name?.trim() || user?.email?.split("@")[0] || "Account Holder";

  const topupMutation = useMutation({
    mutationFn: async () => {
      const amount = parseFloat(topupAmount);
      if (isNaN(amount) || amount <= 0) {
        throw new Error("Enter a valid amount");
      }
      
      if (!momoNumber || momoNumber.length < 10) {
        throw new Error("Enter a valid mobile number");
      }

      const { data, error } = await supabase.functions.invoke("moolre-payment", {
        body: { 
          action: "collect", 
          phone: momoNumber,
          amount: amount,
          userId: user?.id,
          channel: selectedNetworkData?.channel || 1,
          network: selectedNetwork,
        },
      });

      if (error) throw error;
      if (!data.success) throw new Error(data.message);
      
      return data;
    },
    onSuccess: (data) => {
      setPendingRef(data.reference);
      const ps = data.paystackStatus;
      if (ps === "send_otp") {
        setPaymentStep("otp");
        setOtpValue("");
        toast({
          title: "OTP Required",
          description: "Enter the OTP sent to your phone to authorize the payment.",
        });
        return;
      }
      setPaymentStep("pending");
      setAutoCheckCount(0);
      setIsAutoChecking(true);
      toast({
        title: "Payment Initiated",
        description: "Checking payment status automatically...",
      });
    },
    onError: (error) => {
      toast({
        title: "Topup Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const checkStatus = async () => {
    if (!pendingRef) return;
    
    setCheckingStatus(true);
    try {
      const { data, error } = await supabase.functions.invoke("moolre-payment", {
        body: { 
          action: "status", 
          phone: momoNumber,
          amount: parseFloat(topupAmount),
          userId: user?.id,
          externalRef: pendingRef,
        },
      });

      if (error) throw error;
      
      if (data.status === "completed") {
        const amount = parseFloat(topupAmount);
        setCreditedAmount(amount);
        queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
        queryClient.invalidateQueries({ queryKey: ["wallet-transactions"] });
        closeTopupDialog();
        setShowSuccessDialog(true);
      } else if (data.status === "failed" || data.status === "error") {
        toast({ 
          title: data.status === "error" ? "Credit Failed" : "Payment Failed", 
          description: data.message,
          variant: "destructive" 
        });
        if (data.status === "failed") {
          setPaymentStep("form");
          setPendingRef(null);
        }
      } else {
        toast({ title: "Still Pending", description: "Payment not yet confirmed. Try again in a moment." });
      }
    } catch (error) {
      console.error("Status check error:", error);
      toast({
        title: "Error",
        description: "Could not check status. Please try again.",
        variant: "destructive",
      });
    } finally {
      setCheckingStatus(false);
    }
  };

  const submitPaystackOtp = async () => {
    if (!pendingRef) return;
    if (!otpValue || otpValue.trim().length < 4) {
      toast({ title: "Invalid OTP", description: "Enter the OTP from your SMS.", variant: "destructive" });
      return;
    }
    setSubmittingOtp(true);
    try {
      const { data, error } = await supabase.functions.invoke("moolre-payment", {
        body: { action: "paystack_submit_otp", externalRef: pendingRef, otp: otpValue.trim() },
      });
      if (error) throw error;
      if (!data?.success) {
        toast({ title: "OTP Failed", description: data?.message || "OTP rejected", variant: "destructive" });
        return;
      }
      toast({ title: "OTP Accepted", description: "Awaiting payment confirmation..." });
      setPaymentStep("pending");
      setAutoCheckCount(0);
      setIsAutoChecking(true);
    } catch (err) {
      toast({
        title: "Error",
        description: err instanceof Error ? err.message : "Could not submit OTP",
        variant: "destructive",
      });
    } finally {
      setSubmittingOtp(false);
    }
  };

  const closeTopupDialog = () => {
    setIsTopupOpen(false);
    setTopupAmount("");
    setMomoNumber("");
    setSelectedNetwork("mtn");
    setPendingRef(null);
    setPaymentStep("form");
    setOtpValue("");
    setAutoCheckCount(0);
    setIsAutoChecking(false);
    setTopupMethod("auto");
    setManualStep("amount");
    setManualReferenceCode(null);
    setManualTopupId(null);
    setTransactionIdInput("");
  };

  const switchTopupMethod = (method: TopupMethod) => {
    if (method === topupMethod) return;
    setTopupMethod(method);
    setPaymentStep("form");
    setManualStep("amount");
    setManualReferenceCode(null);
    setManualTopupId(null);
    setPendingRef(null);
    setOtpValue("");
    setAutoCheckCount(0);
    setIsAutoChecking(false);
    if (method === "auto") {
      setTopupAmount((current) => current || "10");
    } else {
      setTopupAmount((current) => current || String(minimumTopupAmount));
    }
  };

  const showTopupMethodSwitcher =
    (topupMethod === "auto" && paymentStep === "form") ||
    (topupMethod === "manual" && manualStep === "amount");

  // Auto-check payment status after initiation
  const autoCheckIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  
  const performAutoStatusCheck = useCallback(async () => {
    if (!pendingRef || !isAutoChecking) return;
    
    try {
      const { data, error } = await supabase.functions.invoke("moolre-payment", {
        body: { 
          action: "status", 
          phone: momoNumber,
          amount: parseFloat(topupAmount),
          userId: user?.id,
          externalRef: pendingRef,
        },
      });

      if (error) throw error;
      
      if (data.status === "completed") {
        setIsAutoChecking(false);
        const amount = parseFloat(topupAmount);
        setCreditedAmount(amount);
        queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
        queryClient.invalidateQueries({ queryKey: ["wallet-transactions"] });
        closeTopupDialog();
        setShowSuccessDialog(true);
      } else if (data.status === "failed" || data.status === "error") {
        setIsAutoChecking(false);
        toast({ 
          title: data.status === "error" ? "Credit Failed" : "Payment Failed", 
          description: data.message || "Transaction was not successful",
          variant: "destructive" 
        });
        if (data.status === "failed") {
          setPaymentStep("form");
          setPendingRef(null);
        }
      } else {
        setAutoCheckCount(prev => {
          const newCount = prev + 1;
          if (newCount >= 12) {
            setIsAutoChecking(false);
            toast({ 
              title: "Status Check Timeout", 
              description: "Automatic checking stopped. Use the button below to check manually.",
            });
          }
          return newCount;
        });
      }
    } catch (error) {
      console.error("Auto status check error:", error);
    }
  }, [pendingRef, isAutoChecking, momoNumber, topupAmount, user?.id, queryClient]);

  useEffect(() => {
    if (isAutoChecking && pendingRef) {
      const initialTimeout = setTimeout(() => {
        performAutoStatusCheck();
      }, 3000);

      autoCheckIntervalRef.current = setInterval(() => {
        performAutoStatusCheck();
      }, 5000);

      return () => {
        clearTimeout(initialTimeout);
        if (autoCheckIntervalRef.current) {
          clearInterval(autoCheckIntervalRef.current);
        }
      };
    }
    
    return () => {
      if (autoCheckIntervalRef.current) {
        clearInterval(autoCheckIntervalRef.current);
      }
    };
  }, [isAutoChecking, pendingRef, performAutoStatusCheck]);

  const handleStartPayment = () => {
    const amount = parseFloat(topupAmount);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: "Error", description: "Enter a valid amount", variant: "destructive" });
      return;
    }
    if (rejectBelowMinimum(amount, false)) return;
    if (!momoNumber || momoNumber.length < 10) {
      toast({ title: "Error", description: "Enter a valid 10-digit number", variant: "destructive" });
      return;
    }
    setPaymentStep("confirm");
  };

  const generateManualReference = async () => {
    const amount = parseFloat(topupAmount);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: "Error", description: "Enter a valid amount", variant: "destructive" });
      return;
    }
    if (rejectBelowMinimum(amount, true)) return;

    setIsGeneratingRef(true);
    try {
      const { data: refCode, error: refError } = await supabase.rpc("generate_topup_reference");
      if (refError) throw refError;

      const { data: topup, error: insertError } = await supabase
        .from("pending_manual_topups")
        .insert({
          user_id: user?.id,
          reference_code: refCode,
          amount: amount,
        })
        .select()
        .single();

      if (insertError) throw insertError;

      setManualReferenceCode(refCode);
      setManualTopupId(topup.id);
      setManualStep("instructions");
      refetchPendingTopups();
    } catch (error: unknown) {
      console.error("Error generating reference:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Failed to generate reference",
        variant: "destructive",
      });
    } finally {
      setIsGeneratingRef(false);
    }
  };

  const copyToClipboard = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast({ title: "Copied!", description: `${label} copied to clipboard` });
    } catch {
      toast({ title: "Error", description: "Failed to copy", variant: "destructive" });
    }
  };

  const closeManualTopup = () => {
    setManualStep("amount");
    setManualReferenceCode(null);
    setManualTopupId(null);
    setTopupAmount("");
    setTransactionIdInput("");
    setIsTopupOpen(false);
  };

  const verifyTransactionId = async () => {
    if (!transactionIdInput.trim() || !manualTopupId) {
      toast({ title: "Error", description: "Please enter a transaction ID", variant: "destructive" });
      return;
    }

    setIsVerifyingTxId(true);
    try {
      const { data, error } = await supabase.rpc("verify_transaction_id", {
        p_user_id: user?.id,
        p_topup_id: manualTopupId,
        p_transaction_id: transactionIdInput.trim(),
      });

      if (error) throw error;

      const result = data as { success: boolean; error?: string; message?: string; immediate?: boolean; pending?: boolean };

      if (!result.success) {
        toast({ title: "Verification Failed", description: result.error || "Could not verify transaction", variant: "destructive" });
        return;
      }

      if (result.immediate) {
        toast({ title: "Success!", description: result.message || "Your wallet has been credited" });
        queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
        queryClient.invalidateQueries({ queryKey: ["wallet-transactions"] });
        closeManualTopup();
      } else {
        toast({ title: "Transaction ID Saved", description: result.message || "We'll credit your wallet when payment is confirmed" });
        refetchPendingTopups();
      }
    } catch (error: unknown) {
      console.error("Verification error:", error);
      toast({
        title: "Error",
        description: error instanceof Error ? error.message : "Verification failed",
        variant: "destructive",
      });
    } finally {
      setIsVerifyingTxId(false);
    }
  };

  const openFundWalletModal = () => {
    setTopupMethod("auto");
    setTopupAmount("10");
    setManualStep("amount");
    setManualReferenceCode(null);
    setManualTopupId(null);
    setPaymentStep("form");
    setSelectedNetwork("mtn");
    setIsTopupOpen(true);
  };

  const handleHistoryTabChange = (tab: WalletHistoryTab) => {
    setHistoryTab(tab);
    setCurrentPage(1);
  };

  const manualTopupPresets = useMemo(() => {
    const presets = [50, 100, 200, 500, 1000, 2000];
    const filtered = presets.filter((a) => a >= minimumTopupAmount);
    if (!filtered.includes(minimumTopupAmount)) filtered.unshift(minimumTopupAmount);
    return filtered.length > 0 ? filtered : [minimumTopupAmount];
  }, [minimumTopupAmount]);

  const manualTopupSubtitle = useMemo(() => {
    if (topupMethod !== "manual") return null;
    if (manualStep === "amount") {
      return "Send payment to our MTN MoMo number, then submit your transaction ID for verification.";
    }
    if (manualStep === "instructions") {
      return "Transfer the exact amount below. Include the reference in your MoMo note field if you can.";
    }
    return "Enter the transaction ID from your MTN SMS. Our team will verify and credit your wallet.";
  }, [topupMethod, manualStep]);

  return (
    <div className="wallet-sneat-page w-full min-w-0 max-w-none space-y-4 sm:space-y-5 animate-fade-in pb-2">
      <div className="wallet-page-title">
        <h4>Wallet</h4>
        <p>Manage your balance and transaction history</p>
      </div>

      <div className="wallet-hero-card">
        <div className="wallet-hero-body">
          <div className="flex justify-between items-start gap-4 mb-4">
            <div className="min-w-0">
              <small className="wallet-hero-label">Current Balance</small>
              <h2 className="wallet-hero-balance">{formatGhs(Number(wallet?.balance ?? 0))}</h2>
            </div>
            <Wallet className="h-12 w-12 shrink-0 opacity-50 text-white" aria-hidden />
          </div>

          <hr className="wallet-hero-divider" />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
            <div>
              <small className="wallet-hero-label mb-0">Account Holder</small>
              <strong className="text-white font-bold">{accountHolder}</strong>
            </div>
            <div className="sm:text-right">
              <button
                type="button"
                className="wallet-card-topup-btn"
                onClick={openFundWalletModal}
              >
                <WalletFundIcon />
                Fund Wallet
              </button>
            </div>
          </div>
        </div>
      </div>

      <div className="wallet-spend-grid">
        <div className="wallet-spend-card">
          <div className="wallet-spend-card-icon">
            <Receipt className="h-5 w-5" />
          </div>
          <div>
            <span>Total spent</span>
            <strong>{formatGhs(totalDebits, 0)}</strong>
          </div>
        </div>
        <div className="wallet-spend-card">
          <div className="wallet-spend-card-icon">
            <CalendarCheck className="h-5 w-5" />
          </div>
          <div>
            <span>Spent today</span>
            <strong>{formatGhs(spentToday, 0)}</strong>
          </div>
        </div>
      </div>

      <div className="wallet-history-section">
        <div className="wallet-tabs" role="tablist" aria-label="Transaction filters">
          {transactionTabItems.map((tab) => {
            const Icon = tab.icon;
            const isActive = historyTab === tab.id;
            return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={cn("wallet-tab", isActive && "active")}
              onClick={() => handleHistoryTabChange(tab.id)}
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
          {isLoading ? (
            <div className="flex items-center justify-center py-16">
              <Loader2 className="h-8 w-8 animate-spin text-[#697a8d]" />
            </div>
          ) : tabTransactions.length > 0 ? (
            <>
              <div className="wallet-table-wrap">
                <table className="wallet-table">
                  <thead>
                    <tr>
                      {historyTab === "all" && (
                        <>
                          <th>Date</th>
                          <th>Description</th>
                          <th>Type</th>
                          <th>Amount</th>
                          <th>Balance</th>
                        </>
                      )}
                      {historyTab === "purchases" && (
                        <>
                          <th>Date</th>
                          <th>Product</th>
                          <th>Quantity</th>
                          <th>Amount</th>
                        </>
                      )}
                      {historyTab === "topups" && (
                        <>
                          <th>Date</th>
                          <th>Method</th>
                          <th>Amount</th>
                          <th>Status</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody>
                    {paginatedTransactions.map((tx) => {
                      const badge = getTxTypeBadge(tx);
                      const isCreditLike =
                        tx.type === "credit" || tx.type === "refund";
                      const amountClass = isCreditLike ? "text-cyan-600" : "text-red-600";
                      const amountPrefix = isCreditLike ? "+" : "-";
                      const balanceAfter = balanceByTxId.get(tx.id);

                      if (historyTab === "purchases") {
                        return (
                          <tr key={tx.id}>
                            <td data-label="Date">
                              {format(new Date(tx.created_at), "MMM dd, yyyy")}
                            </td>
                            <td data-label="Product">
                              {tx.reference || getTxDescription(tx)}
                            </td>
                            <td data-label="Quantity">1</td>
                            <td data-label="Amount" className={cn("font-semibold", amountClass)}>
                              {amountPrefix}
                              {formatGhs(Number(tx.amount), 0)}
                            </td>
                          </tr>
                        );
                      }

                      if (historyTab === "topups") {
                        return (
                          <tr key={tx.id}>
                            <td data-label="Date">
                              {format(new Date(tx.created_at), "MMM dd, yyyy")}
                            </td>
                            <td data-label="Method">
                              {tx.reference || tx.phone_number || "Transfer"}
                            </td>
                            <td data-label="Amount" className="font-semibold text-slate-800">
                              {formatGhs(Number(tx.amount), 0)}
                            </td>
                            <td data-label="Status">
                              <span
                                className={cn(
                                  "wallet-tx-badge capitalize",
                                  tx.status === "completed" ? "success" : "topup",
                                )}
                              >
                                {tx.status}
                              </span>
                            </td>
                          </tr>
                        );
                      }

                      return (
                        <tr key={tx.id}>
                          <td data-label="Date">
                            {format(new Date(tx.created_at), "MMM dd, yyyy h:mm a")}
                          </td>
                          <td data-label="Description">{getTxDescription(tx)}</td>
                          <td data-label="Type">
                            <span className={cn("wallet-tx-badge", badge.className)}>
                              {badge.label}
                            </span>
                          </td>
                          <td data-label="Amount" className={cn("font-semibold", amountClass)}>
                            {amountPrefix}
                            {formatGhs(Number(tx.amount), 0)}
                          </td>
                          <td data-label="Balance">
                            {balanceAfter !== undefined
                              ? formatGhs(balanceAfter, 0)
                              : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-4 py-4 border-t border-slate-100">
                  <p className="text-xs sm:text-sm text-[#697a8d]">
                    Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1} –{" "}
                    {Math.min(currentPage * ITEMS_PER_PAGE, tabTransactions.length)} of{" "}
                    {tabTransactions.length}
                  </p>
                  <Pagination>
                    <PaginationContent className="gap-1">
                      <PaginationItem>
                        <PaginationPrevious
                          onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                          className={cn(
                            "h-8 px-2 sm:px-3 text-xs sm:text-sm",
                            currentPage === 1 && "pointer-events-none opacity-50",
                          )}
                        />
                      </PaginationItem>
                      {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                        let pageNum: number;
                        if (totalPages <= 5) {
                          pageNum = i + 1;
                        } else if (currentPage <= 3) {
                          pageNum = i + 1;
                        } else if (currentPage >= totalPages - 2) {
                          pageNum = totalPages - 4 + i;
                        } else {
                          pageNum = currentPage - 2 + i;
                        }
                        return (
                          <PaginationItem key={pageNum} className="hidden sm:block">
                            <PaginationLink
                              onClick={() => setCurrentPage(pageNum)}
                              isActive={currentPage === pageNum}
                              className="h-8 w-8 text-xs sm:text-sm"
                            >
                              {pageNum}
                            </PaginationLink>
                          </PaginationItem>
                        );
                      })}
                      <PaginationItem className="sm:hidden">
                        <span className="px-2 text-xs text-[#697a8d]">
                          {currentPage} / {totalPages}
                        </span>
                      </PaginationItem>
                      <PaginationItem>
                        <PaginationNext
                          onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                          className={cn(
                            "h-8 px-2 sm:px-3 text-xs sm:text-sm",
                            currentPage === totalPages && "pointer-events-none opacity-50",
                          )}
                        />
                      </PaginationItem>
                    </PaginationContent>
                  </Pagination>
                </div>
              )}
            </>
          ) : (
            <div className="text-center py-14 px-4">
              <Wallet className="h-12 w-12 text-slate-300 mx-auto mb-3" />
              <p className="text-[#697a8d] font-medium">No transactions in this view yet</p>
            </div>
          )}
        </div>
      </div>

      {/* Topup Dialog */}
      <Dialog open={isTopupOpen} onOpenChange={(open) => !open && closeTopupDialog()}>
        <DialogContent className="wallet-topup-dialog">
          <DialogHeader className="wallet-topup-dialog-header text-left space-y-0">
            <DialogTitle className="text-lg font-extrabold text-[#233446]">
              Fund Wallet
            </DialogTitle>
            <p className="text-sm text-[#697a8d] font-normal">
              {topupMethod === "auto"
                ? "Top up with Mobile Money and confirm the prompt on your phone."
                : manualTopupSubtitle}
            </p>
            {showTopupMethodSwitcher && (
              <div className="wallet-topup-method-tabs" role="tablist" aria-label="Top-up method">
                <button
                  type="button"
                  role="tab"
                  aria-selected={topupMethod === "auto"}
                  className={cn(topupMethod === "auto" && "active")}
                  onClick={() => switchTopupMethod("auto")}
                >
                  Instant MoMo
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={topupMethod === "manual"}
                  className={cn(topupMethod === "manual" && "active")}
                  onClick={() => switchTopupMethod("manual")}
                >
                  Manual MoMo
                </button>
              </div>
            )}
          </DialogHeader>

          {/* AUTO DEBIT CONTENT */}
          {topupMethod === "auto" && (
            <>
              {paymentStep === "form" && (
                <div className="wallet-topup-form">
                  <div className="wallet-form-group">
                    <Label htmlFor="momo">Mobile Money Number</Label>
                    <div className="wallet-input-wrap">
                      <Phone aria-hidden />
                      <input
                        id="momo"
                        type="tel"
                        placeholder="0241234567"
                        value={momoNumber}
                        onChange={(e) =>
                          setMomoNumber(e.target.value.replace(/\D/g, "").slice(0, 10))
                        }
                      />
                    </div>
                    <small>Use the number that will receive the MoMo prompt.</small>
                  </div>

                  <div className="wallet-form-group">
                    <Label htmlFor="amount">Topup Amount (GHS)</Label>
                    <div className="wallet-amount-grid">
                      {AUTO_TOPUP_PRESETS.map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          className={cn(topupAmount === String(amount) && "active")}
                          onClick={() => setTopupAmount(String(amount))}
                        >
                          GHS {amount}
                        </button>
                      ))}
                    </div>
                    <div className="wallet-input-wrap">
                      <Wallet aria-hidden />
                      <input
                        id="amount"
                        type="number"
                        min={MIN_AUTO_TOPUP}
                        step="0.01"
                        placeholder="10"
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                      />
                    </div>
                    <small>Minimum topup amount is GHS {MIN_AUTO_TOPUP}.</small>
                  </div>

                  <div className="wallet-form-group">
                    <Label>Network Provider</Label>
                    <div className="wallet-network-grid" role="radiogroup" aria-label="Network provider">
                      {NETWORKS.map((network) => (
                        <button
                          key={network.value}
                          type="button"
                          role="radio"
                          aria-checked={selectedNetwork === network.value}
                          className={cn(
                            "wallet-network-option",
                            selectedNetwork === network.value && "active",
                          )}
                          onClick={() => setSelectedNetwork(network.value)}
                        >
                          <span>
                            <img src={network.logo} alt={network.label} />
                          </span>
                          <strong>{network.label}</strong>
                        </button>
                      ))}
                    </div>
                  </div>

                  <button
                    type="button"
                    className="wallet-topup-submit"
                    onClick={handleStartPayment}
                    disabled={!topupAmount || !momoNumber}
                  >
                    <span className="wallet-topup-submit-icon" aria-hidden="true">
                      <svg viewBox="0 0 24 24" focusable="false">
                        <path d="M12 16V7" />
                        <path d="m8.5 10.5 3.5-3.5 3.5 3.5" />
                        <path d="M5 17.5c0 1.38 1.12 2.5 2.5 2.5h9c1.38 0 2.5-1.12 2.5-2.5v-7c0-1.38-1.12-2.5-2.5-2.5h-1" />
                      </svg>
                    </span>
                    Start Payment
                  </button>
                </div>
              )}

              {paymentStep === "confirm" && (
                <div className="wallet-topup-form">
                  <div className="wallet-topup-confirm-card">
                    <div className="wallet-topup-confirm-row">
                      <span>Amount</span>
                      <span>GHS {topupAmount}</span>
                    </div>
                    <div className="wallet-topup-confirm-row">
                      <span>Mobile Number</span>
                      <span className="font-mono">{momoNumber}</span>
                    </div>
                    <div className="wallet-topup-confirm-row">
                      <span>Network</span>
                      <span>{selectedNetworkData?.label}</span>
                    </div>
                  </div>

                  <p className="text-sm text-[#697a8d] text-center">
                    You will receive a MoMo prompt on <strong className="text-[#233446]">{momoNumber}</strong>.
                    Enter your PIN to approve.
                  </p>

                  <div className="flex gap-3">
                    <Button
                      variant="outline"
                      className="flex-1 h-12 rounded-lg border-[#e6e9ef] font-bold"
                      onClick={() => setPaymentStep("form")}
                    >
                      Back
                    </Button>
                    <button
                      type="button"
                      className="wallet-topup-submit flex-1"
                      onClick={() => topupMutation.mutate()}
                      disabled={topupMutation.isPending}
                    >
                      {topupMutation.isPending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Initiating...
                        </>
                      ) : (
                        <>
                          <WalletFundIcon />
                          Confirm & Pay
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {paymentStep === "otp" && (
                <div className="wallet-topup-form space-y-4">
                  <div>
                    <h3 className="font-semibold text-lg">Enter OTP</h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      Paystack sent an OTP to <strong>{momoNumber}</strong>. Enter it below to authorize the GHS {topupAmount} top-up.
                    </p>
                  </div>
                  <Input
                    inputMode="numeric"
                    autoFocus
                    placeholder="Enter OTP"
                    value={otpValue}
                    onChange={(e) => setOtpValue(e.target.value.replace(/[^0-9]/g, ""))}
                    onKeyDown={(e) => { if (e.key === "Enter") submitPaystackOtp(); }}
                    maxLength={10}
                    className="h-12 text-center text-lg tracking-widest font-mono"
                  />
                  <div className="flex gap-3">
                    <Button
                      variant="outline"
                      className="flex-1 h-12 rounded-lg"
                      onClick={closeTopupDialog}
                      disabled={submittingOtp}
                    >
                      Cancel
                    </Button>
                    <button
                      type="button"
                      className="wallet-topup-submit flex-1"
                      onClick={submitPaystackOtp}
                      disabled={submittingOtp || otpValue.length < 4}
                    >
                      {submittingOtp ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin" />
                          Submitting...
                        </>
                      ) : (
                        <>Submit OTP</>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {paymentStep === "pending" && (
                <div className="wallet-topup-form space-y-4 text-center">
                  <div className="h-16 w-16 rounded-full bg-warning/10 flex items-center justify-center mx-auto">
                    {isAutoChecking ? (
                      <Loader2 className="h-8 w-8 text-warning animate-spin" />
                    ) : (
                      <Clock className="h-8 w-8 text-warning animate-pulse" />
                    )}
                  </div>
                  <div>
                    <h3 className="font-semibold text-lg">
                      {isAutoChecking ? "Checking Payment..." : "Awaiting Payment"}
                    </h3>
                    <p className="text-sm text-muted-foreground mt-1">
                      {isAutoChecking 
                        ? `Approve the MoMo prompt on your phone. Auto-checking... (${autoCheckCount}/12)`
                        : "Please approve the MoMo prompt on your phone, then click the button below."
                      }
                    </p>
                  </div>

                  <div className="wallet-topup-confirm-card text-left">
                    <p className="text-xs text-[#697a8d]">Reference</p>
                    <p className="font-mono text-sm font-bold text-[#233446]">{pendingRef}</p>
                  </div>

                  <button
                    type="button"
                    className="wallet-topup-submit w-full"
                    onClick={checkStatus}
                    disabled={checkingStatus || isAutoChecking}
                  >
                    {checkingStatus || isAutoChecking ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin mr-2" />
                        {isAutoChecking ? "Auto-checking..." : "Checking..."}
                      </>
                    ) : (
                      <>
                        <RefreshCw className="h-4 w-4" />
                        Check Status Manually
                      </>
                    )}
                  </button>

                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-[#697a8d]"
                    onClick={closeTopupDialog}
                  >
                    Cancel
                  </Button>
                </div>
              )}
            </>
          )}

          {/* MANUAL TRANSFER CONTENT */}
          {topupMethod === "manual" && (
            <>
              {manualStep === "amount" && (
                <div className="wallet-topup-form">
                  <div className="wallet-topup-notice-info">
                    Pay manually to our MTN MoMo number, then submit your transaction ID. Your wallet
                    is credited after our team verifies the payment.
                  </div>

                  <div className="wallet-form-group">
                    <Label htmlFor="manual-amount">Topup Amount (GHS)</Label>
                    <div className="wallet-amount-grid !grid-cols-3">
                      {manualTopupPresets.map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          className={cn(topupAmount === String(amount) && "active")}
                          onClick={() => setTopupAmount(String(amount))}
                        >
                          GHS {amount}
                        </button>
                      ))}
                    </div>
                    <div className="wallet-input-wrap">
                      <Wallet aria-hidden />
                      <input
                        id="manual-amount"
                        type="number"
                        min={minimumTopupAmount}
                        step="0.01"
                        placeholder={String(minimumTopupAmount)}
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                      />
                    </div>
                    <small>Minimum topup amount is GHS {minimumTopupAmount}.</small>
                  </div>

                  <button
                    type="button"
                    className="wallet-topup-submit"
                    onClick={generateManualReference}
                    disabled={!topupAmount || isGeneratingRef}
                  >
                    {isGeneratingRef ? (
                      <>
                        <Loader2 className="h-4 w-4 animate-spin" />
                        Generating...
                      </>
                    ) : (
                      <>
                        <WalletFundIcon />
                        Continue
                      </>
                    )}
                  </button>
                </div>
              )}

              {manualStep === "instructions" && manualReferenceCode && (
                <div className="wallet-topup-form">
                  <div className="wallet-topup-momo-card">
                    <div className="wallet-topup-momo-card-head">
                      <img src={mtnLogo} alt="MTN" />
                      <div>
                        <span>MTN Mobile Money</span>
                        <strong>{MOMO_ACCOUNT.name}</strong>
                      </div>
                    </div>
                    <p className="wallet-topup-momo-number">{MOMO_ACCOUNT.number}</p>
                    <button
                      type="button"
                      className="wallet-topup-outline-btn"
                      onClick={() => copyToClipboard(MOMO_ACCOUNT.number, "MoMo number")}
                    >
                      <Copy className="h-4 w-4" />
                      Copy Number
                    </button>
                  </div>

                  <div className="wallet-topup-detail-grid">
                    <div className="wallet-topup-detail-tile">
                      <span>Amount to send</span>
                      <strong>GHS {parseFloat(topupAmount).toLocaleString()}</strong>
                    </div>
                    <div className="wallet-topup-detail-tile wallet-topup-detail-tile--accent">
                      <span className="wallet-topup-detail-label">
                        Reference
                        <button
                          type="button"
                          className="wallet-topup-help-btn"
                          onClick={() => setIsHelpModalOpen(true)}
                          aria-label="How to include reference"
                        >
                          <HelpCircle className="h-3.5 w-3.5" />
                        </button>
                      </span>
                      <div className="wallet-topup-copy-row">
                        <strong className="font-mono">{manualReferenceCode}</strong>
                        <button
                          type="button"
                          className="wallet-topup-icon-btn"
                          onClick={() => copyToClipboard(manualReferenceCode, "Reference")}
                          aria-label="Copy reference"
                        >
                          <Copy className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  </div>

                  <div className="wallet-topup-notice">
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <div>
                      <strong>Include the reference if possible</strong>
                      <p>
                        Add <span className="font-mono font-bold">{manualReferenceCode}</span> in the
                        MoMo reference or note field so we can match your payment faster.
                      </p>
                    </div>
                  </div>

                  <div className="wallet-topup-notice-info">
                    <Clock className="h-4 w-4 shrink-0" />
                    <p>
                      After you send the money, come back and submit your MoMo transaction ID. Our
                      team verifies the payment before your wallet is credited.
                    </p>
                  </div>

                  <button
                    type="button"
                    className="wallet-topup-submit"
                    onClick={() => setManualStep("waiting")}
                  >
                    I&apos;ve Sent the Payment
                  </button>

                  <button
                    type="button"
                    className="wallet-topup-outline-btn w-full"
                    onClick={() => setManualStep("amount")}
                  >
                    Back
                  </button>
                </div>
              )}

              {/* Help Instructions Modal */}
              <Dialog open={isHelpModalOpen} onOpenChange={setIsHelpModalOpen}>
                <DialogContent className="wallet-topup-dialog sm:max-w-sm">
                  <DialogHeader className="wallet-topup-dialog-header text-left space-y-0 border-b-0 pb-0">
                    <DialogTitle className="text-lg font-extrabold text-[#233446]">
                      How to pay manually
                    </DialogTitle>
                  </DialogHeader>
                  <div className="wallet-topup-form pt-2">
                    <ol className="wallet-topup-help-steps">
                      <li>Open your MTN MoMo app or dial *170#</li>
                      <li>Select Send Money or Transfer</li>
                      <li>
                        Enter recipient: <span className="font-mono font-bold">{MOMO_ACCOUNT.number}</span>
                      </li>
                      <li>
                        Enter amount: <span className="font-bold">GHS {parseFloat(topupAmount).toLocaleString()}</span>
                      </li>
                      <li>
                        Optional — add reference:{" "}
                        <span className="font-mono font-bold text-[#f97316]">{manualReferenceCode}</span>
                      </li>
                      <li>Complete payment with your PIN</li>
                      <li>Return here and submit your transaction ID from the MTN SMS</li>
                    </ol>
                    <button
                      type="button"
                      className="wallet-topup-submit"
                      onClick={() => setIsHelpModalOpen(false)}
                    >
                      Got it
                    </button>
                  </div>
                </DialogContent>
              </Dialog>

              {manualStep === "waiting" && (
                <div className="wallet-topup-form">
                  <div className="wallet-topup-status-icon">
                    <Clock className="h-8 w-8 text-[#f97316]" />
                  </div>

                  <div className="text-center space-y-1">
                    <h3 className="text-base font-extrabold text-[#233446]">Pending verification</h3>
                    <p className="text-sm text-[#697a8d]">
                      Submit your MoMo transaction ID below. We verify manually before crediting your wallet.
                    </p>
                  </div>

                  <div className="wallet-topup-confirm-card">
                    <div className="wallet-topup-confirm-row">
                      <span>Reference</span>
                      <span className="font-mono">{manualReferenceCode}</span>
                    </div>
                    <div className="wallet-topup-confirm-row">
                      <span>Amount</span>
                      <span>GHS {topupAmount}</span>
                    </div>
                  </div>

                  {pendingManualTopups?.find((t) => t.reference_code === manualReferenceCode)?.status === "credited" && (
                    <div className="wallet-topup-notice-info !border-emerald-200 !bg-emerald-50">
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      <div>
                        <strong className="text-emerald-800">Payment verified</strong>
                        <p className="text-emerald-700">Your wallet has been credited.</p>
                      </div>
                    </div>
                  )}

                  {pendingManualTopups?.find((t) => t.reference_code === manualReferenceCode)?.status !== "credited" && (
                    <div className="wallet-form-group">
                      <Label htmlFor="tx-id">MoMo Transaction ID</Label>
                      <div className="wallet-input-wrap">
                        <Hash aria-hidden />
                        <input
                          id="tx-id"
                          type="text"
                          placeholder="e.g. 73076824761"
                          value={transactionIdInput}
                          onChange={(e) => setTransactionIdInput(e.target.value.replace(/\D/g, ""))}
                        />
                      </div>
                      <small>Find this in the SMS you received after sending the payment.</small>
                      <button
                        type="button"
                        className="wallet-topup-submit"
                        onClick={verifyTransactionId}
                        disabled={!transactionIdInput.trim() || isVerifyingTxId}
                      >
                        {isVerifyingTxId ? (
                          <>
                            <Loader2 className="h-4 w-4 animate-spin" />
                            Submitting...
                          </>
                        ) : (
                          "Submit Transaction ID"
                        )}
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    className="wallet-topup-outline-btn w-full"
                    onClick={() => {
                      refetchPendingTopups();
                      queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
                      queryClient.invalidateQueries({ queryKey: ["wallet-transactions"] });
                    }}
                  >
                    <RefreshCw className="h-4 w-4" />
                    Refresh status
                  </button>

                  <button
                    type="button"
                    className="wallet-topup-text-btn"
                    onClick={closeManualTopup}
                  >
                    Close
                  </button>
                </div>
              )}
            </>
          )}
        </DialogContent>
      </Dialog>

      <TopupSuccessDialog
        open={showSuccessDialog}
        onClose={() => setShowSuccessDialog(false)}
        amount={creditedAmount}
      />
    </div>
  );
}
