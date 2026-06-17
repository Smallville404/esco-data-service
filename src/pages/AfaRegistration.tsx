import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useWalletRealtime } from "@/hooks/useWalletRealtime";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  Save,
  Loader2,
  DollarSign,
  CheckCircle2,
  Wallet as WalletIcon,
  FileText,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageLoader } from "@/components/ui/spinner";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

interface AfaPricing {
  id: string;
  base_price: number;
  is_active: boolean;
}

interface AfaHistoryRow {
  id: string;
  amount: number;
  created_at: string;
  customer_name: string;
  customer_phone: string;
  region: string;
  occupation: string;
  card_type: string;
  card_id: string;
  status: string;
  commission_earned: number | null;
}

// Ghana regions
const GHANA_REGIONS = [
  'Ahafo', 'Ashanti', 'Bono', 'Bono East', 'Central', 'Eastern', 
  'Greater Accra', 'North East', 'Northern', 'Oti', 'Savannah', 
  'Upper East', 'Upper West', 'Volta', 'Western', 'Western North'
];

const FARM_PRODUCE = [
  "Maize",
  "Rice",
  "Cassava",
  "Yam",
  "Plantain",
  "Cocoa",
  "Vegetables",
  "Other",
];

// Card types with pricing
const CARD_TYPES = [
  { value: "gha-card", label: "Ghana Card" },
  { value: "voters-id", label: "Voter ID" },
];

function formatCardTypeLabel(cardType: string) {
  const match = CARD_TYPES.find((c) => c.value === cardType);
  if (match) return match.label;
  return cardType.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function AfaStatusBadge({ status }: { status: string }) {
  const normalized = status.toLowerCase();
  if (normalized === "submitted" || normalized === "completed") {
    return (
      <span className="inline-flex rounded-md bg-[#e8f8ef] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#00a76f]">
        Submitted
      </span>
    );
  }
  return (
    <span className="inline-flex rounded-md bg-[#fff4e5] px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-[#ff9f43]">
      Pending
    </span>
  );
}

const AfaRegistration = () => {
  const { user, role, profile } = useAuth();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [editedPrice, setEditedPrice] = useState<string>("");
  const [activeTab, setActiveTab] = useState("new");
  const [historyPage, setHistoryPage] = useState(1);
  const historyPageSize = 10;
  const [previewRegistration, setPreviewRegistration] = useState<AfaHistoryRow | null>(null);

  useEffect(() => {
    if (role === "super_admin") {
      navigate("/admin-afa-orders", { replace: true });
    }
  }, [role, navigate]);
  
  // Use realtime wallet balance
  const { balance: walletBalance, isLoading: walletLoading } = useWalletRealtime();
  
  // Subscribe to realtime AFA order updates
  useEffect(() => {
    if (!user?.id) return;

    const channel = supabase
      .channel(`afa-orders-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "afa_orders",
          filter: `agent_id=eq.${user.id}`,
        },
        (payload) => {
          console.log("AFA order update:", payload);
          queryClient.invalidateQueries({ queryKey: ["afa-registrations", user.id] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, queryClient]);
  
  const { data: parentAdmin } = useQuery({
    queryKey: ["parent-admin", profile?.parent_id],
    queryFn: async () => {
      if (!profile?.parent_id) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("whatsapp_number, full_name")
        .eq("id", profile.parent_id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.parent_id && role === "agent",
  });

  // Agent form state
  const [formData, setFormData] = useState({
    fullName: "",
    contact: "",
    region: "",
    occupation: "Farmer",
    farmProduce: "",
    cardType: "",
    cardId: "",
  });

  const isAdmin = role === "admin";
  const isAgent = role === "agent";

  // Fetch base AFA pricing (for super admin view)
  const { data: basePricing, isLoading } = useQuery({
    queryKey: ["afa-pricing"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("afa_pricing")
        .select("*")
        .eq("is_active", true)
        .single();
      if (error && error.code !== "PGRST116") throw error;
      return data as AfaPricing | null;
    },
  });

  // Fetch tier-based AFA pricing for admins
  const { data: afaTierPricing } = useQuery({
    queryKey: ["afa-tier-pricing", profile?.pricing_tier],
    queryFn: async () => {
      const tier = profile?.pricing_tier || "customer";
      const { data, error } = await supabase
        .from("afa_tier_pricing")
        .select("*")
        .eq("pricing_tier", tier)
        .eq("is_active", true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: isAdmin,
  });

  // Fetch admin's custom AFA pricing for this specific agent
  const { data: agentCustomPricing } = useQuery({
    queryKey: ["agent-afa-pricing", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data, error } = await supabase
        .from("agent_afa_pricing")
        .select("*")
        .eq("agent_id", user.id)
        .eq("is_active", true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: isAgent && !!user?.id,
  });

  // Fetch parent admin's default AFA pricing (stored with admin's ID as agent_id)
  const { data: parentAdminDefaultPricing } = useQuery({
    queryKey: ["parent-admin-afa-default-pricing", profile?.parent_id],
    queryFn: async () => {
      if (!profile?.parent_id) return null;
      // Look up the admin's own entry in agent_afa_pricing - this is the default price they set for their agents
      const { data, error } = await supabase
        .from("agent_afa_pricing")
        .select("*")
        .eq("agent_id", profile.parent_id)
        .eq("is_active", true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: isAgent && !!profile?.parent_id,
  });

  // Determine the price based on role
  const getAfaPrice = () => {
    if (isAdmin && afaTierPricing) {
      return Number(afaTierPricing.price);
    }
    // For agents: use custom pricing if set by admin, else fallback to parent admin's default AFA price
    if (isAgent) {
      if (agentCustomPricing) {
        return Number(agentCustomPricing.price);
      }
      if (parentAdminDefaultPricing) {
        return Number(parentAdminDefaultPricing.price);
      }
    }
    return Number(basePricing?.base_price ?? 0);
  };

  const agentAfaPrice = getAfaPrice();
  const pricing = { base_price: agentAfaPrice };

  const {
    data: afaHistory,
    isLoading: afaHistoryLoading,
  } = useQuery({
    queryKey: ["afa-registrations", user?.id, historyPage],
    queryFn: async () => {
      const from = (historyPage - 1) * historyPageSize;
      const to = from + historyPageSize - 1;
      const { data, error, count } = await supabase
        .from("afa_orders")
        .select("*", { count: "exact" })
        .eq("agent_id", user?.id)
        .order("created_at", { ascending: false })
        .range(from, to);
      if (error) throw error;
      return { rows: (data || []) as AfaHistoryRow[], count: count || 0 };
    },
    enabled: !!user?.id,
  });

  const savePricingMutation = useMutation({
    mutationFn: async (price: number) => {
      if (basePricing?.id) {
        const { error } = await supabase
          .from("afa_pricing")
          .update({ base_price: price })
          .eq("id", basePricing.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("afa_pricing")
          .insert({ base_price: price });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast({ title: "AFA pricing updated successfully" });
      queryClient.invalidateQueries({ queryKey: ["afa-pricing"] });
      setEditedPrice("");
    },
    onError: (error) => {
      toast({
        title: "Error updating pricing",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const submitRegistrationMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) {
        throw new Error("User not authenticated");
      }
      const amount = Number(pricing?.base_price ?? 0);

      if ((walletBalance ?? 0) < amount) {
        throw new Error(`Insufficient balance. You need GHS ${amount.toFixed(2)} but have GHS ${(walletBalance ?? 0).toFixed(2)}`);
      }

      const { data, error } = await supabase.rpc("secure_afa_registration_purchase", {
        p_customer_name: formData.fullName,
        p_customer_phone: formData.contact,
        p_region: formData.region,
        p_occupation: formData.occupation,
        p_card_type: formData.cardType,
        p_card_id: formData.cardId,
        p_farm_produce: formData.farmProduce || null,
      });

      if (error) throw error;
      const result = data as { success?: boolean; error?: string } | null;
      if (!result?.success) {
        throw new Error(result?.error || "Failed to submit registration");
      }
      return true;
    },
    onSuccess: () => {
      toast({ 
        title: "Registration Submitted!",
        description: "Your AFA registration has been submitted successfully."
      });
      setFormData({
        fullName: "",
        contact: "",
        region: "",
        occupation: "Farmer",
        farmProduce: "",
        cardType: "",
        cardId: "",
      });
      queryClient.invalidateQueries({ queryKey: ["afa-registrations", user?.id] });
      setHistoryPage(1);
      setActiveTab("history");
    },
    onError: (error) => {
      toast({
        title: "Submission Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const handleSavePrice = () => {
    const price = parseFloat(editedPrice);
    if (isNaN(price) || price < 0) {
      toast({
        title: "Invalid price",
        description: "Please enter a valid price",
        variant: "destructive",
      });
      return;
    }
    savePricingMutation.mutate(price);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (
      !formData.fullName ||
      !formData.contact ||
      !formData.region ||
      !formData.farmProduce ||
      !formData.cardType ||
      !formData.cardId
    ) {
      toast({
        title: "Missing fields",
        description: "Please fill in all required fields",
        variant: "destructive",
      });
      return;
    }
    submitRegistrationMutation.mutate();
  };

  const getAfaDetails = (entry: AfaHistoryRow) => {
    return {
      fullName: entry.customer_name || "N/A",
      contact: entry.customer_phone || "N/A",
      region: entry.region || "N/A",
      occupation: entry.occupation || "N/A",
      cardType: entry.card_type || "N/A",
      cardId: entry.card_id || "N/A",
      status: entry.status || "pending",
    };
  };

  const formatAfaDetails = (entry: AfaHistoryRow) => {
    const detail = getAfaDetails(entry);
    return `${detail.fullName} â€¢ ${detail.contact} â€¢ ${detail.region} â€¢ ${detail.occupation} â€¢ ${detail.cardType} â€¢ ${detail.cardId}`;
  };

  const handleClearForm = () => {
    setFormData({
      fullName: "",
      contact: "",
      region: "",
      occupation: "Farmer",
      farmProduce: "",
      cardType: "",
      cardId: "",
    });
  };

  const registrationPrice = Number(pricing?.base_price ?? 0);
  const historyTotal = afaHistory?.count ?? 0;
  const historyTotalPages = Math.max(1, Math.ceil(historyTotal / historyPageSize));

  const handleReportRegistration = (entry: AfaHistoryRow) => {
    const detail = getAfaDetails(entry);
    const message = encodeURIComponent(
      `AFA Registration Report\n` +
        `ID: #${entry.id.slice(0, 6).toUpperCase()}\n` +
        `Name: ${detail.fullName}\n` +
        `Contact: ${detail.contact}\n` +
        `Region: ${detail.region}\n` +
        `Occupation: ${detail.occupation}\n` +
        `Card Type: ${detail.cardType}\n` +
        `Card ID: ${detail.cardId}\n` +
        `Amount: GHS ${Number(entry.amount ?? 0).toFixed(2)}\n` +
        `Date: ${new Date(entry.created_at).toLocaleString()}\n\n` +
        `Issue: `
    );

    const whatsappNumber =
      role === "agent" && parentAdmin?.whatsapp_number
        ? parentAdmin.whatsapp_number.replace(/\D/g, "")
        : "233XXXXXXXXX";

    window.open(`https://wa.me/${whatsappNumber}?text=${message}`, "_blank");
  };

  const currentPrice = editedPrice || (basePricing?.base_price ? String(basePricing.base_price) : "");
  const hasChanges = editedPrice !== "" && editedPrice !== String(basePricing?.base_price || "");

  if (isLoading) {
    return <PageLoader variant="section" message="Loading registration" />;
  }

  // Super Admin view - pricing management
  if (role === "super_admin") {
    return (
      <div className="space-y-6 animate-fade-in">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground">AFA Registration Pricing</h1>
            <p className="text-muted-foreground text-sm sm:text-base">
              Manage the base price for AFA registration services
            </p>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 sm:items-center">
            <Card className="border border-amber-100 bg-amber-50 text-amber-900 shadow-sm min-w-[220px]">
              <CardContent className="p-4 flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-white/80 flex items-center justify-center border border-amber-200">
                  <WalletIcon className="h-5 w-5 text-amber-700" />
                </div>
                <div className="space-y-0.5">
                  <p className="text-xs uppercase font-semibold text-amber-800/80">Wallet Balance</p>
                  <p className="text-lg font-bold">
                    GHS {Number(walletBalance ?? 0).toLocaleString("en-US", { minimumFractionDigits: 2 })}
                  </p>
                </div>
              </CardContent>
            </Card>
            <Button
              variant="glow"
              onClick={handleSavePrice}
              disabled={!hasChanges || savePricingMutation.isPending}
            >
              {savePricingMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Saving...
                </>
              ) : (
                <>
                  <Save className="h-4 w-4" />
                  Save Changes
                </>
              )}
            </Button>
          </div>
        </div>

        <div className="grid gap-6 md:grid-cols-2">
          <Card className="glass">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <DollarSign className="h-5 w-5 text-primary" />
                Base Price Setting
              </CardTitle>
              <CardDescription>
                Set the base price for AFA registration.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="base-price">Base Price (GHâ‚µ)</Label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground font-medium">
                    GHâ‚µ
                  </span>
                  <Input
                    id="base-price"
                    type="number"
                    step="0.01"
                    placeholder="0.00"
                    value={currentPrice}
                    onChange={(e) => setEditedPrice(e.target.value)}
                    className="pl-12 text-lg bg-input"
                  />
                </div>
              </div>
              
              {basePricing && (
                <div className="p-4 rounded-lg bg-muted/50">
                  <p className="text-sm text-muted-foreground">
                    Current Price: <span className="font-bold text-primary">GHâ‚µ {basePricing.base_price.toFixed(2)}</span>
                  </p>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="glass">
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileText className="h-5 w-5 text-success" />
                Service Information
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                <div className="flex items-center justify-between p-3 rounded-lg bg-background/50">
                  <span className="text-muted-foreground text-sm">Service Type</span>
                  <span className="font-medium text-sm">AFA Registration</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-background/50">
                  <span className="text-muted-foreground text-sm">Status</span>
                  <span className="font-medium text-success text-sm">Active</span>
                </div>
                <div className="flex items-center justify-between p-3 rounded-lg bg-background/50">
                  <span className="text-muted-foreground text-sm">Processing Time</span>
                  <span className="font-medium text-sm">24-48 hours</span>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    );
  }

  const afaFieldLabel =
    "text-[11px] font-semibold uppercase tracking-wide text-[#8a94a6]";
  const afaInput =
    "h-10 rounded-lg border-[#e4e6eb] bg-white text-sm text-[#384152] placeholder:text-[#b0b8c4] focus-visible:ring-[#f97316]/30";

  // Agent / admin registration view
  return (
    <div className="afa-registration-page mx-auto max-w-3xl space-y-4 animate-fade-in pb-4">
      {/* Hero header */}
      <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-[#e8f4fd] via-[#f0f7fc] to-[#f8fafc] px-4 pb-5 pt-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <span className="inline-flex rounded-md bg-[#fff7ed] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#f97316]">
              AFA Registration
            </span>
            <h1 className="mt-2 text-xl font-bold leading-tight text-[#1e2a3b] sm:text-2xl">
              New customer registration
            </h1>
          </div>
          <div className="shrink-0 rounded-xl border border-white/90 bg-white px-3 py-2 shadow-sm">
            <div className="flex items-center gap-2">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#fff7ed]">
                <WalletIcon className="h-4 w-4 text-[#f97316]" />
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#8a94a6]">Wallet</p>
                <p className="text-sm font-bold text-[#1e2a3b]">
                  <span className="text-[13px] font-medium text-[#7b8494]">GHS </span>
                  {walletLoading
                    ? "â€”"
                    : Number(walletBalance ?? 0).toLocaleString("en-US", {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="grid h-auto w-full grid-cols-2 rounded-lg border border-[#e6e9ef] bg-[#f8f9fb] p-1">
          <TabsTrigger
            value="new"
            className="rounded-md py-2 text-sm font-medium data-[state=active]:bg-white data-[state=active]:text-[#f97316] data-[state=active]:shadow-sm"
          >
            New Registration
          </TabsTrigger>
          <TabsTrigger
            value="history"
            className="rounded-md py-2 text-sm font-medium data-[state=active]:bg-white data-[state=active]:text-[#f97316] data-[state=active]:shadow-sm"
          >
            History
            {historyTotal > 0 && (
              <span className="ml-1.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-[#f97316]/10 px-1.5 text-[11px] font-semibold text-[#f97316]">
                {historyTotal}
              </span>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="new" className="mt-4 focus-visible:outline-none">
      <Card className="overflow-hidden rounded-xl border-[#e4e6eb] bg-white shadow-sm">
        <CardHeader className="border-b border-[#e4e6eb] px-4 py-3">
          <CardTitle className="text-base font-semibold text-[#384152]">Registration details</CardTitle>
        </CardHeader>
        <CardContent className="p-4">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="fullName" className={afaFieldLabel}>
                Full name
              </Label>
              <Input
                id="fullName"
                placeholder="Customer full name"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                className={afaInput}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="contact" className={afaFieldLabel}>
                Contact number
              </Label>
              <div className="flex gap-2">
                <div className="flex h-10 w-[72px] shrink-0 items-center justify-center rounded-lg border border-[#e4e6eb] bg-[#f8f9fb] text-sm font-medium text-[#384152]">
                  +233
                </div>
                <Input
                  id="contact"
                  type="tel"
                  placeholder="24 000 0000"
                  inputMode="numeric"
                  value={formData.contact}
                  onChange={(e) =>
                    setFormData({
                      ...formData,
                      contact: e.target.value.replace(/\D/g, "").slice(0, 10),
                    })
                  }
                  className={cn(afaInput, "flex-1")}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className={afaFieldLabel}>Region</Label>
              <Select
                value={formData.region}
                onValueChange={(value) => setFormData({ ...formData, region: value })}
              >
                <SelectTrigger className={afaInput}>
                  <SelectValue placeholder="Select region" />
                </SelectTrigger>
                <SelectContent>
                  {GHANA_REGIONS.map((region) => (
                    <SelectItem key={region} value={region}>
                      {region}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="occupation" className={afaFieldLabel}>
                Occupation
              </Label>
              <Input
                id="occupation"
                value={formData.occupation}
                readOnly
                className={cn(afaInput, "bg-[#f8f9fb] text-[#8a94a6]")}
              />
            </div>

            <div className="space-y-1.5">
              <Label className={afaFieldLabel}>Farm produce</Label>
              <Select
                value={formData.farmProduce}
                onValueChange={(value) => setFormData({ ...formData, farmProduce: value })}
              >
                <SelectTrigger className={afaInput}>
                  <SelectValue placeholder="Select produce" />
                </SelectTrigger>
                <SelectContent>
                  {FARM_PRODUCE.map((produce) => (
                    <SelectItem key={produce} value={produce}>
                      {produce}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label className={afaFieldLabel}>Card type</Label>
              <Select
                value={formData.cardType}
                onValueChange={(value) => setFormData({ ...formData, cardType: value })}
              >
                <SelectTrigger className={afaInput}>
                  <SelectValue placeholder="Select card type" />
                </SelectTrigger>
                <SelectContent>
                  {CARD_TYPES.map((card) => (
                    <SelectItem key={card.value} value={card.value}>
                      {card.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="cardId" className={afaFieldLabel}>
                ID number
              </Label>
              <Input
                id="cardId"
                placeholder="GHA-000000000-0"
                value={formData.cardId}
                onChange={(e) => setFormData({ ...formData, cardId: e.target.value })}
                className={afaInput}
              />
            </div>

            <div className="flex items-center justify-between rounded-lg bg-[#f8f9fb] px-3 py-2.5">
              <span className="text-sm text-[#8a94a6]">Registration price</span>
              <span className="text-sm font-bold text-[#f97316]">
                <span className="text-[13px] font-medium">GHS </span>
                {registrationPrice.toFixed(2)}
              </span>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                type="submit"
                className="h-11 flex-1 rounded-lg bg-[#f97316] text-sm font-semibold text-white hover:bg-[#ea580c]"
                disabled={
                  submitRegistrationMutation.isPending ||
                  !formData.fullName ||
                  !formData.contact ||
                  !formData.region ||
                  !formData.farmProduce ||
                  !formData.cardType ||
                  !formData.cardId
                }
              >
                {submitRegistrationMutation.isPending ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Submitting...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="mr-2 h-4 w-4" />
                    Submit Registration
                  </>
                )}
              </Button>
              <Button
                type="button"
                variant="outline"
                onClick={handleClearForm}
                className="h-11 rounded-lg border-[#e4e6eb] bg-white text-sm font-medium text-[#8a94a6] hover:bg-[#f8f9fb]"
              >
                Clear
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
        </TabsContent>

        <TabsContent value="history" className="mt-4 focus-visible:outline-none">
      <Card className="overflow-hidden rounded-xl border-[#e4e6eb] bg-white shadow-sm">
        <CardHeader className="border-b border-[#e4e6eb] px-4 py-3">
          <CardTitle className="text-base font-semibold text-[#384152]">Registration history</CardTitle>
        </CardHeader>
        <CardContent className="p-0">
          {afaHistoryLoading ? (
            <div className="flex justify-center py-10">
              <Loader2 className="h-6 w-6 animate-spin text-[#f97316]" />
            </div>
          ) : afaHistory?.rows?.length ? (
            <>
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="border-[#e4e6eb] hover:bg-transparent">
                    <TableHead className="text-[10px] font-semibold uppercase tracking-wide text-[#8a94a6]">
                      Customer
                    </TableHead>
                    <TableHead className="text-[10px] font-semibold uppercase tracking-wide text-[#8a94a6]">
                      ID type
                    </TableHead>
                    <TableHead className="text-[10px] font-semibold uppercase tracking-wide text-[#8a94a6]">
                      Amount
                    </TableHead>
                    <TableHead className="text-[10px] font-semibold uppercase tracking-wide text-[#8a94a6]">
                      Status
                    </TableHead>
                    <TableHead className="text-[10px] font-semibold uppercase tracking-wide text-[#8a94a6]">
                      Date
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {afaHistory.rows.map((entry) => (
                    <TableRow
                      key={entry.id}
                      className="cursor-pointer border-[#e4e6eb] hover:bg-[#f8f9fb]"
                      onClick={() => setPreviewRegistration(entry)}
                    >
                      <TableCell className="text-sm font-medium text-[#384152]">
                        {entry.customer_name}
                      </TableCell>
                      <TableCell className="text-sm text-[#8a94a6]">
                        {formatCardTypeLabel(entry.card_type)}
                      </TableCell>
                      <TableCell className="text-sm font-semibold text-[#384152]">
                        <span className="text-[13px] font-medium text-[#7b8494]">GHS </span>
                        {Number(entry.amount ?? 0).toFixed(2)}
                      </TableCell>
                      <TableCell>
                        <AfaStatusBadge status={entry.status} />
                      </TableCell>
                      <TableCell className="text-sm text-[#8a94a6] whitespace-nowrap">
                        {new Date(entry.created_at).toLocaleDateString()}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            {historyTotalPages > 1 && (
              <div className="flex items-center justify-between border-t border-[#e4e6eb] px-4 py-3">
                <p className="text-xs text-[#8a94a6]">
                  Page {historyPage} of {historyTotalPages}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 border-[#e4e6eb]"
                    disabled={historyPage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-8 border-[#e4e6eb]"
                    disabled={historyPage >= historyTotalPages}
                    onClick={() => setHistoryPage((p) => Math.min(historyTotalPages, p + 1))}
                  >
                    <ChevronRight className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            )}
            </>
          ) : (
            <p className="px-4 py-8 text-center text-sm text-[#8a94a6]">No registrations yet.</p>
          )}
        </CardContent>
      </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={!!previewRegistration} onOpenChange={() => setPreviewRegistration(null)}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>AFA Registration Preview</DialogTitle>
            <DialogDescription>
              Full details for this registration request.
            </DialogDescription>
          </DialogHeader>
          {previewRegistration && (
            <div className="space-y-3 text-sm">
              <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/40 px-3 py-2">
                <span className="text-muted-foreground">Registration ID</span>
                <span className="font-mono">#{previewRegistration.id.slice(0, 6).toUpperCase()}</span>
              </div>
              {(() => {
                const detail = getAfaDetails(previewRegistration);
                return (
                  <div className="grid gap-2 sm:grid-cols-2">
                    <div className="rounded-lg border border-border/60 px-3 py-2">
                      <p className="text-xs text-muted-foreground">Full Name</p>
                      <p className="font-medium">{detail.fullName}</p>
                    </div>
                    <div className="rounded-lg border border-border/60 px-3 py-2">
                      <p className="text-xs text-muted-foreground">Contact</p>
                      <p className="font-medium">{detail.contact}</p>
                    </div>
                    <div className="rounded-lg border border-border/60 px-3 py-2">
                      <p className="text-xs text-muted-foreground">Region</p>
                      <p className="font-medium">{detail.region}</p>
                    </div>
                    <div className="rounded-lg border border-border/60 px-3 py-2">
                      <p className="text-xs text-muted-foreground">Occupation</p>
                      <p className="font-medium">{detail.occupation}</p>
                    </div>
                    <div className="rounded-lg border border-border/60 px-3 py-2">
                      <p className="text-xs text-muted-foreground">Card Type</p>
                      <p className="font-medium">{detail.cardType}</p>
                    </div>
                    <div className="rounded-lg border border-border/60 px-3 py-2">
                      <p className="text-xs text-muted-foreground">Card ID</p>
                      <p className="font-medium">{detail.cardId}</p>
                    </div>
                  </div>
                );
              })()}
              <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/40 px-3 py-2">
                <span className="text-muted-foreground">Price</span>
                <span className="font-semibold">GHS {Number(previewRegistration.amount ?? 0).toFixed(2)}</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-border/60 bg-muted/40 px-3 py-2">
                <span className="text-muted-foreground">Submitted</span>
                <span className="font-medium">{new Date(previewRegistration.created_at).toLocaleString()}</span>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default AfaRegistration;


