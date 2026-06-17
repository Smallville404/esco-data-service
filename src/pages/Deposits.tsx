import { useEffect, useMemo, useState, useRef, useCallback } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { differenceInMinutes, format } from "date-fns";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { ShieldCheck } from "lucide-react";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  Plus, 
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
  MessageCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import mtnLogo from "@/assets/networks/mtn.svg";
import telecelLogo from "@/assets/networks/telecel.svg";
import atLogo from "@/assets/networks/at.svg";
import instantTopupLogo from "@/assets/instant-topup-logo.png";
import { TopupSuccessDialog } from "@/components/wallet/TopupSuccessDialog";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";

interface Transaction {
  id: string;
  amount: number;
  type: string;
  status: string;
  reference: string | null;
  phone_number: string | null;
  created_at: string;
  description: string | null;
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
const NETWORKS: { value: NetworkType; label: string; channel: number }[] = [
  { value: "mtn", label: "MTN", channel: 13 },      // Payment endpoint uses channel 13 for MTN
  { value: "telecel", label: "Telecel", channel: 6 },
  { value: "airteltigo", label: "AirtelTigo", channel: 7 },
];

// MTN MoMo account fetched from platform settings
interface MomoAccount {
  number: string;
  name: string;
}

const ITEMS_PER_PAGE = 10;

export default function Deposits() {
  const { user, role, profile } = useAuth();
  const queryClient = useQueryClient();
  const { minimumTopupAmount: minimumTopup, manualTopupMomo } = usePlatformDefaults();
  const [isMethodSelectOpen, setIsMethodSelectOpen] = useState(false);
  const [isTopupOpen, setIsTopupOpen] = useState(false);
  const [topupAmount, setTopupAmount] = useState("");
  const [momoNumber, setMomoNumber] = useState("");
  const [selectedNetwork, setSelectedNetwork] = useState<NetworkType>("mtn");
  const [pendingRef, setPendingRef] = useState<string | null>(null);
  const [checkingStatus, setCheckingStatus] = useState(false);
  const [paymentStep, setPaymentStep] = useState<"form" | "confirm" | "pending">("form");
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
  const [verifyingDepositId, setVerifyingDepositId] = useState<string | null>(null);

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
    staleTime: 0, // Always fetch fresh data
  });

  const MOMO_ACCOUNT: MomoAccount =
    momoSettings ??
    manualTopupMomo ??
    { number: "0554303269", name: "Rexamart Ghana" };

  const { data: wallet } = useQuery({
    queryKey: ["admin-wallet", user?.id],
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

  // Fetch parent admin's WhatsApp for support contact (agents only)
  const { data: parentAdmin } = useQuery({
    queryKey: ["parent-admin-support", profile?.parent_id],
    queryFn: async () => {
      if (!profile?.parent_id) return null;
      
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, whatsapp_number")
        .eq("id", profile.parent_id)
        .maybeSingle();
      
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.parent_id && role === "agent",
  });

  const openAdminWhatsApp = () => {
    if (!parentAdmin?.whatsapp_number) {
      toast({
        title: "Not Available",
        description: "Your admin has not set up WhatsApp support yet. Please try again later.",
        variant: "destructive",
      });
      return;
    }

    const cleanNumber = parentAdmin.whatsapp_number.replace(/\D/g, "");
    const message = encodeURIComponent(
      `Hi ${parentAdmin.full_name || "Admin"},\n\nMy manual top-up hasn't been credited yet.\n\nReference: ${manualReferenceCode || "N/A"}\nAmount: GHS ${topupAmount || "N/A"}\nFrom: ${profile?.full_name || "Agent"}\n\nPlease help me check.`
    );
    
    window.open(`https://wa.me/${cleanNumber}?text=${message}`, "_blank");
  };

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

  // Realtime subscription for manual topup status changes (auto-close modal on success)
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
            // Success! Auto-close the modal and show success toast
            toast({ title: "Success!", description: "Your wallet has been credited" });
            queryClient.invalidateQueries({ queryKey: ["admin-wallet"] });
            queryClient.invalidateQueries({ queryKey: ["admin-wallet-transactions"] });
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
    queryKey: ["admin-wallet-transactions", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("*")
        .eq("user_id", user?.id)
        .eq("type", "credit")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return ((data || []) as Transaction[]).filter((tx) => {
        const desc = (tx.description || "").toLowerCase();
        const ref = (tx.reference || "").toLowerCase();

        const isCommission =
          ref.startsWith("sf_comm_") ||
          ref.startsWith("sf_admin_comm_") ||
          ref.startsWith("sf_gp_comm_") ||
          ref.startsWith("comm_") ||
          ref.startsWith("comm_cascade_") ||
          desc.includes("commission") ||
          desc.includes("storefront profit") ||
          desc.includes("earning");

        if (isCommission) return false;

        const isInstantTopup = ref.startsWith("instant_") || desc.includes("wallet top-up via moolre") || desc.includes("wallet top-up via momo") || desc.includes("instant top-up");
        const isManualTopup = desc.includes("manual topup") || desc.includes("manual top-up") || desc.includes("reference code") || desc.includes("topup credited") || desc.includes("wallet credit") && ref.includes("wallet topup via momo");
        const isHierarchyTransfer = desc.includes("credit received - transfer to agent") || desc.includes("credit received - transfer to sub-agent") || desc.includes("credit received - transfer to subagent");

        return isInstantTopup || isManualTopup || isHierarchyTransfer;
      });
    },
    enabled: !!user?.id,
  });

  const totalCredits =
    transactions
      ?.filter((t) => t.status === "completed")
      .reduce((acc, t) => acc + Number(t.amount), 0) ?? 0;

  const totalDebits = 0;

  const selectedNetworkData = NETWORKS.find(n => n.value === selectedNetwork);

  // Pagination calculations
  const totalPages = Math.ceil((transactions?.length || 0) / ITEMS_PER_PAGE);
  const paginatedTransactions = useMemo(() => {
    if (!transactions) return [];
    const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
    return transactions.slice(startIndex, startIndex + ITEMS_PER_PAGE);
  }, [transactions, currentPage]);

  const handleVerifyDeposit = async (tx: Transaction) => {
    if (!tx.reference || !user?.id) {
      toast({ title: "Cannot verify", description: "No payment reference found.", variant: "destructive" });
      return;
    }
    setVerifyingDepositId(tx.id);
    try {
      const { data, error } = await supabase.functions.invoke("moolre-payment", {
        body: { action: "status", externalRef: tx.reference, userId: user.id, amount: tx.amount },
      });
      if (error) throw error;
      if (data?.status === "completed") {
        toast({ title: "Payment Verified ✅", description: data.message || "Wallet credited successfully." });
        queryClient.invalidateQueries({ queryKey: ["admin-wallet-transactions"] });
        queryClient.invalidateQueries({ queryKey: ["admin-wallet"] });
      } else if (data?.status === "failed") {
        toast({ title: "Payment Failed", description: data.message || "Payment was not successful.", variant: "destructive" });
        queryClient.invalidateQueries({ queryKey: ["admin-wallet-transactions"] });
      } else if (data?.status === "pending") {
        toast({ title: "Still Pending", description: data.message || "Not confirmed yet. Try again later." });
      } else {
        toast({ title: "Verification Result", description: data?.message || "Could not determine status." });
      }
    } catch (err: any) {
      toast({ title: "Verification Failed", description: err?.message || "Please try again.", variant: "destructive" });
    } finally {
      setVerifyingDepositId(null);
    }
  };

  const canVerifyDeposit = (tx: Transaction) =>
    tx.status === "pending" && !!tx.reference && tx.reference.startsWith("Instant_");

  const minutesSinceCreation = (tx: Transaction) => differenceInMinutes(new Date(), new Date(tx.created_at));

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
        queryClient.invalidateQueries({ queryKey: ["admin-wallet"] });
        queryClient.invalidateQueries({ queryKey: ["admin-wallet-transactions"] });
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

  const closeTopupDialog = () => {
    setIsTopupOpen(false);
    setTopupAmount("");
    setMomoNumber("");
    setSelectedNetwork("mtn");
    setPendingRef(null);
    setPaymentStep("form");
    setAutoCheckCount(0);
    setIsAutoChecking(false);
  };

  // Auto-check payment status after initiation (max 12 attempts = ~60 seconds)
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
        queryClient.invalidateQueries({ queryKey: ["admin-wallet"] });
        queryClient.invalidateQueries({ queryKey: ["admin-wallet-transactions"] });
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
        // Still pending - increment counter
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
      // Don't stop on error, just continue trying
    }
  }, [pendingRef, isAutoChecking, momoNumber, topupAmount, user?.id, queryClient]);

  useEffect(() => {
    if (isAutoChecking && pendingRef) {
      // Initial check after 3 seconds
      const initialTimeout = setTimeout(() => {
        performAutoStatusCheck();
      }, 3000);

      // Then check every 5 seconds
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

  const rejectBelowMinimum = (amount: number, forManual: boolean) => {
    const min = forManual ? minimumTopup : 10;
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

  const handleStartPayment = () => {
    const amount = parseFloat(topupAmount);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: "Error", description: "Enter a valid amount", variant: "destructive" });
      return;
    }
    if (rejectBelowMinimum(amount, topupMethod === "manual")) return;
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
      // Generate unique reference code
      const { data: refCode, error: refError } = await supabase.rpc("generate_topup_reference");
      if (refError) throw refError;

      // Create pending topup record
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
    setIsMethodSelectOpen(false);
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
        queryClient.invalidateQueries({ queryKey: ["admin-wallet"] });
        queryClient.invalidateQueries({ queryKey: ["admin-wallet-transactions"] });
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

  const handleSelectMethod = (method: TopupMethod) => {
    setTopupMethod(method);
    setIsMethodSelectOpen(false);
    setIsTopupOpen(true);
  };

  const quickAmounts = useMemo(() => {
    const presets = [50, 100, 200, 500, 1000, 2000];
    const filtered = presets.filter((a) => a >= minimumTopup);
    if (!filtered.includes(minimumTopup)) filtered.unshift(minimumTopup);
    return filtered.length > 0 ? filtered : [minimumTopup];
  }, [minimumTopup]);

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

  if (role !== "admin") {
    return (
      <div className="flex items-center justify-center py-12">
        <div className="glass rounded-xl p-6 text-center max-w-md">
          <Wallet className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-xl font-bold mb-2">Access Denied</h2>
          <p className="text-muted-foreground">This page is only for admins.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6 sm:space-y-8 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">My Wallet</h1>
          <p className="text-sm sm:text-base text-muted-foreground">
            Manage wallet funding
          </p>
        </div>
        <Button onClick={() => setIsMethodSelectOpen(true)} className="w-full sm:w-auto">
          <Plus className="h-4 w-4 mr-2" />
          Top Up Wallet
        </Button>
      </div>

      {/* Stats Grid */}
      <div className="grid gap-4 sm:gap-6 grid-cols-1 sm:grid-cols-3">
        <div className="glass rounded-2xl p-4 sm:p-6">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Wallet className="h-5 w-5 sm:h-6 sm:w-6 text-primary" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm text-muted-foreground">Current Balance</p>
              <p className="text-xl sm:text-2xl font-bold text-foreground truncate">
                GHS {Number(wallet?.balance ?? 0).toLocaleString()}
              </p>
            </div>
          </div>
        </div>
        <div className="glass rounded-2xl p-4 sm:p-6">
          <div className="flex items-center gap-3 sm:gap-4">
            <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-xl bg-success/10 flex items-center justify-center shrink-0">
              <ArrowDownLeft className="h-5 w-5 sm:h-6 sm:w-6 text-success" />
            </div>
            <div className="min-w-0">
              <p className="text-xs sm:text-sm text-muted-foreground">Total Credits</p>
              <p className="text-xl sm:text-2xl font-bold text-success truncate">
                GHS {totalCredits.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </div>

      {/* Recent Transactions */}
      <div className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold text-foreground">Recent Transactions</h2>
          <p className="text-sm text-muted-foreground mt-1">
            If your wallet has not been credited yet, use verify on any pending transaction below.
          </p>
        </div>

        {isLoading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        ) : transactions && transactions.length > 0 ? (
          <>
            <div className="space-y-3">
              {paginatedTransactions.map((tx) => {
                const isVerifying = verifyingDepositId === tx.id;
                const showVerify = canVerifyDeposit(tx);
                const mins = minutesSinceCreation(tx);
                const canVerifyNow = mins >= 8;
                const descLower = (tx.description || tx.reference || "").toLowerCase();
                const networkLabel = descLower.includes("telecel") ? "Telecel" : descLower.includes("airteltigo") || descLower.includes("at ") ? "AirtelTigo" : "MTN";

                return (
                  <div
                    key={tx.id}
                    className="bg-card rounded-2xl border border-border p-4 sm:p-5 shadow-sm transition-shadow hover:shadow-md"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="h-11 w-11 rounded-full bg-white dark:bg-muted border border-border flex items-center justify-center shrink-0 overflow-hidden">
                          <img
                            src={networkLabel === "Telecel" ? telecelLogo : networkLabel === "AirtelTigo" ? atLogo : mtnLogo}
                            alt={networkLabel}
                            className="h-8 w-8 object-contain"
                            onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                          />
                        </div>
                        <div className="min-w-0">
                          <span className="text-xs font-medium text-muted-foreground">{networkLabel}</span>
                          <p className="font-semibold text-foreground text-lg leading-tight">
                            GHS {Number(tx.amount).toFixed(2)}
                          </p>
                          {tx.phone_number && (
                            <p className="text-xs text-muted-foreground mt-0.5">{tx.phone_number}</p>
                          )}
                          <p className="text-xs text-muted-foreground">
                            {format(new Date(tx.created_at), "MMM dd, yyyy h:mm a")}
                          </p>
                        </div>
                      </div>

                      <Badge
                        variant="outline"
                        className={
                          tx.status === "completed"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-900/20 dark:text-emerald-400 dark:border-emerald-800 shrink-0"
                            : tx.status === "failed"
                            ? "bg-red-50 text-red-700 border-red-200 dark:bg-red-900/20 dark:text-red-400 dark:border-red-800 shrink-0"
                            : "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-900/20 dark:text-amber-400 dark:border-amber-800 shrink-0"
                        }
                      >
                        {tx.status === "completed" ? (
                          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500 mr-1" />
                        ) : tx.status === "failed" ? (
                          <XCircle className="h-3.5 w-3.5 text-red-500 mr-1" />
                        ) : (
                          <Clock className="h-3.5 w-3.5 text-amber-500 mr-1" />
                        )}
                        {tx.status === "completed" ? "Completed" : tx.status === "failed" ? "Failed" : "Waiting for confirmation"}
                      </Badge>
                    </div>

                    {tx.reference && (
                      <p className="text-xs text-muted-foreground mt-3 font-mono truncate">
                        Ref: {tx.reference}
                      </p>
                    )}

                    {showVerify && (
                      <div className="mt-3 pt-3 border-t border-border/60">
                        <p className="text-xs text-muted-foreground mb-2">
                          {canVerifyNow
                            ? "Use verify if payment was made but not yet reflected."
                            : "Verification unlocks after 8 minutes without reflecting."}
                        </p>
                        <Button
                          size="sm"
                          disabled={isVerifying || !canVerifyNow}
                          onClick={() => handleVerifyDeposit(tx)}
                          className="bg-emerald-600 hover:bg-emerald-700 text-white text-sm gap-1.5"
                        >
                          {isVerifying ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <ShieldCheck className="h-4 w-4" />
                          )}
                          {isVerifying ? "Verifying..." : "Verify Transaction"}
                        </Button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <p className="text-xs text-muted-foreground">
                  Showing {(currentPage - 1) * ITEMS_PER_PAGE + 1} – {Math.min(currentPage * ITEMS_PER_PAGE, transactions.length)} of {transactions.length}
                </p>
                <Pagination>
                  <PaginationContent className="gap-1">
                    <PaginationItem>
                      <PaginationPrevious
                        onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                        className={cn("h-8 px-2 sm:px-3 text-xs sm:text-sm", currentPage === 1 && "pointer-events-none opacity-50")}
                      />
                    </PaginationItem>
                    <PaginationItem>
                      <span className="px-3 text-sm text-muted-foreground">{currentPage} / {totalPages}</span>
                    </PaginationItem>
                    <PaginationItem>
                      <PaginationNext
                        onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                        className={cn("h-8 px-2 sm:px-3 text-xs sm:text-sm", currentPage === totalPages && "pointer-events-none opacity-50")}
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
            )}
          </>
        ) : (
          <div className="bg-card rounded-2xl border border-border p-10 text-center">
            <ArrowDownLeft className="h-10 w-10 text-muted-foreground/40 mx-auto mb-3" />
            <p className="font-medium text-foreground">No top-up transactions yet</p>
          </div>
        )}
      </div>

      {/* Method Selection Modal */}
      <Dialog open={isMethodSelectOpen} onOpenChange={setIsMethodSelectOpen}>
        <DialogContent className="glass max-w-sm">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Wallet className="h-5 w-5 text-primary" />
              Choose Top-up Method
            </DialogTitle>
          </DialogHeader>

          <div className="space-y-3 py-2">
            <button
              onClick={() => handleSelectMethod("auto")}
              className="w-full p-4 rounded-xl border-2 border-primary/50 bg-primary/5 hover:bg-primary/10 transition-colors text-left group relative"
            >
              <div className="absolute -top-2.5 right-3 px-2 py-0.5 bg-primary text-primary-foreground text-[10px] font-bold rounded-full uppercase tracking-wide">
                Recommended
              </div>
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-xl bg-white flex items-center justify-center shrink-0 overflow-hidden">
                  <img 
                    src={instantTopupLogo} 
                    alt="Instant Topup" 
                    className="h-10 w-10 object-contain"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground group-hover:text-primary transition-colors">
                    Instant Topup
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Credit wallet instantly
                  </p>
                </div>
              </div>
            </button>

            <button
              onClick={() => handleSelectMethod("manual")}
              className="w-full p-4 rounded-xl border border-border bg-card hover:bg-accent/50 transition-colors text-left group"
            >
              <div className="flex items-center gap-3">
                <div className="h-12 w-12 rounded-xl bg-[#FFCC00]/15 flex items-center justify-center shrink-0">
                  <img 
                    src={mtnLogo} 
                    alt="MTN" 
                    className="h-8 w-8 object-contain"
                  />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-foreground group-hover:text-primary transition-colors">
                    Send and Claim
                  </p>
                  <p className="text-xs text-muted-foreground">
                    MTN Mobile Money
                  </p>
                </div>
              </div>
            </button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Topup Dialog */}
      <Dialog open={isTopupOpen} onOpenChange={(open) => !open && closeTopupDialog()}>
        <DialogContent className="wallet-topup-dialog">
          <DialogHeader className="wallet-topup-dialog-header text-left space-y-0">
            <DialogTitle className="text-lg font-extrabold text-[#233446]">
              {topupMethod === "auto" ? "Instant Topup" : "Fund Wallet"}
            </DialogTitle>
            <p className="text-sm text-[#697a8d] font-normal">
              {topupMethod === "auto"
                ? "Top up with Mobile Money and confirm the prompt on your phone."
                : manualTopupSubtitle}
            </p>
          </DialogHeader>

          {/* AUTO DEBIT CONTENT */}
          {topupMethod === "auto" && (
            <>
              {paymentStep === "form" && (
                <div className="space-y-4">
                  {/* Quick Amount Buttons */}
                  <div>
                    <Label className="text-xs uppercase tracking-wide text-muted-foreground mb-2 block">
                      Quick Select
                    </Label>
                    <div className="grid grid-cols-3 gap-2">
                      {quickAmounts.map((amount) => (
                        <Button
                          key={amount}
                          variant={topupAmount === String(amount) ? "default" : "outline"}
                          size="sm"
                          onClick={() => setTopupAmount(String(amount))}
                        >
                          GHS {amount}
                        </Button>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="amount">Amount (GHS)</Label>
                    <Input
                      id="amount"
                      type="number"
                      placeholder="0.00"
                      value={topupAmount}
                      onChange={(e) => setTopupAmount(e.target.value)}
                      className="text-lg h-12"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="momo">Mobile Money Number</Label>
                    <div className="relative">
                      <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                      <Input
                        id="momo"
                        type="tel"
                        placeholder="024XXXXXXXX"
                        value={momoNumber}
                        onChange={(e) => setMomoNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                        className="pl-10 h-12"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Network Provider</Label>
                    <Select value={selectedNetwork} onValueChange={(v) => setSelectedNetwork(v as NetworkType)}>
                      <SelectTrigger className="h-12">
                        <SelectValue placeholder="Select network" />
                      </SelectTrigger>
                      <SelectContent>
                        {NETWORKS.map((network) => (
                          <SelectItem key={network.value} value={network.value}>
                            {network.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <Button
                    className="w-full h-12"
                    onClick={handleStartPayment}
                    disabled={!topupAmount || !momoNumber}
                  >
                    Start Payment
                  </Button>
                </div>
              )}

              {paymentStep === "confirm" && (
                <div className="space-y-4">
                  <div className="bg-muted/50 rounded-xl p-4 space-y-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Amount</span>
                      <span className="font-semibold">GHS {topupAmount}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Mobile Number</span>
                      <span className="font-mono">{momoNumber}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Network</span>
                      <span className="font-medium">{selectedNetworkData?.label}</span>
                    </div>
                  </div>

                  <p className="text-sm text-muted-foreground text-center">
                    You will receive a MoMo prompt on <strong>{momoNumber}</strong>. Enter your PIN to approve.
                  </p>

                  <div className="flex gap-3">
                    <Button
                      variant="outline"
                      className="flex-1 h-12"
                      onClick={() => setPaymentStep("form")}
                    >
                      Back
                    </Button>
                    <Button
                      className="flex-1 h-12"
                      onClick={() => topupMutation.mutate()}
                      disabled={topupMutation.isPending}
                    >
                      {topupMutation.isPending ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin mr-2" />
                          Initiating...
                        </>
                      ) : (
                        "Confirm & Pay"
                      )}
                    </Button>
                  </div>
                </div>
              )}

              {paymentStep === "pending" && (
                <div className="space-y-4 text-center">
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

                  <div className="bg-muted/50 rounded-xl p-4">
                    <p className="text-xs text-muted-foreground">Reference</p>
                    <p className="font-mono text-sm">{pendingRef}</p>
                  </div>

                  <Button
                    className="w-full h-12"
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
                        <RefreshCw className="h-4 w-4 mr-2" />
                        Check Status Manually
                      </>
                    )}
                  </Button>

                  <Button
                    variant="ghost"
                    size="sm"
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
                      {quickAmounts.map((amount) => (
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
                        min={minimumTopup}
                        step="0.01"
                        placeholder={String(minimumTopup)}
                        value={topupAmount}
                        onChange={(e) => setTopupAmount(e.target.value)}
                      />
                    </div>
                    <small>Minimum topup amount is GHS {minimumTopup}.</small>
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
                      "Continue"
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

                  {pendingManualTopups?.find((t) => t.reference_code === manualReferenceCode)?.status !== "credited" && profile?.role === "agent" && (
                    <div className="wallet-topup-notice">
                      <Clock className="h-4 w-4 shrink-0" />
                      <div>
                        <strong>Top-up taking too long?</strong>
                        <p className="mb-2">
                          If your payment hasn&apos;t been credited after a few minutes, contact your admin for assistance.
                        </p>
                        <Button
                          size="sm"
                          onClick={openAdminWhatsApp}
                          disabled={!parentAdmin?.whatsapp_number}
                          className="gap-2 bg-[#25D366] hover:bg-[#128C7E] text-white"
                        >
                          <MessageCircle className="h-4 w-4" />
                          Contact Admin via WhatsApp
                        </Button>
                        {!parentAdmin?.whatsapp_number && (
                          <p className="mt-2 text-xs italic text-[#697a8d]">Admin WhatsApp not available</p>
                        )}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    className="wallet-topup-outline-btn w-full"
                    onClick={() => {
                      refetchPendingTopups();
                      queryClient.invalidateQueries({ queryKey: ["admin-wallet"] });
                      queryClient.invalidateQueries({ queryKey: ["admin-wallet-transactions"] });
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
