import React, { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { toast } from "@/hooks/use-toast";
import { sendSms } from "@/lib/sms";
import {
  Loader2,
  Smartphone,
  Copy,
  FileSpreadsheet,
  CreditCard,
  Wallet,
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  RotateCcw,
  ShoppingCart,
  Trash2,
} from "lucide-react";
import { BrandedHeader } from "@/components/layout/BrandedHeader";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { cn } from "@/lib/utils";

import {
  DataPlanWithNetwork,
  BulkOrder,
  CostBreakdown,
  MismatchWarning,
  NETWORK_TABS,
  detectNetwork,
  isNetworkCompatible,
} from "@/components/purchase";
import { PlanGrid } from "@/components/purchase/PlanGrid";
import { BulkTextProcessor, ExcelUploader } from "@/components/purchase/BulkProcessor";
import { CartSidebar } from "@/components/purchase/CartSidebar";
import { CartOrderItem } from "@/components/purchase/CartOrderItem";
import { OrderConfirmation, MismatchModal } from "@/components/purchase/OrderConfirmation";
import { useSuperAdminStock, isPlanOutOfStockBySuperAdmin } from "@/hooks/useSuperAdminStock";
import { normalizePhoneNumber } from "@/components/orders";
import { useEffectiveMtnPrices, useSundayPricingStatus } from "@/hooks/useEffectiveMtnPrice";
import ghanaFlag from "@/assets/ghana-flag.svg";

export default function Purchase() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();
  const PURCHASE_UI_STORAGE_KEY = "purchase-ui-state-v1";

  const [phoneNumber, setPhoneNumber] = useState("");
  const [selectedNetworkTab, setSelectedNetworkTab] = useState<string>(() => {
    if (typeof window === "undefined") return "mtn";
    return localStorage.getItem(PURCHASE_UI_STORAGE_KEY + "-network") || "mtn";
  });
  const [selectedNetwork, setSelectedNetwork] = useState<string>("");
  const [selectedPlan, setSelectedPlan] = useState<string>("");
  const [bulkText, setBulkText] = useState("");
  const [bulkOrders, setBulkOrders] = useState<BulkOrder[]>([]);
  const [activeTab, setActiveTab] = useState(() => {
    if (typeof window === "undefined") return "single";
    return localStorage.getItem(PURCHASE_UI_STORAGE_KEY + "-tab") || "single";
  });
  const [confirmState, setConfirmState] = useState<{
    open: boolean;
    type: "single" | "bulk" | null;
    amount: number;
    count?: number;
    warning?: string;
  }>({
    open: false,
    type: null,
    amount: 0,
    count: 0,
    warning: undefined,
  });
  const [pendingOrders, setPendingOrders] = useState<BulkOrder[]>([]);
  const [mismatchWarnings, setMismatchWarnings] = useState<MismatchWarning[]>([]);
  const [mismatchModalOpen, setMismatchModalOpen] = useState(false);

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

  const { data: networks } = useQuery({
    queryKey: ["active-networks"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("networks")
        .select("*")
        .eq("is_active", true);
      if (error) throw error;
      return data;
    },
  });

  const { data: allDataPlans } = useQuery({
    queryKey: ["all-data-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plans")
        .select("*, networks(*)")
        .eq("is_active", true)
        .order("size_gb", { ascending: true });
      if (error) throw error;
      return data as DataPlanWithNetwork[];
    },
  });

  const getNetworkIdFromTab = useCallback(
    (tabId: string) => {
      const lower = tabId.toLowerCase();
      return networks?.find((n) => {
        const name = n.name.toLowerCase();
        if (lower === "mtn") return name.includes("mtn");
        if (lower === "telecel") return name.includes("telecel");
        if (lower === "ishare") return name.includes("ishare") || name.includes("i-share");
        if (lower === "bigtime") return name.includes("bigtime");
        return false;
      })?.id;
    },
    [networks]
  );

  const handleNetworkTabChange = (tabId: string) => {
    setSelectedNetworkTab(tabId);
    const networkId = getNetworkIdFromTab(tabId);
    if (networkId) {
      setSelectedNetwork(networkId);
    }
    setSelectedPlan("");
  };

  useEffect(() => {
    if (!selectedNetwork && networks && selectedNetworkTab) {
      const networkId = getNetworkIdFromTab(selectedNetworkTab);
      if (networkId) setSelectedNetwork(networkId);
    }
  }, [networks, selectedNetwork, selectedNetworkTab, getNetworkIdFromTab]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem(PURCHASE_UI_STORAGE_KEY + "-network", selectedNetworkTab);
  }, [selectedNetworkTab]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    localStorage.setItem(PURCHASE_UI_STORAGE_KEY + "-tab", activeTab);
  }, [activeTab]);

  const { data: dataPlans } = useQuery({
    queryKey: ["data-plans", selectedNetwork],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plans")
        .select("*, networks(*)")
        .eq("network_id", selectedNetwork)
        .eq("is_active", true)
        .order("size_gb", { ascending: true });
      if (error) throw error;
      return data as DataPlanWithNetwork[];
    },
    enabled: !!selectedNetwork,
  });

  const effectiveTier = profile?.pricing_tier || "customer";
  
  // Fetch Super Admin stock status - this overrides local stock settings
  const { data: superAdminStock } = useSuperAdminStock(effectiveTier);

  const { data: tierPricing } = useQuery({
    queryKey: ["tier-pricing", profile?.pricing_tier],
    queryFn: async () => {
      const tier = profile?.pricing_tier || "customer";
      const { data, error } = await supabase
        .from("data_plan_tier_pricing")
        .select("*")
        .eq("pricing_tier", tier);
      if (error) throw error;
      return data;
    },
    enabled: !!profile,
  });
  
  // Check if a plan is out of stock (Super Admin override takes precedence)
  const isPlanOutOfStock = useCallback((planId: string) => {
    return isPlanOutOfStockBySuperAdmin(superAdminStock, planId, effectiveTier);
  }, [superAdminStock, effectiveTier]);
  
  // Check if selected plan is out of stock
  const isSelectedPlanOutOfStock = useMemo(() => {
    if (!selectedPlan) return false;
    return isPlanOutOfStock(selectedPlan);
  }, [selectedPlan, isPlanOutOfStock]);
  
  // Filter out plans that are out of stock at Super Admin level
  const availableDataPlans = useMemo(() => {
    if (!dataPlans) return [];
    return dataPlans.filter((plan) => !isPlanOutOfStock(plan.id));
  }, [dataPlans, isPlanOutOfStock]);

  // Check if Sunday pricing is active
  const { data: isSundayPricingActive } = useSundayPricingStatus();

  // Get effective MTN prices when Sunday pricing might be active
  const isMtnNetworkSelected = useMemo(() => {
    const network = networks?.find((n) => n.id === selectedNetwork);
    return network?.name?.toLowerCase().includes("mtn") ?? false;
  }, [networks, selectedNetwork]);

  const mtnPlanIds = useMemo(() => {
    if (!isMtnNetworkSelected || !dataPlans) return [];
    return dataPlans.map((p) => p.id);
  }, [isMtnNetworkSelected, dataPlans]);

  const { data: effectiveMtnPrices } = useEffectiveMtnPrices(
    mtnPlanIds,
    profile?.pricing_tier || "customer",
    isMtnNetworkSelected
  );

  const getPrice = useCallback(
    (planId: string) => {
      const plan = allDataPlans?.find((p) => p.id === planId);
      const isMtnPlan = plan?.networks?.name?.toLowerCase().includes("mtn");
      
      // Use effective MTN prices (includes Sunday pricing)
      if (isMtnPlan && effectiveMtnPrices && effectiveMtnPrices[planId] !== undefined) {
        return effectiveMtnPrices[planId];
      }

      // Use tier pricing
      if (tierPricing) {
        const pricing = tierPricing.find((p) => p.plan_id === planId);
        if (pricing) return Number(pricing.price);
      }
      
      return plan?.base_price ?? 0;
    },
    [tierPricing, allDataPlans, effectiveMtnPrices]
  );

  interface WalletRpcResult {
    success: boolean;
    error?: string;
    new_balance?: number;
    transaction_id?: string;
    available?: number;
  }

  // Check if phone number has pending/processing order (only recent orders - last 5 minutes)
  // This prevents blocking on old stuck orders while still preventing rapid duplicate submissions
  const checkPendingOrder = async (phoneNumber: string): Promise<string | null> => {
    const pendingStatuses = ['pending', 'processing', 'initiated', 'in_progress'] as const;
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    
    const { data, error } = await supabase
      .from("transactions")
      .select("id, status, phone_number, created_at")
      .eq("phone_number", phoneNumber)
      .eq("type", "purchase")
      .in("status", pendingStatuses)
      .gte("created_at", fiveMinutesAgo)
      .order("created_at", { ascending: false })
      .limit(1);
    
    if (error || !data || data.length === 0) return null;
    return data[0].status;
  };

  // Check multiple phone numbers for pending orders (only recent - last 5 minutes)
  const checkPendingOrdersBatch = async (phoneNumbers: string[]): Promise<Map<string, string>> => {
    const pendingStatuses = ['pending', 'processing', 'initiated', 'in_progress'] as const;
    const uniquePhones = [...new Set(phoneNumbers)];
    const pendingMap = new Map<string, string>();
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    
    const { data, error } = await supabase
      .from("transactions")
      .select("id, status, phone_number, created_at")
      .in("phone_number", uniquePhones)
      .eq("type", "purchase")
      .in("status", pendingStatuses)
      .gte("created_at", fiveMinutesAgo);
    
    if (error || !data) return pendingMap;
    
    data.forEach((tx) => {
      if (!pendingMap.has(tx.phone_number)) {
        pendingMap.set(tx.phone_number, tx.status);
      }
    });
    
    return pendingMap;
  };

  const purchaseMutation = useMutation({
    mutationFn: async () => {
      // Normalize phone number first
      const normalizedPhone = normalizePhoneNumber(phoneNumber);
      
      // Check for pending order with same phone number
      const pendingStatus = await checkPendingOrder(normalizedPhone);
      if (pendingStatus) {
        throw new Error(`This phone number already has an order that is ${pendingStatus}. Please wait for it to complete before placing a new order.`);
      }

      const plan = dataPlans?.find((p) => p.id === selectedPlan);
      const reference = `Purchase-${Date.now()}`;
      
      // Use secure_purchase RPC which validates price SERVER-SIDE
      // This eliminates client-side price manipulation and race conditions
      const { data, error } = await supabase.rpc("secure_purchase", {
        p_user_id: user?.id,
        p_plan_id: selectedPlan,
        p_phone_number: normalizedPhone,
        p_reference: reference,
        p_description: `${plan?.size_gb}GB data bundle purchase`,
        p_source: 'web',
        p_initiated_by: user?.id,
      });

      if (error) throw error;

      const result = data as unknown as WalletRpcResult & { amount_charged?: number };
      if (!result?.success) {
        throw new Error(result?.error || "Transaction failed");
      }

      // Get the actual price charged by server for display
      const actualPrice = result.amount_charged ?? getPrice(selectedPlan);

      return { plan, price: actualPrice, reference };
    },
    onSuccess: ({ plan, price }) => {
      toast({
        title: "Purchase Successful!",
        description: `${plan?.size_gb}GB data sent to ${phoneNumber} for GHS ${Number(
          price
        ).toLocaleString()}`,
      });
      queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
      queryClient.invalidateQueries({ queryKey: ["my-transactions"] });
      setPhoneNumber("");
      setSelectedPlan("");
    },
    onError: (error) => {
      toast({
        title: "Purchase Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const bulkPurchaseMutation = useMutation({
    mutationFn: async (orders: BulkOrder[]) => {
      // Pre-check balance (server will validate actual prices)
      const estimatedCost = orders.reduce((sum, o) => sum + o.price, 0);

      if (profile?.role !== "super_admin" && (!wallet || Number(wallet.balance) < estimatedCost)) {
        throw new Error("Insufficient balance for bulk purchase");
      }

      // Normalize all phone numbers before checking for pending orders
      const phoneNumbers = orders.map((o) => normalizePhoneNumber(o.phoneNumber));
      const pendingOrders = await checkPendingOrdersBatch(phoneNumbers);
      
      if (pendingOrders.size > 0) {
        const pendingPhones = Array.from(pendingOrders.entries())
          .map(([phone, status]) => `${phone} (${status})`)
          .join(", ");
        throw new Error(`The following phone numbers have pending orders: ${pendingPhones}. Please wait for them to complete.`);
      }

      let totalActualCost = 0;

      for (const order of orders) {
        const reference = `Bulk-${order.id}`;
        const plan = allDataPlans?.find((p) => p.id === order.planId);
        
        // Normalize phone number to always start with 0
        const normalizedPhone = normalizePhoneNumber(order.phoneNumber);
        
        // Use secure_purchase RPC which validates price SERVER-SIDE
        const { data, error } = await supabase.rpc("secure_purchase", {
          p_user_id: user?.id,
          p_plan_id: order.planId,
          p_phone_number: normalizedPhone,
          p_reference: reference,
          p_description: `${plan?.size_gb || 'Data'}GB data bundle purchase`,
          p_source: 'web',
          p_initiated_by: user?.id,
        });

        if (error) throw error;

        const result = data as unknown as WalletRpcResult & { amount_charged?: number };
        if (!result?.success) {
          throw new Error(
            result?.error || `Failed to process order for ${order.phoneNumber}`
          );
        }

        // Track actual cost charged by server
        totalActualCost += result.amount_charged ?? order.price;
      }

      return { count: orders.length, totalCost: totalActualCost };
    },
    onSuccess: ({ count, totalCost }) => {
      toast({
        title: "Bulk Purchase Successful!",
        description: `${count} orders processed for GHS ${totalCost.toLocaleString()}`,
      });
      queryClient.invalidateQueries({ queryKey: ["my-wallet"] });
      queryClient.invalidateQueries({ queryKey: ["my-transactions"] });
      setBulkOrders([]);
      setBulkText("");

      // Commission is now calculated server-side via secure_purchase RPC
      // and credited automatically via database trigger
    },
    onError: (error) => {
      toast({
        title: "Bulk Purchase Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const removeOrder = (id: string) => {
    setBulkOrders((prev) => prev.filter((o) => o.id !== id));
  };

  const clearAllOrders = () => {
    setBulkOrders([]);
    setBulkText("");
  };

  const validOrders = bulkOrders.filter((o) => o.status === "valid");
  const totalCartPrice = validOrders.reduce((sum, o) => sum + o.price, 0);

  const singleCost: CostBreakdown = useMemo(() => {
    const plan = dataPlans?.find((p) => p.id === selectedPlan);
    const price = plan ? Number(getPrice(plan.id)) : 0;
    return { price, fee: 0, total: price };
  }, [dataPlans, selectedPlan, getPrice]);

  const singlePaymentRef = useRef<HTMLDivElement>(null);
  const bulkCartRef = useRef<HTMLElement>(null);

  const scrollToElement = useCallback((el: HTMLElement | null) => {
    if (!el) return;
    requestAnimationFrame(() => {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, []);

  const scrollToBulkCart = useCallback(() => {
    scrollToElement(bulkCartRef.current);
  }, [scrollToElement]);

  const handlePlanSelect = useCallback(
    (planId: string) => {
      setSelectedPlan(planId);
      if (phoneNumber.length === 10) {
        window.setTimeout(() => scrollToElement(singlePaymentRef.current), 120);
      }
    },
    [phoneNumber, scrollToElement],
  );

  const handleOrdersAdd = useCallback(
    (orders: BulkOrder[]) => {
      if (orders.length === 0) return;
      setBulkOrders((prev) => [...prev, ...orders]);
      window.setTimeout(scrollToBulkCart, 150);
    },
    [scrollToBulkCart],
  );

  const handleMismatchWarning = (warnings: MismatchWarning[], orders: BulkOrder[]) => {
    setPendingOrders(orders);
    setMismatchWarnings(warnings);
    setMismatchModalOpen(true);
  };

  const handleSinglePurchaseClick = () => {
    if (!selectedPlan || !selectedNetwork) return;
    if (phoneNumber.length !== 10) {
      toast({
        title: "Invalid number",
        description: "Phone number must be 10 digits.",
        variant: "destructive",
      });
      return;
    }
    const detectedNetwork = detectNetwork(phoneNumber);
    const selectedNetworkName = networks
      ?.find((n) => n.id === selectedNetwork)
      ?.name?.toLowerCase();
    const warning =
      detectedNetwork &&
      !isNetworkCompatible(detectedNetwork, selectedNetworkTab, selectedNetworkName)
        ? `This number looks like ${detectedNetwork.toUpperCase()}, but you selected ${(
            selectedNetworkName || selectedNetworkTab
          ).toUpperCase()}. If it's a ported number, you can proceed.`
        : undefined;
    setConfirmState({
      open: true,
      type: "single",
      amount: singleCost.total,
      count: 1,
      warning,
    });
  };

  const handleBulkCheckout = () => {
    if (validOrders.length === 0) return;
    const mismatched = validOrders.some((o) => {
      const detected = detectNetwork(o.phoneNumber);
      const netName = networks?.find((n) => n.id === o.networkId)?.name?.toLowerCase();
      return detected && !isNetworkCompatible(detected, selectedNetworkTab, netName);
    });
    const warning = mismatched
      ? "Some numbers look like a different network. If they are ported numbers, you can proceed."
      : undefined;
    setConfirmState({
      open: true,
      type: "bulk",
      amount: totalCartPrice,
      count: validOrders.length,
      warning,
    });
  };

  const selectedPlanData = dataPlans?.find((p) => p.id === selectedPlan);
  const selectedNetworkData = useMemo(
    () => NETWORK_TABS.find((n) => n.id === selectedNetworkTab),
    [selectedNetworkTab],
  );

  const getNetworkMinPriceLabel = useCallback(
    (networkTabId: string) => {
      const networkId = getNetworkIdFromTab(networkTabId);
      if (!allDataPlans) return "Loading prices...";
      if (!networkId) return "Unavailable";
      const plans = allDataPlans.filter((p) => p.network_id === networkId);
      if (!plans.length) return "Unavailable";
      const min = Math.min(...plans.map((p) => Number(getPrice(p.id))));
      return `from GHS ${min.toFixed(2)}`;
    },
    [allDataPlans, getNetworkIdFromTab, getPrice],
  );

  const resetSingleForm = () => {
    setPhoneNumber("");
    setSelectedPlan("");
    setActiveTab("single");
  };

  const recipientValid = phoneNumber.length === 10;
  const packageSelected = Boolean(selectedPlanData);
  const readyToConfirm = Boolean(selectedNetwork && recipientValid && packageSelected);

  const phoneDisplay = useMemo(() => {
    if (!phoneNumber) return "—";
    if (phoneNumber.length < 10) return `0${phoneNumber.slice(1)}`;
    return phoneNumber;
  }, [phoneNumber]);

  return (
    <>
      <div className="purchase-sneat-page w-full min-w-0 space-y-4 animate-fade-in">
        <BrandedHeader className="mb-2" />

        <div className="rounded-xl border border-[#e6e9ef] bg-white p-4 shadow-sm">
          <div className="inline-flex items-center gap-3 rounded-lg border border-[#edf0f5] bg-white px-3 py-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eef0ff]">
              <Wallet className="h-4 w-4 text-[#f97316]" />
            </div>
            <div>
              <p className="text-xs font-semibold text-slate-500">Wallet balance</p>
              <p className="purchase-wallet-amount text-2xl font-bold text-slate-800">
                GHS {Number(wallet?.balance ?? 0).toFixed(2)}
              </p>
            </div>
          </div>
        </div>

        <div
          className="purchase-progress-sticky sticky top-0 z-30 -mx-1 px-1 py-1.5 sm:mx-0 sm:px-0 sm:py-0"
          aria-label="Purchase progress"
        >
          <div className="rounded-xl border border-[#e6e9ef] bg-white/95 px-2 py-2.5 shadow-sm backdrop-blur-md dark:border-border dark:bg-card/95 sm:px-3">
            <div className="grid grid-cols-4 gap-1 sm:gap-2">
              {[
                { key: "network", label: "Network", done: Boolean(selectedNetwork) },
                { key: "recipient", label: "Recipient", done: recipientValid },
                { key: "package", label: "Package", done: packageSelected },
                { key: "confirm", label: "Confirm", done: readyToConfirm },
              ].map((step, index) => (
                <div
                  key={step.key}
                  className="flex flex-col items-center gap-1 text-center"
                >
                  <span
                    className={cn(
                      "inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold",
                      step.done
                        ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-400"
                        : "bg-slate-100 text-slate-500 dark:bg-muted dark:text-muted-foreground",
                    )}
                  >
                    {index + 1}
                  </span>
                  <span
                    className={cn(
                      "w-full text-[10px] font-semibold leading-snug whitespace-normal break-words sm:text-[11px]",
                      step.done ? "text-emerald-700 dark:text-emerald-400" : "text-slate-500 dark:text-muted-foreground",
                    )}
                  >
                    {step.label}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-[#e6e9ef] bg-white p-4 shadow-sm">
          <div className="mb-4 flex items-center gap-2">
            <div className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-[#eef0ff] text-xs font-bold text-[#f97316]">
              01
            </div>
            <h2 className="purchase-section-title text-lg font-semibold text-slate-800">Select network</h2>
          </div>

          <div className="space-y-3">
            {NETWORK_TABS.map((network) => {
              const isActiveNetwork = selectedNetworkTab === network.id;
              const networkMinLabel = getNetworkMinPriceLabel(network.id);
              const networkHint =
                network.id === "mtn"
                  ? "Best value"
                  : network.id === "telecel"
                    ? "Available"
                    : network.id === "ishare"
                      ? "Share bundle"
                      : "Bulk ready";

              return (
                <div key={network.id} className="rounded-xl border border-[#e6e9ef] bg-white overflow-hidden">
                  <button
                    type="button"
                    onClick={() => handleNetworkTabChange(network.id)}
                    className={cn(
                      "flex w-full items-center justify-between px-3 py-3 text-left transition-colors",
                      isActiveNetwork && "border-b border-[#edf0f5]",
                    )}
                  >
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 items-center justify-center rounded-md bg-slate-50">
                        <img src={network.icon} alt={network.name} className="h-6 w-6 object-contain" />
                      </div>
                      <div>
                        <p className="purchase-card-title text-base font-semibold text-slate-800">
                          {network.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {networkHint} - {networkMinLabel}
                        </p>
                      </div>
                    </div>
                    {isActiveNetwork ? (
                      <ChevronDown className="h-5 w-5 text-slate-500" />
                    ) : (
                      <ChevronRight className="h-5 w-5 text-slate-500" />
                    )}
                  </button>

                  {isActiveNetwork && (
                    <div className="space-y-3 p-3">
                      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
                        <TabsList className="grid w-full grid-cols-3 rounded-lg border border-[#e6e9ef] bg-[#f8f9fb] p-1 h-auto">
                          <TabsTrigger value="single" className="text-xs py-1.5 rounded-md data-[state=active]:bg-white data-[state=active]:text-[#f97316] data-[state=active]:shadow-sm">
                            <Smartphone className="h-3.5 w-3.5 mr-1" />
                            Single
                          </TabsTrigger>
                          <TabsTrigger value="bulk" className="text-xs py-1.5 rounded-md data-[state=active]:bg-white data-[state=active]:text-[#f97316] data-[state=active]:shadow-sm">
                            <Copy className="h-3.5 w-3.5 mr-1" />
                            Bulk
                          </TabsTrigger>
                          <TabsTrigger value="excel" className="text-xs py-1.5 rounded-md data-[state=active]:bg-white data-[state=active]:text-[#f97316] data-[state=active]:shadow-sm">
                            <FileSpreadsheet className="h-3.5 w-3.5 mr-1" />
                            Excel
                          </TabsTrigger>
                        </TabsList>

                        <TabsContent value="single" className="space-y-3 mt-3">
                          <div className="space-y-2">
                            <Label className="text-[10px] font-semibold uppercase text-slate-500 tracking-wide">
                              Recipient Number
                            </Label>
                            <div className="flex overflow-hidden rounded-lg border border-[#e6e9ef] bg-white">
                              <div className="flex shrink-0 items-center gap-1.5 border-r border-[#e6e9ef] bg-[#f8f9fb] px-2.5 sm:px-3">
                                <img
                                  src={ghanaFlag}
                                  alt=""
                                  className="h-4 w-6 rounded-sm object-contain"
                                  aria-hidden
                                />
                                <span className="text-sm font-semibold text-slate-600">+233</span>
                              </div>
                              <Input
                                type="tel"
                                placeholder="24 000 0000"
                                value={phoneNumber.startsWith("0") ? phoneNumber.slice(1) : phoneNumber}
                                className="h-11 border-0 rounded-none focus-visible:ring-0 text-base font-medium"
                                onPaste={(e) => {
                                  e.preventDefault();
                                  const text = e.clipboardData.getData("text");
                                  const cleaned = text.replace(/\D/g, "");
                                  const normalized = cleaned.startsWith("233")
                                    ? "0" + cleaned.substring(3)
                                    : cleaned.startsWith("0")
                                      ? cleaned
                                      : `0${cleaned}`;
                                  setPhoneNumber(normalized.substring(0, 10));
                                }}
                                onChange={(e) => {
                                  const cleaned = e.target.value.replace(/\D/g, "");
                                  const normalized = cleaned.startsWith("0") ? cleaned : `0${cleaned}`;
                                  setPhoneNumber(normalized.substring(0, 10));
                                }}
                              />
                            </div>
                            <p className={cn("text-xs", recipientValid ? "text-emerald-600" : "text-slate-500")}>
                              {phoneNumber.length === 0
                                ? "Enter a valid 10-digit Ghana number."
                                : recipientValid
                                  ? "Number looks good."
                                  : `${10 - phoneNumber.length} digit(s) remaining.`}
                            </p>
                          </div>

                          <div className="space-y-2">
                            <div className="flex items-center justify-between">
                              <Label className="text-[10px] font-semibold uppercase text-slate-500 tracking-wide">
                                Choose Data Package
                              </Label>
                              <span className="text-[11px] text-slate-500 font-medium">{selectedNetworkData?.name} packages</span>
                            </div>
                            {!tierPricing ? (
                              <div className="flex items-center justify-center py-6">
                                <Loader2 className="h-5 w-5 animate-spin text-[#f97316]" />
                                <span className="ml-2 text-sm text-slate-500">Loading your prices...</span>
                              </div>
                            ) : (
                              <PlanGrid
                                dataPlans={availableDataPlans}
                                networks={networks}
                                selectedPlan={selectedPlan}
                                selectedNetwork={selectedNetwork}
                                selectedNetworkTab={selectedNetworkTab}
                                getPrice={getPrice}
                                onPlanSelect={handlePlanSelect}
                              />
                            )}
                          </div>

                          {isSelectedPlanOutOfStock && (
                            <Alert variant="destructive">
                              <AlertTriangle className="h-4 w-4" />
                              <AlertDescription>
                                This package is currently out of stock. Please select another.
                              </AlertDescription>
                            </Alert>
                          )}

                          <div className="rounded-lg border border-[#e6e9ef] bg-[#f8f9fb] p-3">
                            <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500 mb-2">
                              Order Snapshot
                            </p>
                            <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                              <span className="text-slate-500">Network</span>
                              <span className="text-right font-semibold text-slate-700">
                                {selectedNetworkData?.name || "—"}
                              </span>
                              <span className="text-slate-500">Recipient</span>
                              <span className="text-right font-semibold text-slate-700">
                                {phoneDisplay}
                              </span>
                              <span className="text-slate-500">Package</span>
                              <span className="text-right font-semibold text-slate-700">
                                {selectedPlanData ? `${selectedPlanData.size_gb} GB` : "—"}
                              </span>
                              <span className="text-slate-500">Amount</span>
                              <span className="text-right font-bold text-[#f97316]">
                                GHS {singleCost.total.toFixed(2)}
                              </span>
                            </div>
                          </div>

                          <div ref={singlePaymentRef} className="scroll-mt-24">
                            <Button
                              className="w-full h-11 rounded-lg bg-[#f97316] hover:bg-[#5b5df0] text-white font-semibold"
                              disabled={
                                !selectedNetwork ||
                                !selectedPlan ||
                                !phoneNumber ||
                                isSelectedPlanOutOfStock ||
                                purchaseMutation.isPending
                              }
                              onClick={handleSinglePurchaseClick}
                            >
                              {purchaseMutation.isPending ? (
                                <>
                                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                                  Processing...
                                </>
                              ) : (
                                <>
                                  <CreditCard className="h-4 w-4 mr-2" />
                                  Make Payment
                                </>
                              )}
                            </Button>
                          </div>

                          <Button
                            variant="outline"
                            className="w-full h-10 rounded-lg border-[#d8dee8] text-slate-500"
                            onClick={resetSingleForm}
                          >
                            <RotateCcw className="h-4 w-4 mr-2" />
                            Reset
                          </Button>
                        </TabsContent>

                        <TabsContent value="bulk" className="mt-3">
                          <BulkTextProcessor
                            bulkText={bulkText}
                            onBulkTextChange={setBulkText}
                            selectedNetwork={selectedNetwork}
                            selectedNetworkTab={selectedNetworkTab}
                            networks={networks}
                            allDataPlans={allDataPlans}
                            validOrdersCount={validOrders.length}
                            getPrice={getPrice}
                            onOrdersAdd={handleOrdersAdd}
                            onMismatchWarning={handleMismatchWarning}
                          />
                        </TabsContent>

                        <TabsContent value="excel" className="mt-3">
                          <ExcelUploader
                            selectedNetwork={selectedNetwork}
                            selectedNetworkTab={selectedNetworkTab}
                            networks={networks}
                            allDataPlans={allDataPlans}
                            validOrdersCount={validOrders.length}
                            getPrice={getPrice}
                            onOrdersAdd={handleOrdersAdd}
                            onMismatchWarning={handleMismatchWarning}
                          />
                        </TabsContent>
                      </Tabs>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        <section
          ref={bulkCartRef}
          aria-label="Bulk order cart"
          className="scroll-mt-4 space-y-4 lg:space-y-0"
        >
        <div className="lg:hidden rounded-xl border border-[#e6e9ef] bg-white dark:bg-card p-4 shadow-sm">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-4 w-4 text-slate-700" />
              <h3 className="purchase-subsection-title text-sm font-semibold text-slate-800">Bulk order preview</h3>
            </div>
            {bulkOrders.length > 0 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-8 px-2 text-destructive hover:text-destructive"
                onClick={clearAllOrders}
              >
                <Trash2 className="h-4 w-4 mr-1" />
                Clear
              </Button>
            )}
          </div>

          {bulkOrders.length === 0 ? (
            <div className="rounded-lg border border-dashed border-[#d8dee8] bg-[#f8f9fb] px-3 py-4 text-xs text-slate-500 text-center">
              No bulk orders yet. Add items from Bulk or Excel mode.
            </div>
          ) : (
            <div className="space-y-2 max-h-56 overflow-auto pr-1">
              {bulkOrders.map((order) => (
                <CartOrderItem
                  key={order.id}
                  order={order}
                  allDataPlans={allDataPlans}
                  networks={networks}
                  onRemove={removeOrder}
                  compact
                />
              ))}
            </div>
          )}

          <div className="mt-3 rounded-lg border border-[#e6e9ef] bg-[#f8f9fb] px-3 py-2">
            <div className="flex items-center justify-between text-xs mb-2">
              <span className="text-slate-500">Valid items</span>
              <span className="font-semibold text-slate-800">{validOrders.length}</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600 font-medium">Total</span>
              <span className="font-bold text-slate-800">GHS {totalCartPrice.toFixed(2)}</span>
            </div>
          </div>

          <Button
            type="button"
            className="mt-3 w-full h-11 rounded-lg bg-[#f97316] hover:bg-[#5b5df0] text-white font-semibold"
            disabled={validOrders.length === 0 || bulkPurchaseMutation.isPending}
            onClick={handleBulkCheckout}
          >
            {bulkPurchaseMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Processing...
              </>
            ) : (
              <>
                <CreditCard className="h-4 w-4 mr-2" />
                Make Payment
              </>
            )}
          </Button>
        </div>

        <div className="hidden lg:block">
          <CartSidebar
            bulkOrders={bulkOrders}
            validOrders={validOrders}
            allDataPlans={allDataPlans}
            networks={networks}
            totalCartPrice={totalCartPrice}
            isProcessing={bulkPurchaseMutation.isPending}
            onRemoveOrder={removeOrder}
            onClearAll={clearAllOrders}
            onCheckout={handleBulkCheckout}
          />
        </div>
        </section>
      </div>

      <MismatchModal
        open={mismatchModalOpen}
        onOpenChange={setMismatchModalOpen}
        warnings={mismatchWarnings}
        pendingOrders={pendingOrders}
        onCancel={() => {
          setMismatchModalOpen(false);
          setPendingOrders([]);
          setMismatchWarnings([]);
        }}
        onProceed={() => {
          setBulkOrders((prev) => [...prev, ...pendingOrders]);
          setPendingOrders([]);
          setMismatchWarnings([]);
          setMismatchModalOpen(false);
          setBulkText("");
          window.setTimeout(scrollToBulkCart, 150);
        }}
      />

      <OrderConfirmation
        confirmState={confirmState}
        onConfirmStateChange={setConfirmState}
        onConfirmSingle={() => purchaseMutation.mutate()}
        onConfirmBulk={() => bulkPurchaseMutation.mutate(validOrders)}
        walletBalance={Number(wallet?.balance ?? 0)}
        summaryLabel={
          confirmState.type === "single" && selectedPlanData
            ? `${selectedNetworkData?.name || "Data"} Data ${selectedPlanData.size_gb}GB`
            : confirmState.type === "bulk"
              ? `Bulk Purchase (${confirmState.count || 0})`
              : "Data Purchase"
        }
      />
    </>
  );
}
