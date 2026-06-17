import { useState, useEffect, useCallback } from "react";
import { getStorefrontUrl } from "@/lib/storefrontUrl";
import { useParams } from "react-router-dom";
import "@/styles/quick-storefront.css";
import "@/styles/quick-storefront-night.css";
import { useStorefrontNightMode } from "@/hooks/useStorefrontNightMode";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  openWhatsAppChat,
  openWhatsAppCommunityLink,
} from "@/lib/phoneNumber";
import {
  HelpCircle,
  History,
  Loader2,
  AlertCircle,
  MessageCircle,
  Share2,
  ShoppingBag,
  ShoppingCart,
  Wifi,
  WifiOff,
  FileCheck,
  Moon,
  Sun,
} from "lucide-react";
import { OrderConfirmation } from "@/components/storefront/OrderConfirmation";
import Lottie from "lottie-react";
import sunAnimation from "@/assets/sun.json";
import moonAnimation from "@/assets/moon.json";
import { useSuperAdminStock, isPlanOutOfStockBySuperAdmin, useSuperAdminAfaStock, isAfaOutOfStockBySuperAdmin } from "@/hooks/useSuperAdminStock";
import { QuickStoreOrdersTab } from "@/components/storefront/QuickStoreOrdersTab";
import { QuickStoreProductsTab } from "@/components/storefront/QuickStoreProductsTab";
import { QuickPurchaseDialog } from "@/components/storefront/QuickPurchaseDialog";
import {
  adjustBrightness,
  formatPriceRange,
  networkBrandKey,
  networkDisplayName,
  isDataBundleNetwork,
  type QuickStoreTab,
} from "@/components/storefront/quickStorefrontUtils";
import { getNetworkLogo } from "@/components/storefront/quickStorefrontNetwork";
import wassceLogo from "@/assets/wassce.png";
import beceLogo from "@/assets/bece.png";

interface OrderDetails {
  orderId: string;
  intentId?: string;
  reference: string;
  amount: number;
  customerPhone: string;
  items: Array<{ name: string; price: number }>;
  storeName: string;
  storeUsername?: string;
  storeLogoUrl?: string;
  storePrimaryColor?: string;
  networkName?: string;
  networkLogoUrl?: string;
  checkerPin?: string;
  checkerSerial?: string;
  examType?: string;
}

type PaymentStatus = "idle" | "polling" | "completed" | "failed" | "timeout" | "error";

const MAX_POLL_ATTEMPTS = 15; // 2.5 minutes (15 * 10s)
const POLL_INTERVAL = 10000; // 10 seconds

// Ghana phone prefix to network mapping
const PHONE_PREFIX_NETWORK: Record<string, string> = {
  '024': 'MTN', '054': 'MTN', '055': 'MTN', '053': 'MTN', '025': 'MTN', '059': 'MTN',
  '020': 'Telecel', '050': 'Telecel',
  '027': 'AirtelTigo', '026': 'AirtelTigo', '056': 'AirtelTigo', '057': 'AirtelTigo',
};

// AT Ishare, AT Bigtime, and AirtelTigo share the same prefixes — treat as one family
const AT_FAMILY = ['at', 'ishare', 'bigtime', 'airteltigo', 'tigo'];
const isAtFamily = (name: string | null | undefined): boolean => {
  if (!name) return false;
  const lower = name.toLowerCase();
  return AT_FAMILY.some(k => lower.includes(k));
};
const isNetworkMatch = (detected: string | null, selected: string | null): boolean => {
  if (!detected || !selected) return true;
  if (detected.toLowerCase() === selected.toLowerCase()) return true;
  // Both in AT family = compatible
  if (isAtFamily(detected) && isAtFamily(selected)) return true;
  return false;
};

// Detect network from Ghana phone number
const detectNetworkFromPhone = (phone: string): string | null => {
  const clean = phone.replace(/[\s-]/g, "");
  let normalized = clean;
  if (normalized.startsWith('233')) {
    normalized = '0' + normalized.substring(3);
  }
  if (normalized.startsWith('+233')) {
    normalized = '0' + normalized.substring(4);
  }
  if (normalized.length !== 10 || !normalized.startsWith('0')) return null;
  const prefix = normalized.substring(0, 3);
  return PHONE_PREFIX_NETWORK[prefix] || null;
};

// Validate Ghana 10-digit phone number
const validateGhanaPhone = (phone: string): { valid: boolean; normalized: string; error?: string } => {
  const clean = phone.replace(/[\s-]/g, "");
  let normalized = clean;
  
  // Handle +233 or 233 prefix
  if (normalized.startsWith('+233')) {
    normalized = '0' + normalized.substring(4);
  } else if (normalized.startsWith('233')) {
    normalized = '0' + normalized.substring(3);
  }
  
  // Must be exactly 10 digits starting with 0
  if (!/^0\d{9}$/.test(normalized)) {
    return { 
      valid: false, 
      normalized, 
      error: "Please enter a valid 10-digit Ghana phone number (e.g., 0241234567)" 
    };
  }
  
  // Check if it's a valid Ghana mobile prefix
  const prefix = normalized.substring(0, 3);
  const validPrefixes = ['020', '023', '024', '025', '026', '027', '028', '029', '050', '053', '054', '055', '056', '057', '059'];
  if (!validPrefixes.includes(prefix)) {
    return { 
      valid: false, 
      normalized, 
      error: "This doesn't appear to be a valid Ghana mobile number" 
    };
  }
  
  return { valid: true, normalized };
};

export default function PublicStorefront() {
  const { username } = useParams<{ username: string }>();
  const { isNightMode, toggleNightMode } = useStorefrontNightMode();

  const [activeTab, setActiveTab] = useState<QuickStoreTab>("bundles");
  const [quickPurchaseOpen, setQuickPurchaseOpen] = useState(false);
  const [quickPurchaseType, setQuickPurchaseType] = useState<"standard" | "afa" | "checker">("standard");
  const [checkerExamType, setCheckerExamType] = useState<"WASSCE" | "BECE" | null>(null);

  // Data Package Modal State
  const [selectedNetwork, setSelectedNetwork] = useState<string | null>(null);
  const [selectedPlan, setSelectedPlan] = useState<any>(null);
  const [beneficiaryPhone, setBeneficiaryPhone] = useState("");
  const [paymentPhone, setPaymentPhone] = useState("");
  const [dataStep, setDataStep] = useState<"network" | "plan" | "details" | "payment">("network");
  const [detectedNetwork, setDetectedNetwork] = useState<string | null>(null);
  const [phoneError, setPhoneError] = useState<string | null>(null);
  
  // AFA Modal State
  const [afaName, setAfaName] = useState("");
  const [afaPhone, setAfaPhone] = useState("");
  const [afaCardId, setAfaCardId] = useState("");
  const [afaFarmProduce, setAfaFarmProduce] = useState("");
  const [afaRegion, setAfaRegion] = useState("");
  const [afaCardType, setAfaCardType] = useState("");
  const [afaPaymentPhone, setAfaPaymentPhone] = useState("");
  const [afaStep, setAfaStep] = useState<"details" | "payment">("details");
  
  const [isProcessing, setIsProcessing] = useState(false);
  const [orderDetails, setOrderDetails] = useState<OrderDetails | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>("idle");
  const [pollCount, setPollCount] = useState(0);
  const [showSuccessModal, setShowSuccessModal] = useState(false);
  
  // OTP state for Paystack MTN mobile money
  const [requiresOtp, setRequiresOtp] = useState(false);
  const [otpValue, setOtpValue] = useState("");
  const [isSubmittingOtp, setIsSubmittingOtp] = useState(false);
  const [paymentPromptMessage, setPaymentPromptMessage] = useState<string | null>(null);

  // Fetch payment gateway settings (public read allowed by RLS whitelist)
  const { data: paymentSettings } = useQuery({
    queryKey: ["storefront-payment-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("key, value")
        .in("key", ["storefront_payment_gateway", "paystack_fee_percentage", "default_platform_name"]);
      if (error) throw error;
      const settings = Object.fromEntries((data || []).map(s => [s.key, s.value]));
      const platformName =
        typeof settings.default_platform_name === "string"
          ? settings.default_platform_name.replace(/^"|"$/g, "")
          : "Rexamart";
      return {
        gateway: (settings.storefront_payment_gateway as string) || "moolre",
        feePercentage: parseFloat(String(settings.paystack_fee_percentage || "0")) || 0,
        platformName: platformName || "Rexamart",
      };
    },
    staleTime: 5 * 60 * 1000, // Cache for 5 minutes
  });

  // Calculate fee for Paystack payments
  const isPaystack = paymentSettings?.gateway === "paystack";
  const feePercentage = isPaystack ? (paymentSettings?.feePercentage || 0) : 0;
  
  const calculateFee = (baseAmount: number) => {
    if (!isPaystack || feePercentage <= 0) return 0;
    return baseAmount * feePercentage / 100;
  };
  
  const calculateTotalWithFee = (baseAmount: number) => {
    return baseAmount + calculateFee(baseAmount);
  };

  const beginAwaitingPayment = (paymentResult: {
    requiresOtp?: boolean;
    message?: string;
    chargeStatus?: string;
  }) => {
    if (paymentResult.requiresOtp) {
      setRequiresOtp(true);
      setOtpValue("");
      setPaymentPromptMessage(null);
      toast({
        title: "OTP Required",
        description: paymentResult.message || "Please enter the OTP sent to your phone.",
      });
      return;
    }

    setRequiresOtp(false);
    setPaymentPromptMessage(
      paymentResult.message ||
        "Please complete the authorisation on your phone to approve this payment.",
    );
    setPaymentStatus("polling");
    setPollCount(0);
    toast({
      title:
        paymentResult.chargeStatus === "pay_offline"
          ? "Check your phone"
          : "Payment initiated",
      description:
        paymentResult.message ||
        "Please approve the payment on your mobile money device.",
    });
  };

  // Fetch agent profile using secure RPC (no direct table access)
  const normalizedUsername = username?.trim().toLowerCase() || "";

  const { data: agent, isLoading: loadingAgent, error: agentError } = useQuery({
    queryKey: ["public-storefront", normalizedUsername],
    queryFn: async () => {
      const { data, error } = await supabase
        .rpc("get_public_storefront_profile", { p_username: normalizedUsername })
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: normalizedUsername.length >= 3,
  });

  // Set favicon, page title, description, and OG meta tags for link previews
  useEffect(() => {
    const storeName = agent?.store_name;
    const storeDesc = agent?.store_description || `Shop at ${storeName || username}'s store`;
    const logoUrl = (agent as any)?.store_logo_url;
    const storeUrl = getStorefrontUrl(username);
    
    // Store original values
    const originalTitle = document.title;
    const originalDesc = document.querySelector('meta[name="description"]')?.getAttribute('content') || '';
    const existingLink = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
    const originalFavicon = existingLink?.href || "/favicon.ico";
    const originalOgTitle = document.querySelector('meta[property="og:title"]')?.getAttribute('content') || '';
    const originalOgDesc = document.querySelector('meta[property="og:description"]')?.getAttribute('content') || '';
    const originalOgImage = document.querySelector('meta[property="og:image"]')?.getAttribute('content') || '';
    const originalOgUrl = document.querySelector('meta[property="og:url"]')?.getAttribute('content') || '';
    const originalTwitterTitle = document.querySelector('meta[name="twitter:title"]')?.getAttribute('content') || '';
    const originalTwitterDesc = document.querySelector('meta[name="twitter:description"]')?.getAttribute('content') || '';
    const originalTwitterImage = document.querySelector('meta[name="twitter:image"]')?.getAttribute('content') || '';
    
    const updateMeta = (selector: string, attr: string, value: string) => {
      let element = document.querySelector(selector) as HTMLMetaElement | null;
      if (element) {
        element.setAttribute(attr, value);
      } else {
        element = document.createElement('meta');
        if (selector.includes('[property')) {
          const prop = selector.match(/property="([^"]+)"/)?.[1];
          if (prop) element.setAttribute('property', prop);
        } else if (selector.includes('[name')) {
          const name = selector.match(/name="([^"]+)"/)?.[1];
          if (name) element.setAttribute('name', name);
        }
        element.setAttribute(attr, value);
        document.head.appendChild(element);
      }
    };
    
    // Update page title
    if (storeName) {
      document.title = `${storeName} | ${paymentSettings?.platformName ?? "Rexamart"}`;
    }
    
    // Update meta description
    if (storeDesc) {
      updateMeta('meta[name="description"]', 'content', storeDesc);
    }
    
    // Update OG meta tags for link previews (WhatsApp, Facebook, etc.)
    if (storeName) {
      updateMeta('meta[property="og:title"]', 'content', storeName);
      updateMeta('meta[name="twitter:title"]', 'content', storeName);
    }
    if (storeDesc) {
      updateMeta('meta[property="og:description"]', 'content', storeDesc);
      updateMeta('meta[name="twitter:description"]', 'content', storeDesc);
    }
    if (logoUrl) {
      updateMeta('meta[property="og:image"]', 'content', logoUrl);
      updateMeta('meta[name="twitter:image"]', 'content', logoUrl);
    }
    updateMeta('meta[property="og:url"]', 'content', storeUrl);
    
    // Update favicon
    if (logoUrl) {
      if (existingLink) {
        existingLink.href = logoUrl;
      } else {
        const newLink = document.createElement("link");
        newLink.rel = "icon";
        newLink.href = logoUrl;
        document.head.appendChild(newLink);
      }
    }
    
    // Restore originals on unmount
    return () => {
      document.title = originalTitle;
      updateMeta('meta[name="description"]', 'content', originalDesc);
      updateMeta('meta[property="og:title"]', 'content', originalOgTitle);
      updateMeta('meta[property="og:description"]', 'content', originalOgDesc);
      updateMeta('meta[property="og:image"]', 'content', originalOgImage);
      updateMeta('meta[property="og:url"]', 'content', originalOgUrl);
      updateMeta('meta[name="twitter:title"]', 'content', originalTwitterTitle);
      updateMeta('meta[name="twitter:description"]', 'content', originalTwitterDesc);
      updateMeta('meta[name="twitter:image"]', 'content', originalTwitterImage);
      const link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
      if (link) {
        link.href = originalFavicon;
      }
    };
  }, [agent?.store_name, agent?.store_description, (agent as any)?.store_logo_url, username, paymentSettings?.platformName]);

  // Fetch data plans using secure RPC
  const { data: dataPlans } = useQuery({
    queryKey: ["storefront-plans", agent?.id],
    queryFn: async () => {
      // Cast to any to bypass type check until types are regenerated
      const { data, error } = await (supabase.rpc as any)("get_storefront_pricing", { p_agent_id: agent?.id });
      if (error) throw error;
      // Transform RPC response to match existing component structure
      return data?.map((item: any) => ({
        id: item.plan_id,
        plan_id: item.plan_id,
        price: item.price,
        is_active: item.is_active,
        data_plans: {
          id: item.plan_id,
          size_gb: item.size_gb,
          network_id: item.network_id,
          is_active: true,
          networks: {
            id: item.network_id,
            name: item.network_name,
            logo_url: item.network_logo_url,
            is_active: true
          }
        }
      }));
    },
    enabled: !!agent?.id,
  });

  // Fetch stock settings using secure RPC
  const { data: stockSettings } = useQuery({
    queryKey: ["storefront-stock", agent?.id],
    queryFn: async () => {
      // Cast to any to bypass type check until types are regenerated
      const { data, error } = await (supabase.rpc as any)("get_storefront_stock", { p_agent_id: agent?.id });
      if (error) throw error;
      return data;
    },
    enabled: !!agent?.id,
  });

  // Fetch Super Admin stock status - this overrides agent stock settings
  // For storefront, we use 'customer' tier as that's what end-customers see
  const { data: superAdminStock } = useSuperAdminStock("customer");
  const { data: superAdminAfaStock } = useSuperAdminAfaStock("customer");

  // Fetch AFA pricing using secure RPC (cast to bypass type check until types are regenerated)
  const { data: afaPricing } = useQuery({
    queryKey: ["storefront-afa", agent?.id],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_storefront_afa_pricing", { p_agent_id: agent?.id });
      if (error) throw error;
      // RPC returns an array, get first result
      return data && data.length > 0 ? data[0] : null;
    },
    enabled: !!agent?.id,
  });

  const { data: checkerPricing } = useQuery({
    queryKey: ["storefront-checker", agent?.id],
    queryFn: async () => {
      const { data, error } = await (supabase.rpc as any)("get_storefront_checker_pricing", { p_agent_id: agent?.id });
      if (error) throw error;
      return data && data.length > 0 ? data[0] : null;
    },
    enabled: !!agent?.id,
  });
  
  // Check if AFA is out of stock at Super Admin level
  const isAfaOutOfStock = isAfaOutOfStockBySuperAdmin(superAdminAfaStock, "customer");

  const showWassceChecker =
    checkerPricing?.is_wassce_active &&
    Number(checkerPricing.wassce_price) > 0;
  const showBeceChecker =
    checkerPricing?.is_bece_active &&
    Number(checkerPricing.bece_price) > 0;
  const wassceOutOfStock = !(Number(checkerPricing?.wassce_stock || 0) > 0);
  const beceOutOfStock = !(Number(checkerPricing?.bece_stock || 0) > 0);

  // Fetch store products
  const { data: storeProducts } = useQuery({
    queryKey: ["storefront-products", agent?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("store_products")
        .select("*")
        .eq("owner_id", agent?.id)
        .eq("is_active", true)
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false })
        .limit(12);
      if (error) throw error;
      return data;
    },
    enabled: !!agent?.id,
  });

  // Group plans by network - keep ALL plans but mark out-of-stock ones
  const plansByNetwork = dataPlans?.reduce((acc, item) => {
    const network = (item.data_plans as any)?.networks;
    if (!network || !network.is_active) return acc;
    
    const networkName = network.name?.trim() || network.name;
    if (!isDataBundleNetwork(networkName)) return acc;
    if (!acc[networkName]) {
      acc[networkName] = { network: { ...network, name: networkName }, plans: [], allPlans: [] };
    }
    
    // Check if this plan is out of stock at Super Admin level
    const planId = (item.data_plans as any)?.id;
    const isSuperAdminOutOfStock = isPlanOutOfStockBySuperAdmin(superAdminStock, planId, "customer");
    
    // Add to allPlans regardless of stock status (for display)
    acc[networkName].allPlans.push({ ...item, plan: item.data_plans, isSuperAdminOutOfStock });
    
    // Only add to purchasable plans if in stock
    if (!isSuperAdminOutOfStock) {
      acc[networkName].plans.push({ ...item, plan: item.data_plans });
    }
    
    return acc;
  }, {} as Record<string, { network: any; plans: any[]; allPlans: any[] }>);

  const isNetworkOutOfStock = (networkId: string) => {
    // Check agent's local stock setting
    const agentOutOfStock = stockSettings?.some((s) => s.network_id === networkId && s.is_out_of_stock);
    if (agentOutOfStock) return true;
    
    // Check if all plans for this network are out of stock at Super Admin level
    const networkPlans = dataPlans?.filter((p) => (p.data_plans as any)?.network_id === networkId);
    if (networkPlans && networkPlans.length > 0) {
      const allOutOfStock = networkPlans.every((p) => 
        isPlanOutOfStockBySuperAdmin(superAdminStock, (p.data_plans as any)?.id, "customer")
      );
      if (allOutOfStock) return true;
    }
    
    return false;
  };

  // Check if network has no prices set (no plans configured by agent)
  const hasNoPricesSet = (networkName: string) => {
    const networkData = plansByNetwork?.[networkName];
    return !networkData || networkData.allPlans.length === 0;
  };

  const openWhatsAppSupport = () => {
    if (!agent?.store_support_whatsapp) {
      toast({
        title: "WhatsApp unavailable",
        description: "This store has not set up WhatsApp support yet.",
        variant: "destructive",
      });
      return;
    }
    const opened = openWhatsAppChat(
      agent.store_support_whatsapp,
      "Hello! I need help with my order.",
    );
    if (!opened) {
      toast({
        title: "Invalid WhatsApp number",
        description: "The store WhatsApp number looks incorrect. Please contact the seller another way.",
        variant: "destructive",
      });
    }
  };

  const openWhatsAppCommunity = () => {
    if (agent?.whatsapp_community_link) {
      const opened = openWhatsAppCommunityLink(agent.whatsapp_community_link);
      if (!opened) {
        toast({
          title: "Invalid group link",
          description: "The WhatsApp community link is not valid. Try Chat on WhatsApp instead.",
          variant: "destructive",
        });
        openWhatsAppSupport();
      }
      return;
    }
    openWhatsAppSupport();
  };

  const resetDataModal = () => {
    setSelectedNetwork(null);
    setSelectedPlan(null);
    setBeneficiaryPhone("");
    setPaymentPhone("");
    setDataStep("network");
    setQuickPurchaseOpen(false);
    setOrderDetails(null);
    setPaymentError(null);
    setPaymentStatus("idle");
    setPollCount(0);
    setShowSuccessModal(false);
    setDetectedNetwork(null);
    setPhoneError(null);
    setRequiresOtp(false);
    setOtpValue("");
    setPaymentPromptMessage(null);
  };

  const resetAfaModal = () => {
    setAfaName("");
    setAfaPhone("");
    setAfaCardId("");
    setAfaFarmProduce("");
    setAfaRegion("");
    setAfaCardType("");
    setAfaPaymentPhone("");
    setAfaStep("details");
    setQuickPurchaseOpen(false);
    setOrderDetails(null);
    setPaymentError(null);
    setPaymentStatus("idle");
    setPollCount(0);
    setShowSuccessModal(false);
    setRequiresOtp(false);
    setOtpValue("");
    setPaymentPromptMessage(null);
  };

  const openQuickPurchase = (
    networkName: string,
    type: "standard" | "afa" | "checker",
    examType?: "WASSCE" | "BECE"
  ) => {
    setSelectedNetwork(networkName);
    setSelectedPlan(null);
    setQuickPurchaseType(type);
    setCheckerExamType(examType ?? null);
    setQuickPurchaseOpen(true);
    setOrderDetails(null);
    setPaymentError(null);
    setPaymentStatus("idle");
    setPollCount(0);
    setRequiresOtp(false);
    setOtpValue("");
    if (type === "afa") {
      setAfaStep("details");
    }
  };

  const handleShareStore = async () => {
    const shareData = {
      title: `Check out ${agent?.store_name || username}'s store`,
      text: `Great data deals from ${agent?.store_name || username}`,
      url: window.location.href,
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else {
        await navigator.clipboard.writeText(window.location.href);
        toast({ title: "Link copied!", description: "Share the store link with friends." });
      }
    } catch {
      /* user cancelled */
    }
  };

// Generate unique reference with order details embedded
  const generateExternalRef = (orderType: 'DATA' | 'AFA', details: Record<string, any>): string => {
    const random = Math.random().toString(36).substring(2, 10)
    const time = new Date().toISOString().replace(/[-:T.Z]/g, '').slice(8, 14) // HHMMSS
    // Sanitize: only allow alphanumeric, hyphens, and underscores (no %, dots, or special chars)
    const sanitize = (val: string) => (val || '').replace(/[^a-zA-Z0-9_-]/g, '')
    
    if (orderType === 'DATA') {
      const sanitizedNetwork = sanitize(details.networkName?.replace(/ /g, '-') || '')
      const bundleSizeMB = Math.round(details.sizeGb * 1000)
      return `order_STOREFRONT_DATA_${details.agentId}_${details.beneficiaryPhone}_${bundleSizeMB}_${details.price}_${sanitizedNetwork}_${details.payerPhone}_ref${random}_${time}`
    } else {
      const sanitizedName = sanitize(details.customerName?.replace(/ /g, '-') || '')
      const sanitizedCardType = sanitize(details.cardType?.replace(/ /g, '-') || '')
      const sanitizedRegion = sanitize(details.region?.replace(/ /g, '-') || '')
      const sanitizedOccupation = sanitize(details.occupation?.replace(/ /g, '-') || '')
      return `order_STOREFRONT_AFA_${details.agentId}_${details.customerPhone}_${details.price}_${sanitizedName}_${details.cardId}_${sanitizedCardType}_${sanitizedRegion}_${sanitizedOccupation}_ref${random}_${time}`
    }
  }

  // Validate phone number (legacy wrapper)
  const validatePhone = (phone: string): boolean => {
    return validateGhanaPhone(phone).valid;
  };

  // Handle data package purchase
  const handleDataPurchase = async (overrides?: {
    plan?: typeof selectedPlan;
    beneficiaryPhone?: string;
    paymentPhone?: string;
  }) => {
    const planEntry = overrides?.plan ?? selectedPlan;
    const benPhone = overrides?.beneficiaryPhone ?? beneficiaryPhone;
    const payPhone = overrides?.paymentPhone ?? paymentPhone;

    if (!benPhone || !payPhone || !planEntry) {
      toast({ title: "Please fill all fields", variant: "destructive" });
      return;
    }

    const beneficiaryValidation = validateGhanaPhone(benPhone);
    if (!beneficiaryValidation.valid) {
      toast({ 
        title: "Invalid beneficiary number", 
        description: beneficiaryValidation.error,
        variant: "destructive" 
      });
      return;
    }

    const paymentValidation = validateGhanaPhone(payPhone);
    if (!paymentValidation.valid) {
      toast({ 
        title: "Invalid payment number", 
        description: paymentValidation.error,
        variant: "destructive" 
      });
      return;
    }

    setIsProcessing(true);
    setPaymentError(null);
    
    try {
      const plan = planEntry.plan;
      const price = Number(planEntry.price);

      // Call edge function - channel is now auto-detected from phone prefix
      const { data: paymentResult, error: invokeError } = await supabase.functions.invoke(
        "storefront-payment",
        {
          body: {
            action: "create_order_and_pay",
            agentId: agent?.id,
            storeUsername: normalizedUsername,
            customerPhone: benPhone || payPhone,
            paymentPhone: payPhone,
            customerName: null,
            orderType: "data_bundle",
            productDetails: [{
              type: "data_bundle",
              name: `${plan.size_gb}GB ${selectedNetwork}`,
              price: price,
              details: {
                planId: plan.id,
                networkName: selectedNetwork,
                sizeGb: plan.size_gb,
                phoneNumber: benPhone,
                bundle_value: plan.size_gb,
              },
            }],
            amount: price,
            description: `${plan.size_gb}GB ${selectedNetwork} Data`,
          },
        }
      );

      if (invokeError) {
        console.error("Function invoke error:", invokeError);
        const isNetworkError = invokeError.message?.includes("Failed to send a request") || 
                               invokeError.message?.includes("NetworkError") ||
                               invokeError.message?.includes("fetch");
        throw new Error(
          isNetworkError 
            ? "Poor network connection. Please check your internet and try again." 
            : invokeError.message || "Failed to connect to payment service"
        );
      }

      console.log("Payment result:", paymentResult);

      if (paymentResult?.success) {
        setOrderDetails({
          orderId: paymentResult.orderId || "",
          intentId: paymentResult.intentId,
          reference: paymentResult.reference,
          amount: price,
          customerPhone: payPhone,
          items: [{ name: `${plan.size_gb}GB ${selectedNetwork}`, price }],
          storeName: agent?.store_name || username || "",
          storeUsername: username || "",
          storeLogoUrl: agent?.store_logo_url || undefined,
          storePrimaryColor: primaryColor,
          networkName: selectedNetwork || undefined,
          networkLogoUrl: getNetworkLogo(selectedNetwork || ""),
        });
        
        // Check if OTP is required (MTN mobile money via Paystack)
        beginAwaitingPayment(paymentResult);
      } else {
        const errorMsg = paymentResult?.message || "Payment initiation failed";
        setPaymentError(errorMsg);
        toast({ title: "Payment Error", description: errorMsg, variant: "destructive" });
      }
    } catch (error: any) {
      console.error("Data purchase error:", error);
      const errorMsg = error.message || "An unexpected error occurred";
      setPaymentError(errorMsg);
      toast({ title: "Payment failed", description: errorMsg, variant: "destructive" });
    } finally {
      setIsProcessing(false);
    }
  };

  const checkPaymentStatus = useCallback(async () => {
    if (paymentStatus !== "polling" || !orderDetails) return;

    try {
      const { data, error } = await supabase.functions.invoke(
        "storefront-payment",
        {
          body: {
            action: "status",
            externalRef: orderDetails.reference,
            orderId: orderDetails.orderId,
            gateway: isPaystack ? "paystack" : "moolre",
          },
        }
      );

      if (error) {
        console.error("Status check error:", error);
        return;
      }

      if (data?.status === "completed") {
        setOrderDetails((prev) =>
          prev
            ? {
                ...prev,
                orderId: data.orderId || prev.orderId,
                ...(data.checkerPin
                  ? {
                      checkerPin: data.checkerPin,
                      checkerSerial: data.checkerSerial,
                      examType: data.examType || prev.examType,
                    }
                  : {}),
              }
            : prev
        );
        setPaymentStatus("completed");
        setShowSuccessModal(true);
        setQuickPurchaseOpen(false);
      } else if (data?.status === "failed") {
        setPaymentStatus("failed");
        setPaymentError(data.message || "Payment was declined or cancelled.");
      }
    } catch (err) {
      console.error("Status check exception:", err);
    }
  }, [orderDetails, paymentStatus, isPaystack]);

  useEffect(() => {
    if (paymentStatus !== "polling" || !orderDetails) return;

    if (pollCount >= MAX_POLL_ATTEMPTS) {
      setPaymentStatus("timeout");
      setPaymentError("We couldn't confirm your payment. Please try again or check your wallet approvals.");
      return;
    }

    const timer = setTimeout(() => {
      checkPaymentStatus();
      setPollCount((count) => count + 1);
    }, POLL_INTERVAL);

    return () => clearTimeout(timer);
  }, [checkPaymentStatus, orderDetails, paymentStatus, pollCount]);

  useEffect(() => {
    if (paymentStatus !== "polling" || !orderDetails) return;
    const initialCheck = setTimeout(() => {
      checkPaymentStatus();
    }, 3000);
    return () => clearTimeout(initialCheck);
  }, [checkPaymentStatus, orderDetails, paymentStatus]);

  useEffect(() => {
    if (!showSuccessModal || !orderDetails?.examType || orderDetails.checkerPin || !orderDetails.reference) return;

    let attempts = 0;
    const pollPin = async () => {
      attempts += 1;
      const { data } = await supabase.functions.invoke("storefront-payment", {
        body: {
          action: "status",
          externalRef: orderDetails.reference,
          orderId: orderDetails.orderId,
        },
      });
      if (data?.checkerPin) {
        setOrderDetails((prev) =>
          prev
            ? {
                ...prev,
                checkerPin: data.checkerPin,
                checkerSerial: data.checkerSerial,
                examType: data.examType || prev.examType,
              }
            : prev
        );
      }
      if (attempts >= 6 || data?.checkerPin) clearInterval(timer);
    };

    const timer = setInterval(pollPin, 5000);
    pollPin();
    return () => clearInterval(timer);
  }, [showSuccessModal, orderDetails?.examType, orderDetails?.checkerPin, orderDetails?.reference, orderDetails?.orderId]);

  // Resolve storefront order UUID after payment (order is created by webhook, not at pay time)
  useEffect(() => {
    if (!showSuccessModal || !orderDetails?.reference || orderDetails.orderId) return;

    let attempts = 0;
    const maxAttempts = 12;

    const fetchOrderId = async () => {
      const { data } = await supabase.functions.invoke("storefront-payment", {
        body: {
          action: "status",
          externalRef: orderDetails.reference,
          intentId: orderDetails.intentId,
        },
      });
      if (data?.orderId) {
        setOrderDetails((prev) =>
          prev ? { ...prev, orderId: data.orderId } : prev
        );
        return true;
      }
      return false;
    };

    const timer = setInterval(async () => {
      attempts += 1;
      const resolved = await fetchOrderId();
      if (resolved || attempts >= maxAttempts) {
        clearInterval(timer);
      }
    }, 2500);

    fetchOrderId();

    return () => clearInterval(timer);
  }, [showSuccessModal, orderDetails?.reference, orderDetails?.orderId, orderDetails?.intentId]);

  // Submit OTP for Paystack MTN mobile money
  const handleSubmitOtp = async (otpOverride?: string) => {
    const code = otpOverride ?? otpValue;
    if (!code || code.length < 4 || !orderDetails?.reference) {
      toast({ title: "Invalid OTP", description: "Please enter a valid OTP code.", variant: "destructive" });
      return;
    }

    setIsSubmittingOtp(true);
    setPaymentError(null);

    try {
      const { data, error } = await supabase.functions.invoke("storefront-payment", {
        body: {
          action: "submit_otp",
          otp: code,
          reference: orderDetails.reference,
        },
      });

      if (error) {
        throw new Error(error.message || "Failed to submit OTP");
      }

      console.log("OTP submission result:", data);

      if (data?.status === "completed" || data?.chargeStatus === "success") {
        setRequiresOtp(false);
        if (data.orderId) {
          setOrderDetails((prev) =>
            prev ? { ...prev, orderId: data.orderId } : prev
          );
        } else if (orderDetails.reference) {
          const { data: statusData } = await supabase.functions.invoke("storefront-payment", {
            body: {
              action: "status",
              externalRef: orderDetails.reference,
              intentId: orderDetails.intentId,
              gateway: isPaystack ? "paystack" : "moolre",
            },
          });
          if (statusData?.orderId) {
            setOrderDetails((prev) =>
              prev ? { ...prev, orderId: statusData.orderId } : prev
            );
          }
        }
        setPaymentStatus("completed");
        setShowSuccessModal(true);
        setQuickPurchaseOpen(false);
      } else if (data?.status === "failed" || !data?.success) {
        const errorMsg = data?.message || "OTP verification failed. Please try again.";
        setPaymentError(errorMsg);
        toast({ title: "OTP Error", description: errorMsg, variant: "destructive" });
      } else {
        // Pending - start polling
        setRequiresOtp(false);
        setPaymentPromptMessage(
          data?.message ||
            "Please complete the authorisation on your phone to approve this payment.",
        );
        setPaymentStatus("polling");
        setPollCount(0);
      }
    } catch (error: any) {
      console.error("OTP submission error:", error);
      const errorMsg = error.message || "Failed to submit OTP";
      setPaymentError(errorMsg);
      toast({ title: "OTP Error", description: errorMsg, variant: "destructive" });
    } finally {
      setIsSubmittingOtp(false);
    }
  };

  // Handle AFA registration
  const handleAfaPurchase = async (overrides?: {
    afaName?: string;
    afaPhone?: string;
    afaCardId?: string;
    afaFarmProduce?: string;
    afaRegion?: string;
    afaCardType?: string;
    afaPaymentPhone?: string;
  }) => {
    const name = overrides?.afaName ?? afaName;
    const phone = overrides?.afaPhone ?? afaPhone;
    const cardId = overrides?.afaCardId ?? afaCardId;
    const farmProduce = overrides?.afaFarmProduce ?? afaFarmProduce;
    const occupation = farmProduce ? `Farmer - ${farmProduce}` : "Farmer";
    const region = overrides?.afaRegion ?? afaRegion;
    const cardType = overrides?.afaCardType ?? afaCardType;
    const payPhone = overrides?.afaPaymentPhone ?? afaPaymentPhone;

    if (!name || !phone || !cardId || !farmProduce || !region || !cardType || !payPhone) {
      toast({ title: "Please fill all fields", variant: "destructive" });
      return;
    }

    if (!validatePhone(payPhone)) {
      toast({ 
        title: "Invalid phone number", 
        description: "Please enter a valid 10-digit phone number starting with 0",
        variant: "destructive" 
      });
      return;
    }

    setIsProcessing(true);
    setPaymentError(null);
    
    try {
      const price = Number(afaPricing?.price || 0);

      // Call edge function - channel is now auto-detected from phone prefix
      const { data: paymentResult, error: invokeError } = await supabase.functions.invoke(
        "storefront-payment",
        {
          body: {
            action: "create_order_and_pay",
            agentId: agent?.id,
            storeUsername: normalizedUsername,
            customerPhone: phone,
            paymentPhone: payPhone,
            customerName: name,
            orderType: "afa",
            productDetails: [{
              type: "afa",
              name: "AFA Registration",
              price: price,
              details: {
                customerName: name,
                customerPhone: phone,
                cardId: cardId,
                occupation: occupation,
                farmProduce: farmProduce,
                region: region,
                cardType: cardType,
                bundle_value: "afa",
              },
            }],
            amount: price,
            description: `AFA Registration - ${name}`,
          },
        }
      );

      if (invokeError) {
        console.error("Function invoke error:", invokeError);
        throw new Error(invokeError.message || "Failed to connect to payment service");
      }

      console.log("Payment result:", paymentResult);

      if (paymentResult?.success) {
        setOrderDetails({
          orderId: paymentResult.orderId || "",
          intentId: paymentResult.intentId,
          reference: paymentResult.reference,
          amount: price,
          customerPhone: payPhone,
          items: [{ name: "AFA Registration", price }],
          storeName: agent?.store_name || username || "",
          storeUsername: username || "",
          storeLogoUrl: agent?.store_logo_url || undefined,
          storePrimaryColor: primaryColor,
        });

        beginAwaitingPayment(paymentResult);
      } else {
        const errorMsg = paymentResult?.message || "Payment initiation failed";
        setPaymentError(errorMsg);
        toast({ title: "Payment Error", description: errorMsg, variant: "destructive" });
      }
    } catch (error: any) {
      console.error("AFA purchase error:", error);
      const errorMsg = error.message || "An unexpected error occurred";
      setPaymentError(errorMsg);
      toast({ title: "Payment failed", description: errorMsg, variant: "destructive" });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCheckerPurchase = async (payload: {
    customerPhone: string;
    paymentPhone: string;
    examType: "WASSCE" | "BECE";
  }) => {
    const { customerPhone: deliveryPhone, paymentPhone: payPhone, examType } = payload;
    const phoneValidation = validateGhanaPhone(deliveryPhone);
    if (!phoneValidation.valid) {
      toast({ title: "Invalid phone number", description: phoneValidation.error, variant: "destructive" });
      return;
    }
    const payValidation = validateGhanaPhone(payPhone);
    if (!payValidation.valid) {
      toast({ title: "Invalid payment number", description: payValidation.error, variant: "destructive" });
      return;
    }

    const price =
      examType === "WASSCE"
        ? Number(checkerPricing?.wassce_price || 0)
        : Number(checkerPricing?.bece_price || 0);

    if (price <= 0) {
      toast({ title: "Unavailable", description: "This checker is not available right now.", variant: "destructive" });
      return;
    }

    setIsProcessing(true);
    setPaymentError(null);

    try {
      const { data: paymentResult, error: invokeError } = await supabase.functions.invoke(
        "storefront-payment",
        {
          body: {
            action: "create_order_and_pay",
            agentId: agent?.id,
            storeUsername: normalizedUsername,
            customerPhone: phoneValidation.normalized,
            paymentPhone: payValidation.normalized,
            customerName: `${examType} Checker`,
            orderType: "result_checker",
            productDetails: [{
              type: "result_checker",
              name: `${examType} Result Checker`,
              price,
              details: {
                examType,
                exam_type: examType,
                customerPhone: phoneValidation.normalized,
                bundle_value: examType,
              },
            }],
            amount: price,
            description: `${examType} Result Checker`,
          },
        }
      );

      if (invokeError) {
        throw new Error(invokeError.message || "Failed to connect to payment service");
      }

      if (paymentResult?.success) {
        setOrderDetails({
          orderId: paymentResult.orderId || "",
          intentId: paymentResult.intentId,
          reference: paymentResult.reference,
          amount: price,
          customerPhone: payValidation.normalized,
          items: [{ name: `${examType} Result Checker`, price }],
          storeName: agent?.store_name || username || "",
          storeUsername: username || "",
          storeLogoUrl: agent?.store_logo_url || undefined,
          storePrimaryColor: primaryColor,
          examType,
          networkName: `${examType} Checker`,
          networkLogoUrl: examType === "WASSCE" ? wassceLogo : beceLogo,
        });
        beginAwaitingPayment(paymentResult);
      } else {
        const errorMsg = paymentResult?.message || "Payment initiation failed";
        setPaymentError(errorMsg);
        toast({ title: "Payment Error", description: errorMsg, variant: "destructive" });
      }
    } catch (error: any) {
      const errorMsg = error.message || "An unexpected error occurred";
      setPaymentError(errorMsg);
      toast({ title: "Payment failed", description: errorMsg, variant: "destructive" });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCloseConfirmation = () => {
    setOrderDetails(null);
    setPaymentError(null);
    setQuickPurchaseOpen(false);
    setPaymentStatus("idle");
    setPollCount(0);
    setShowSuccessModal(false);
    setCheckerExamType(null);
    // Reset form state
    setDataStep("network");
    setAfaStep("details");
    setSelectedNetwork(null);
    setSelectedPlan(null);
    setBeneficiaryPhone("");
    setPaymentPhone("");
    setAfaName("");
    setAfaPhone("");
    setAfaCardId("");
    setAfaFarmProduce("");
    setAfaRegion("");
    setAfaCardType("");
    setAfaPaymentPhone("");
  };

  const primaryColor = (agent as any)?.store_primary_color || "#FBBF24";
  const hours = new Date().getHours();
  const greeting =
    hours < 12 ? "Good morning" : hours < 18 ? "Good afternoon" : "Good evening";
  const greetingAnimation = hours >= 18 || hours < 6 ? moonAnimation : sunAnimation;

  const containerClass = `dataverse-widget-container${isNightMode ? " storefront-night" : ""}`;
  const headerThemeVars = isNightMode
    ? {
        ["--header-bg" as string]: "rgba(11, 18, 32, 0.94)",
        ["--header-text" as string]: "#f1f5f9",
        ["--header-widget-bg" as string]: "#334155",
      }
    : {
        ["--header-bg" as string]: "rgba(255, 255, 255, 0.92)",
        ["--header-text" as string]: "#334155",
        ["--header-widget-bg" as string]: "#f1f5f9",
      };

  if (loadingAgent) {
    return (
      <div className={`${containerClass} min-h-screen flex items-center justify-center`}>
        <Loader2 className="h-8 w-8 animate-spin" style={{ color: isNightMode ? "#94a3b8" : "#64748b" }} />
      </div>
    );
  }

  if (!agent || agentError) {
    return (
      <div className={`${containerClass} min-h-screen flex items-center justify-center p-4`}>
        <div className="storefront-error-card text-center bg-white rounded-2xl border border-slate-200 p-8 max-w-md shadow-lg">
          <AlertCircle className="h-16 w-16 text-red-500 mx-auto mb-4" />
          <h1 className="text-2xl font-bold mb-2 text-slate-800">Store Not Found</h1>
          <p className="text-slate-500 mb-4">This store doesn&apos;t exist or is currently unavailable.</p>
          <button type="button" className="btn-primary" style={{ maxWidth: 200, margin: "0 auto" }} onClick={() => window.location.reload()}>
            Refresh Page
          </button>
        </div>
      </div>
    );
  }

  const sortNetworks = (networks: string[]): string[] => {
    return networks.sort((a, b) => {
      const getOrderIndex = (name: string): number => {
        const lower = name.toLowerCase();
        if (lower.includes("mtn")) return 0;
        if (lower.includes("telecel")) return 1;
        if (lower.includes("ishare")) return 2;
        if (lower.includes("bigtime")) return 3;
        return 4;
      };
      return getOrderIndex(a) - getOrderIndex(b);
    });
  };

  const networksList = plansByNetwork ? sortNetworks(Object.keys(plansByNetwork)) : [];
  const darkerColor = adjustBrightness(primaryColor, -30);
  const progressPercent = Math.min(100, Math.round((pollCount / MAX_POLL_ATTEMPTS) * 100));

  const quickPlans =
    quickPurchaseType === "checker" && checkerExamType
      ? [
          {
            id: `checker-${checkerExamType.toLowerCase()}-pkg`,
            label: `${checkerExamType} Result Checker`,
            price:
              checkerExamType === "WASSCE"
                ? Number(checkerPricing?.wassce_price || 0)
                : Number(checkerPricing?.bece_price || 0),
            planItem: null,
          },
        ]
      : (selectedNetwork && plansByNetwork?.[selectedNetwork]?.plans || [])
          .slice()
          .sort((a, b) => (a.plan as any).size_gb - (b.plan as any).size_gb)
          .map((item) => ({
            id: item.id,
            label: `${(item.plan as any).size_gb}GB (${((item.plan as any).size_gb * 1024).toLocaleString()} MB)`,
            price: Number(item.price),
            planItem: item,
          }));

  const handleQuickContinue = (payload: {
    planId: string;
    beneficiaryPhone: string;
    paymentPhone: string;
    afaName?: string;
    afaCardId?: string;
    afaFarmProduce?: string;
    afaRegion?: string;
    afaCardType?: string;
    afaPhone?: string;
  }) => {
    if (quickPurchaseType === "afa") {
      handleAfaPurchase({
        afaName: payload.afaName,
        afaPhone: payload.afaPhone,
        afaCardId: payload.afaCardId,
        afaFarmProduce: payload.afaFarmProduce,
        afaRegion: payload.afaRegion,
        afaCardType: payload.afaCardType,
        afaPaymentPhone: payload.paymentPhone,
      });
      return;
    }
    if (quickPurchaseType === "checker" && checkerExamType) {
      handleCheckerPurchase({
        customerPhone: payload.beneficiaryPhone,
        paymentPhone: payload.paymentPhone,
        examType: checkerExamType,
      });
      return;
    }
    const plan = quickPlans.find((p) => p.id === payload.planId)?.planItem;
    if (!plan) return;
    setSelectedPlan(plan);
    setBeneficiaryPhone(payload.beneficiaryPhone);
    setPaymentPhone(payload.paymentPhone);
    handleDataPurchase({
      plan,
      beneficiaryPhone: payload.beneficiaryPhone,
      paymentPhone: payload.paymentPhone,
    });
  };

  return (
    <div
      className={containerClass}
      style={{
        ["--theme-primary" as string]: primaryColor,
        ["--theme-primary-dark" as string]: darkerColor,
        ...headerThemeVars,
      }}
    >
      <div className="main-container">
        <header className="custom-header">
          <div className="header-content">
            <div className="brand-wrapper">
              {(agent as any)?.store_logo_url ? (
                <img src={(agent as any).store_logo_url} alt={agent.store_name || "Store"} className="brand-logo" />
              ) : null}
              <h1 className="brand-name">{agent.store_name || username}</h1>
            </div>
            <div className="header-actions" style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <button
                type="button"
                className="storefront-theme-toggle"
                onClick={toggleNightMode}
                aria-label={isNightMode ? "Switch to light mode" : "Switch to night mode"}
                title={isNightMode ? "Light mode" : "Night mode"}
              >
                {isNightMode ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </button>
              {agent.store_support_whatsapp && (
                <button type="button" className="need-help-widget" onClick={openWhatsAppSupport} aria-label="Need help on WhatsApp">
                  <HelpCircle className="need-help-icon" />
                  <span className="need-help-text">Need Help?</span>
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="hero-card hero-card--compact">
          <div id="greeting-container" className="greeting-compact">
            <div className="greeting-lottie-slot">
              <Lottie animationData={greetingAnimation} loop autoplay style={{ width: "100%", height: "100%" }} />
            </div>
            <div className="greeting-text-block">
              <h2 className="hero-title">{greeting}!</h2>
              <p className="hero-subtitle">
                {(agent as any)?.store_description || "Fast, reliable data — available 24/7."}
              </p>
            </div>
          </div>
          <div className="hero-actions-compact">
            {agent.store_support_whatsapp && (
              <button type="button" className="btn-hero btn-hero-mini primary" onClick={openWhatsAppSupport}>
                <MessageCircle className="h-4 w-4" /> WhatsApp
              </button>
            )}
            <button type="button" className="btn-hero btn-hero-mini secondary" onClick={handleShareStore}>
              <Share2 className="h-4 w-4" /> Share
            </button>
          </div>
        </div>

        <div className="tabs-container">
          <nav className="tabs-nav" aria-label="Store sections">
            <button type="button" className={`tab-link${activeTab === "bundles" ? " active" : ""}`} onClick={() => setActiveTab("bundles")}>
              <Wifi className="h-[18px] w-[18px]" /><span className="tab-label">Buy Data</span>
            </button>
            <button type="button" className={`tab-link${activeTab === "services" ? " active" : ""}`} onClick={() => setActiveTab("services")}>
              <FileCheck className="h-[18px] w-[18px]" /><span className="tab-label">Services</span>
            </button>
            <button type="button" className={`tab-link${activeTab === "history" ? " active" : ""}`} onClick={() => setActiveTab("history")}>
              <History className="h-[18px] w-[18px]" /><span className="tab-label">Orders</span>
            </button>
            <button type="button" className={`tab-link${activeTab === "products" ? " active" : ""}`} onClick={() => setActiveTab("products")}>
              <ShoppingBag className="h-[18px] w-[18px]" /><span className="tab-label">Products</span>
            </button>
          </nav>

          <div id="tab-bundles" className={`tab-content${activeTab === "bundles" ? " active" : ""}`} style={{ display: activeTab === "bundles" ? "block" : "none" }}>
            <div className="network-grid network-grid--compact" id="networkGrid">
              {networksList.length === 0 && (
                <div className="storefront-empty-hint" style={{ textAlign: "center", padding: 40, gridColumn: "1 / -1" }}>
                  <WifiOff style={{ width: 48, height: 48, margin: "0 auto 16px", opacity: 0.5 }} />
                  <p style={{ fontWeight: 600 }}>No Networks Available</p>
                </div>
              )}
              {networksList.map((networkName, index) => {
                const networkData = plansByNetwork![networkName];
                const { network, plans, allPlans } = networkData;
                const outOfStock = isNetworkOutOfStock(network.id);
                const noPricesSet = plans.length === 0;
                const isUnavailable = outOfStock || noPricesSet;
                const displayPlans = plans.length > 0 ? plans : allPlans;
                const prices = displayPlans.map((p) => Number(p.price));
                const brand = networkBrandKey(networkName);
                return (
                  <div
                    key={networkName}
                    className={`network-card network-card--compact${isUnavailable ? " out-of-stock" : ""}`}
                    data-brand={brand}
                    style={{ animation: `slideInUp 0.4s ease-out ${index * 50}ms both` }}
                    onClick={() => !isUnavailable && openQuickPurchase(networkName, "standard")}
                    role="button"
                    tabIndex={isUnavailable ? -1 : 0}
                  >
                    {isUnavailable ? <span className="out-of-stock-badge">N/A</span> : null}
                    <div className="network-icon-wrap">
                      <img src={getNetworkLogo(networkName)} alt={networkName} className="network-icon" />
                    </div>
                    <h3 className="network-title">{networkDisplayName(networkName)}</h3>
                    <p className="network-price-range">{formatPriceRange(prices)}</p>
                    <button type="button" className="network-card-cta" disabled={isUnavailable}>
                      <ShoppingCart className="h-4 w-4" /> {isUnavailable ? "Unavailable" : "Buy Now"}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="community-strip">
              {(agent.whatsapp_community_link || agent.store_support_whatsapp) && (
                <button type="button" className="btn-community whatsapp" onClick={openWhatsAppCommunity}>
                  <MessageCircle className="h-4 w-4" /> {agent.whatsapp_community_link ? "Join WhatsApp Group" : "Chat on WhatsApp"}
                </button>
              )}
              <button type="button" className="btn-community share" onClick={handleShareStore}>
                <Share2 className="h-4 w-4" /> Share Store
              </button>
            </div>
          </div>

          <div id="tab-services" className={`tab-content${activeTab === "services" ? " active" : ""}`} style={{ display: activeTab === "services" ? "block" : "none" }}>
            <div className="network-grid network-grid--compact">
              {afaPricing && !isAfaOutOfStock && (
                <div
                  className="network-card network-card--compact"
                  data-brand="afa"
                  onClick={() => openQuickPurchase("AFA Registration", "afa")}
                  role="button"
                  tabIndex={0}
                >
                  <div className="network-icon-wrap">
                    <img src={getNetworkLogo("MTN")} alt="AFA" className="network-icon" />
                  </div>
                  <h3 className="network-title">AFA Registration</h3>
                  <p className="network-price-range">GHS {Number(afaPricing.price).toFixed(2)}</p>
                  <button type="button" className="network-card-cta">
                    <ShoppingCart className="h-4 w-4" /> Register
                  </button>
                </div>
              )}
              {showWassceChecker && (
                <div
                  className={`network-card network-card--compact${wassceOutOfStock ? " out-of-stock" : ""}`}
                  data-brand="wassce"
                  onClick={() => !wassceOutOfStock && openQuickPurchase("WASSCE Checker", "checker", "WASSCE")}
                  role="button"
                  tabIndex={wassceOutOfStock ? -1 : 0}
                >
                  {wassceOutOfStock ? <span className="out-of-stock-badge">Out of Stock</span> : null}
                  <div className="network-icon-wrap">
                    <img src={wassceLogo} alt="WASSCE" className="network-icon" />
                  </div>
                  <h3 className="network-title">WASSCE Checker</h3>
                  <p className="network-price-range">GHS {Number(checkerPricing.wassce_price).toFixed(2)}</p>
                  <button type="button" className="network-card-cta" disabled={wassceOutOfStock}>
                    <ShoppingCart className="h-4 w-4" /> {wassceOutOfStock ? "Out of Stock" : "Buy Now"}
                  </button>
                </div>
              )}
              {showBeceChecker && (
                <div
                  className={`network-card network-card--compact${beceOutOfStock ? " out-of-stock" : ""}`}
                  data-brand="bece"
                  onClick={() => !beceOutOfStock && openQuickPurchase("BECE Checker", "checker", "BECE")}
                  role="button"
                  tabIndex={beceOutOfStock ? -1 : 0}
                >
                  {beceOutOfStock ? <span className="out-of-stock-badge">Out of Stock</span> : null}
                  <div className="network-icon-wrap">
                    <img src={beceLogo} alt="BECE" className="network-icon" />
                  </div>
                  <h3 className="network-title">BECE Checker</h3>
                  <p className="network-price-range">GHS {Number(checkerPricing.bece_price).toFixed(2)}</p>
                  <button type="button" className="network-card-cta" disabled={beceOutOfStock}>
                    <ShoppingCart className="h-4 w-4" /> {beceOutOfStock ? "Out of Stock" : "Buy Now"}
                  </button>
                </div>
              )}
              {!afaPricing && !showWassceChecker && !showBeceChecker && (
                <div className="storefront-empty-hint" style={{ textAlign: "center", padding: 40, gridColumn: "1 / -1" }}>
                  <FileCheck style={{ width: 48, height: 48, margin: "0 auto 16px", opacity: 0.5 }} />
                  <p style={{ fontWeight: 600 }}>No services available</p>
                  <p style={{ fontSize: 13, opacity: 0.7, marginTop: 8 }}>This store has not enabled AFA or results checkers yet.</p>
                </div>
              )}
            </div>
          </div>

          <div id="tab-history" className={`tab-content${activeTab === "history" ? " active" : ""}`} style={{ display: activeTab === "history" ? "block" : "none" }}>
            <QuickStoreOrdersTab
              agentId={agent.id}
              primaryColor={primaryColor}
              storeSupportWhatsapp={agent.store_support_whatsapp}
              storeName={agent.store_name || username}
            />
          </div>

          <div id="tab-products" className={`tab-content${activeTab === "products" ? " active" : ""}`} style={{ display: activeTab === "products" ? "block" : "none" }}>
            <QuickStoreProductsTab
              agentId={agent.id}
              storeName={agent.store_name || username}
              whatsapp={agent.store_support_whatsapp}
              primaryColor={primaryColor}
            />
          </div>
        </div>
      </div>

      <QuickPurchaseDialog
        open={quickPurchaseOpen}
        onClose={
          quickPurchaseType === "afa"
            ? resetAfaModal
            : quickPurchaseType === "checker"
              ? () => {
                  setQuickPurchaseOpen(false);
                  setCheckerExamType(null);
                  setPaymentError(null);
                  setPaymentStatus("idle");
                }
              : resetDataModal
        }
        networkName={
          selectedNetwork ||
          (quickPurchaseType === "afa"
            ? "AFA Registration"
            : quickPurchaseType === "checker" && checkerExamType
              ? `${checkerExamType} Checker`
              : "")
        }
        networkLogo={
          quickPurchaseType === "checker" && checkerExamType
            ? checkerExamType === "WASSCE"
              ? wassceLogo
              : beceLogo
            : quickPurchaseType === "afa"
              ? getNetworkLogo("MTN")
              : undefined
        }
        productType={quickPurchaseType}
        plans={quickPlans}
        afaPrice={Number(afaPricing?.price || 0)}
        checkerPrice={
          checkerExamType === "WASSCE"
            ? Number(checkerPricing?.wassce_price || 0)
            : checkerExamType === "BECE"
              ? Number(checkerPricing?.bece_price || 0)
              : 0
        }
        primaryColor={primaryColor}
        isProcessing={isProcessing}
        paymentError={paymentError}
        requiresOtp={requiresOtp}
        isSubmittingOtp={isSubmittingOtp}
        paymentStatus={paymentStatus}
        pollProgress={progressPercent}
        paymentPromptMessage={paymentPromptMessage}
        isPaystack={isPaystack}
        feePercentage={feePercentage}
        calculateTotalWithFee={calculateTotalWithFee}
        onContinue={handleQuickContinue}
        onSubmitOtp={handleSubmitOtp}
        onCancelPayment={
          quickPurchaseType === "afa"
            ? resetAfaModal
            : quickPurchaseType === "checker"
              ? () => {
                  setQuickPurchaseOpen(false);
                  setCheckerExamType(null);
                  setPaymentError(null);
                  setPaymentStatus("idle");
                }
              : resetDataModal
        }
        nightMode={isNightMode}
      />

      {orderDetails && (
        <Dialog open={showSuccessModal} onOpenChange={(open) => !open && handleCloseConfirmation()}>
          <DialogContent
            className={`storefront-order-dialog-content max-w-[420px] p-0 bg-transparent border-0 shadow-none overflow-visible${isNightMode ? " storefront-night-dialog" : ""}`}
          >
            <OrderConfirmation
              orderDetails={orderDetails}
              onClose={handleCloseConfirmation}
              initialStatus="completed"
              disablePolling
              nightMode={isNightMode}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
