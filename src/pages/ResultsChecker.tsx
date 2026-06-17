import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useAuditLog } from "@/hooks/useAuditLog";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/hooks/use-toast";
import { 
  GraduationCap, Loader2, Plus, History, Package, Save, Settings2,
  FileText, BarChart3, Upload, TrendingUp, Users, Trash2,
} from "lucide-react";
import { format, subDays, startOfDay, isWithinInterval } from "date-fns";
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, PieChart, Pie, Cell } from "recharts";
import { ResultsCheckerMerchantView } from "@/components/results-checker/ResultsCheckerMerchantView";

interface ResultCheckerPin {
  id: string;
  admin_id: string;
  exam_type: string;
  pin: string;
  serial_number: string;
  price: number;
  status: string;
  sold_to: string | null;
  sold_at: string | null;
  notes: string | null;
  created_at: string;
}

interface ResultCheckerSettings {
  id: string;
  admin_id: string;
  wassce_price: number;
  bece_price: number;
  is_wassce_active: boolean;
  is_bece_active: boolean;
}

interface ResultCheckerSale {
  id: string;
  pin_id: string;
  agent_id: string;
  admin_id: string;
  exam_type: string;
  amount: number;
  created_at: string;
  result_checker_pins?: ResultCheckerPin;
  agent?: { full_name: string | null; email: string };
}

const ResultsChecker = () => {
  const { user, role, profile } = useAuth();
  const queryClient = useQueryClient();
  const { logEvent } = useAuditLog();

  const isSuperAdmin = role === "super_admin";
  const isAgent = !!role && !isSuperAdmin;

  // Look up the platform's Super Admin id — they own the Result Checker stock for all users.
  const { data: superAdminId } = useQuery({
    queryKey: ["platform-super-admin-id"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_platform_super_admin_id");
      if (error) throw error;
      return (data as string | null) || null;
    },
    enabled: isAgent,
  });


  
  const [activeTab, setActiveTab] = useState("stock");
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [isBulkImportOpen, setIsBulkImportOpen] = useState(false);
  const [purchaseDialog, setPurchaseDialog] = useState<{ type: "WASSCE" | "BECE"; price: number } | null>(null);
  const [revealedPins, setRevealedPins] = useState<Set<string>>(new Set());
  const [deleteConfirm, setDeleteConfirm] = useState<ResultCheckerPin | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);
  
  // Add PIN form state
  const [formData, setFormData] = useState({
    exam_type: "WASSCE" as "WASSCE" | "BECE",
    pin: "",
    serial_number: "",
    price: "",
    notes: "",
  });

  // Bulk import state
  const [bulkData, setBulkData] = useState({
    exam_type: "WASSCE" as "WASSCE" | "BECE",
    price: "",
    pins_text: "",
    notes: "",
  });

  // Admin settings state
  const [settingsData, setSettingsData] = useState({
    wassce_price: "",
    bece_price: "",
    is_wassce_active: false,
    is_bece_active: false,
  });

  // ========= QUERIES =========
  
  // Admin: Get PIN stock
  const { data: pins, isLoading: pinsLoading } = useQuery({
    queryKey: ["result-checker-pins", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("result_checker_pins")
        .select("*")
        .eq("admin_id", user?.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as ResultCheckerPin[];
    },
    enabled: !!user?.id && isSuperAdmin,
  });

  // Admin: Get settings
  const { data: adminSettings, isLoading: settingsLoading } = useQuery({
    queryKey: ["result-checker-settings", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_result_checker_settings")
        .select("*")
        .eq("admin_id", user?.id)
        .maybeSingle();
      if (error) throw error;
      if (data) {
        setSettingsData({
          wassce_price: String(data.wassce_price),
          bece_price: String(data.bece_price),
          is_wassce_active: data.is_wassce_active,
          is_bece_active: data.is_bece_active,
        });
      }
      return data as ResultCheckerSettings | null;
    },
    enabled: !!user?.id && isSuperAdmin,
  });

  // Admin: Get sales history
  const { data: sales, isLoading: salesLoading } = useQuery({
    queryKey: ["result-checker-sales", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("result_checker_sales")
        .select(`
          *,
          result_checker_pins (*),
          agent:profiles!result_checker_sales_agent_id_fkey (full_name, email)
        `)
        .eq("admin_id", user?.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id && isSuperAdmin,
  });

  // Agent: Get admin settings (pricing)
  const { data: agentAdminSettings } = useQuery({
    queryKey: ["agent-result-checker-settings", superAdminId],
    queryFn: async () => {
      if (!superAdminId) return null;
      const { data, error } = await supabase
        .from("admin_result_checker_settings")
        .select("*")
        .eq("admin_id", superAdminId)
        .maybeSingle();
      if (error) throw error;
      return data as ResultCheckerSettings | null;
    },
    enabled: !!superAdminId && isAgent,
  });

  // Agent: Get purchased PINs
  const { data: agentPurchases, isLoading: agentPurchasesLoading } = useQuery({
    queryKey: ["agent-purchased-pins", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("result_checker_pins")
        .select("*")
        .eq("sold_to", user?.id)
        .order("sold_at", { ascending: false });
      if (error) throw error;
      return data as ResultCheckerPin[];
    },
    enabled: !!user?.id && isAgent,
  });

  // Agent: Get wallet balance
  const { data: walletBalance } = useQuery({
    queryKey: ["wallet", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wallets")
        .select("balance")
        .eq("user_id", user?.id)
        .single();
      if (error) throw error;
      return data.balance;
    },
    enabled: !!user?.id && isAgent,
  });

  // Agent: Get available stock with prices
  const { data: stockData, isLoading: stockDataLoading } = useQuery({
    queryKey: ["result-checker-stock-data", superAdminId],
    queryFn: async () => {
      if (!superAdminId) return { wassce: [], bece: [] };
      
      const { data: wassceData } = await supabase
        .from("result_checker_pins")
        .select("id, price")
        .eq("admin_id", superAdminId)
        .eq("exam_type", "WASSCE")
        .eq("status", "available");
      
      const { data: beceData } = await supabase
        .from("result_checker_pins")
        .select("id, price")
        .eq("admin_id", superAdminId)
        .eq("exam_type", "BECE")
        .eq("status", "available");
      
      return {
        wassce: wassceData || [],
        bece: beceData || [],
      };
    },
    enabled: !!superAdminId && isAgent,
  });

  // Derive stock counts from available pins; prices from super-admin platform settings
  const stockCounts = {
    wassce: stockData?.wassce.length || 0,
    bece: stockData?.bece.length || 0,
  };

  const stockPrices = {
    wassce:
      agentAdminSettings?.is_wassce_active
        ? Number(agentAdminSettings.wassce_price) || 0
        : 0,
    bece:
      agentAdminSettings?.is_bece_active
        ? Number(agentAdminSettings.bece_price) || 0
        : 0,
  };

  // ========= MUTATIONS =========
  
  // Admin: Add PIN stock
  const addPinMutation = useMutation({
    mutationFn: async (pin: { exam_type: string; pin: string; serial_number: string; price: number; notes: string | null }) => {
      const { data, error } = await supabase
        .from("result_checker_pins")
        .insert({ admin_id: user?.id, ...pin })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast({ title: "PIN added to stock" });
      logEvent({ action: "create", entityType: "result_checker_pin", entityId: data.id });
      queryClient.invalidateQueries({ queryKey: ["result-checker-pins"] });
      setIsAddDialogOpen(false);
      setFormData({ exam_type: "WASSCE", pin: "", serial_number: "", price: "", notes: "" });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Admin: Save settings (syncs pin stock + bumps merchant storefront prices by cost delta)
  const saveSettingsMutation = useMutation({
    mutationFn: async (settings: Partial<ResultCheckerSettings>) => {
      const { data, error } = await supabase.rpc("apply_checker_platform_price_update", {
        p_super_admin_id: user?.id,
        p_wassce_price: settings.wassce_price ?? 0,
        p_bece_price: settings.bece_price ?? 0,
        p_is_wassce_active: settings.is_wassce_active ?? false,
        p_is_bece_active: settings.is_bece_active ?? false,
      });
      if (error) throw error;
      const result = typeof data === "string" ? JSON.parse(data) : data;
      if (result?.success === false) throw new Error(result?.error || "Failed to save settings");
      return settings as ResultCheckerSettings;
    },
    onSuccess: () => {
      toast({ title: "Settings saved", description: "Platform prices updated. Store sell prices adjusted to keep your merchants' margins." });
      queryClient.invalidateQueries({ queryKey: ["result-checker-settings"] });
      queryClient.invalidateQueries({ queryKey: ["agent-result-checker-settings"] });
      queryClient.invalidateQueries({ queryKey: ["result-checker-stock-data"] });
      queryClient.invalidateQueries({ queryKey: ["spp-platform-checker-settings"] });
      queryClient.invalidateQueries({ queryKey: ["spp-merchant-checker-settings"] });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Admin: Bulk import PINs
  const bulkImportMutation = useMutation({
    mutationFn: async ({ exam_type, price, pins }: { exam_type: string; price: number; pins: { pin: string; serial: string }[]; notes: string | null }) => {
      const insertData = pins.map(p => ({
        admin_id: user!.id,
        exam_type,
        pin: p.pin,
        serial_number: p.serial,
        price,
        notes: bulkData.notes.trim() || null,
      }));
      
      const { data, error } = await supabase
        .from("result_checker_pins")
        .insert(insertData)
        .select();
      
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast({ title: "Bulk import successful", description: `${data.length} PINs added to stock` });
      logEvent({ action: "bulk_import", entityType: "result_checker_pin", newData: { count: data.length } });
      queryClient.invalidateQueries({ queryKey: ["result-checker-pins"] });
      setIsBulkImportOpen(false);
      setBulkData({ exam_type: "WASSCE", price: "", pins_text: "", notes: "" });
    },
    onError: (error: Error) => {
      toast({ title: "Import failed", description: error.message, variant: "destructive" });
    },
  });

  // Admin: Delete PIN
  const deletePinMutation = useMutation({
    mutationFn: async (pinId: string) => {
      const { error } = await supabase
        .from("result_checker_pins")
        .delete()
        .eq("id", pinId)
        .eq("admin_id", user?.id)
        .eq("status", "available");
      if (error) throw error;
      return pinId;
    },
    onSuccess: (pinId) => {
      toast({ title: "PIN deleted" });
      logEvent({ action: "delete", entityType: "result_checker_pin", entityId: pinId });
      queryClient.invalidateQueries({ queryKey: ["result-checker-pins"] });
      setDeleteConfirm(null);
    },
    onError: (error: Error) => {
      const message = error.message.includes("foreign key") 
        ? "Cannot delete PIN - it has been sold. Only available PINs can be deleted."
        : error.message;
      toast({ title: "Delete failed", description: message, variant: "destructive" });
    },
  });

  // Agent: Purchase PIN (atomic RPC — debit, claim PIN, credit platform, record sale)
  const purchasePinMutation = useMutation({
    mutationFn: async ({ examType, price }: { examType: string; price: number }) => {
      if ((walletBalance || 0) < price) throw new Error("Insufficient wallet balance");

      const { data, error } = await supabase.rpc("purchase_result_checker_pin", {
        p_exam_type: examType,
      });
      if (error) throw new Error(error.message);

      const result = typeof data === "string" ? JSON.parse(data) : data;
      if (!result?.success) {
        throw new Error(result?.error || "Purchase failed");
      }

      try {
        if (profile.phone_number) {
          await supabase.functions.invoke("send-sms", {
            body: {
              recipient: profile.phone_number,
              message: `You purchased a ${examType} Result Checker PIN for GH₵${Number(result.price || price).toFixed(2)}. Check your app to view PIN details.`,
            },
          });
        }
      } catch {
        console.error("Failed to send buyer SMS");
      }

      if (superAdminId) {
        try {
          const { data: adminProfile } = await supabase
            .from("profiles")
            .select("phone_number, full_name")
            .eq("id", superAdminId)
            .single();

          if (adminProfile?.phone_number) {
            const buyerName = profile.full_name || profile.email || "A merchant";
            await supabase.functions.invoke("send-sms", {
              body: {
                recipient: adminProfile.phone_number,
                message: `${buyerName} purchased a ${examType} Result Checker PIN for GH₵${Number(result.price || price).toFixed(2)}. Amount credited to your wallet.`,
              },
            });
          }
        } catch {
          console.error("Failed to send admin SMS");
        }
      }

      return {
        id: result.pin_id as string,
        exam_type: result.exam_type as "WASSCE" | "BECE",
        pin: result.pin as string,
        serial_number: result.serial_number as string,
        price: Number(result.price || price),
      } as ResultCheckerPin;
    },
    onSuccess: (data) => {
      toast({ title: "PIN purchased successfully!", description: `Your ${data.exam_type} PIN is now available in your history.` });
      logEvent({ action: "purchase", entityType: "result_checker_pin", entityId: data.id });
      queryClient.invalidateQueries({ queryKey: ["agent-purchased-pins"] });
      queryClient.invalidateQueries({ queryKey: ["result-checker-stock-data"] });
      queryClient.invalidateQueries({ queryKey: ["result-checker-pins"] });
      queryClient.invalidateQueries({ queryKey: ["result-checker-sales"] });
      queryClient.invalidateQueries({ queryKey: ["wallet"] });
      queryClient.invalidateQueries({ queryKey: ["wallet-transactions"] });
      setPurchaseDialog(null);
      setActiveTab("history");
    },
    onError: (error: Error) => {
      toast({ title: "Purchase failed", description: error.message, variant: "destructive" });
    },
  });

  // ========= HANDLERS =========

  const handleAddPin = (e: React.FormEvent) => {
    e.preventDefault();
    const price = parseFloat(formData.price);
    if (!formData.pin || !formData.serial_number || isNaN(price) || price <= 0) {
      toast({ title: "Invalid data", description: "Please fill all required fields", variant: "destructive" });
      return;
    }
    addPinMutation.mutate({
      exam_type: formData.exam_type,
      pin: formData.pin.trim(),
      serial_number: formData.serial_number.trim(),
      price,
      notes: formData.notes.trim() || null,
    });
  };

  const handleSaveSettings = () => {
    const wassce_price = parseFloat(settingsData.wassce_price) || 0;
    const bece_price = parseFloat(settingsData.bece_price) || 0;
    saveSettingsMutation.mutate({
      wassce_price,
      bece_price,
      is_wassce_active: settingsData.is_wassce_active,
      is_bece_active: settingsData.is_bece_active,
    });
  };

  const handleBulkImport = (e: React.FormEvent) => {
    e.preventDefault();
    const price = parseFloat(bulkData.price);
    if (isNaN(price) || price <= 0) {
      toast({ title: "Invalid price", variant: "destructive" });
      return;
    }

    // Parse PIN/Serial pairs from text (format: PIN<tab/space>SERIAL per line)
    const lines = bulkData.pins_text.trim().split("\n").filter(line => line.trim());
    const pins: { pin: string; serial: string }[] = [];
    
    for (const line of lines) {
      const parts = line.trim().split(/[\t,\s]+/);
      if (parts.length >= 2) {
        pins.push({ pin: parts[0].trim(), serial: parts[1].trim() });
      }
    }

    if (pins.length === 0) {
      toast({ title: "No valid PINs found", description: "Enter PIN and Serial separated by tab or space, one per line", variant: "destructive" });
      return;
    }

    bulkImportMutation.mutate({
      exam_type: bulkData.exam_type,
      price,
      pins,
      notes: bulkData.notes.trim() || null,
    });
  };

  const toggleRevealPin = (pinId: string) => {
    setRevealedPins((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(pinId)) {
        newSet.delete(pinId);
      } else {
        newSet.add(pinId);
      }
      return newSet;
    });
  };

  const copyToClipboard = async (text: string, fieldId: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(fieldId);
      toast({ title: "Copied!", description: "Copied to clipboard" });
      setTimeout(() => setCopiedField(null), 2000);
    } catch {
      toast({ title: "Copy failed", variant: "destructive" });
    }
  };

  const availablePins = pins?.filter(p => p.status === "available") || [];
  const soldPins = pins?.filter(p => p.status === "sold") || [];

  // ========= ANALYTICS DATA (Admin) =========
  const analyticsData = useMemo(() => {
    if (!sales || sales.length === 0) return null;

    const now = new Date();
    const last7Days = subDays(now, 7);
    const last30Days = subDays(now, 30);

    // Daily sales for last 7 days
    const dailySales: { date: string; sales: number; revenue: number }[] = [];
    for (let i = 6; i >= 0; i--) {
      const day = subDays(now, i);
      const dayStart = startOfDay(day);
      const dayEnd = new Date(dayStart);
      dayEnd.setDate(dayEnd.getDate() + 1);

      const daySales = sales.filter(s => {
        const saleDate = new Date(s.created_at);
        return isWithinInterval(saleDate, { start: dayStart, end: dayEnd });
      });

      dailySales.push({
        date: format(day, "EEE"),
        sales: daySales.length,
        revenue: daySales.reduce((sum, s) => sum + s.amount, 0),
      });
    }

    // Revenue by exam type
    const wassceRevenue = sales.filter(s => s.exam_type === "WASSCE").reduce((sum, s) => sum + s.amount, 0);
    const beceRevenue = sales.filter(s => s.exam_type === "BECE").reduce((sum, s) => sum + s.amount, 0);
    const revenueByType = [
      { name: "WASSCE", value: wassceRevenue, color: "hsl(var(--primary))" },
      { name: "BECE", value: beceRevenue, color: "hsl(var(--secondary))" },
    ].filter(r => r.value > 0);

    // Top agents
    const agentSales: Record<string, { name: string; sales: number; revenue: number }> = {};
    for (const sale of sales) {
      const agentId = sale.agent_id;
      const agentName = sale.agent?.full_name || sale.agent?.email || "Unknown";
      if (!agentSales[agentId]) {
        agentSales[agentId] = { name: agentName, sales: 0, revenue: 0 };
      }
      agentSales[agentId].sales++;
      agentSales[agentId].revenue += sale.amount;
    }
    const topAgents = Object.values(agentSales).sort((a, b) => b.revenue - a.revenue).slice(0, 5);

    // Weekly stats
    const weeklySales = sales.filter(s => new Date(s.created_at) >= last7Days);
    const weeklyRevenue = weeklySales.reduce((sum, s) => sum + s.amount, 0);

    // Monthly stats
    const monthlySales = sales.filter(s => new Date(s.created_at) >= last30Days);
    const monthlyRevenue = monthlySales.reduce((sum, s) => sum + s.amount, 0);

    return {
      dailySales,
      revenueByType,
      topAgents,
      weeklySales: weeklySales.length,
      weeklyRevenue,
      monthlySales: monthlySales.length,
      monthlyRevenue,
      totalSales: sales.length,
      totalRevenue: sales.reduce((sum, s) => sum + s.amount, 0),
    };
  }, [sales]);

  // ========= ADMIN VIEW =========
  if (isSuperAdmin) {
    return (
      <div className="results-checker-sneat-page space-y-4 sm:space-y-5 px-1 sm:px-0 animate-fade-in pb-2">
        <div className="relative overflow-hidden rounded-xl bg-gradient-to-b from-[#e8f4fd] via-[#f0f7fc] to-[#f8fafc] px-4 pb-5 pt-4">
          <span className="inline-flex rounded-md bg-[#fff7ed] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#f97316]">
            Products &amp; Pricing
          </span>
          <h1 className="mt-2 text-xl font-bold leading-tight text-[#1e2a3b] sm:text-2xl">
            Result Checker PINs
          </h1>
          <p className="mt-1 text-sm text-[#8a94a6]">
            Manage WAEC stock, pricing, sales analytics, and settings
          </p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="rc-admin-tabs w-full h-auto bg-transparent p-0 border-0 shadow-none">
            <TabsTrigger value="analytics" className="rc-admin-tab">
              <BarChart3 className="h-4 w-4" />
              <span>Analytics</span>
            </TabsTrigger>
            <TabsTrigger value="stock" className="rc-admin-tab">
              <Package className="h-4 w-4" />
              <span>Stock ({availablePins.length})</span>
            </TabsTrigger>
            <TabsTrigger value="sales" className="rc-admin-tab">
              <History className="h-4 w-4" />
              <span>Sales ({soldPins.length})</span>
            </TabsTrigger>
            <TabsTrigger value="settings" className="rc-admin-tab">
              <Settings2 className="h-4 w-4" />
              <span>Settings</span>
            </TabsTrigger>
          </TabsList>

          {/* Analytics Tab */}
          <TabsContent value="analytics" className="space-y-4">
            {salesLoading ? (
              <div className="flex justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : !analyticsData || analyticsData.totalSales === 0 ? (
              <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-12">
                  <BarChart3 className="h-16 w-16 text-muted-foreground mb-4" />
                  <h3 className="text-lg font-semibold mb-2">No Sales Data Yet</h3>
                  <p className="text-muted-foreground">Analytics will appear once you have sales</p>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Summary Cards */}
                <div className="grid gap-3 sm:gap-4 grid-cols-2 lg:grid-cols-4">
                  <Card className="glass">
                    <CardContent className="p-3 sm:pt-6 sm:p-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs sm:text-sm text-muted-foreground">Weekly Sales</p>
                          <p className="text-lg sm:text-2xl font-bold">{analyticsData.weeklySales}</p>
                        </div>
                        <TrendingUp className="h-6 w-6 sm:h-8 sm:w-8 text-primary opacity-50" />
                      </div>
                    </CardContent>
                  </Card>
                  <Card className="glass">
                    <CardContent className="p-3 sm:pt-6 sm:p-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs sm:text-sm text-muted-foreground">Weekly Revenue</p>
                          <p className="text-lg sm:text-2xl font-bold text-green-600">GH₵{analyticsData.weeklyRevenue.toFixed(2)}</p>
                        </div>
                        <TrendingUp className="h-6 w-6 sm:h-8 sm:w-8 text-green-500 opacity-50" />
                      </div>
                    </CardContent>
                  </Card>
                  <Card className="glass">
                    <CardContent className="p-3 sm:pt-6 sm:p-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs sm:text-sm text-muted-foreground">Total Sales</p>
                          <p className="text-lg sm:text-2xl font-bold">{analyticsData.totalSales}</p>
                        </div>
                        <Package className="h-6 w-6 sm:h-8 sm:w-8 text-primary opacity-50" />
                      </div>
                    </CardContent>
                  </Card>
                  <Card className="glass">
                    <CardContent className="p-3 sm:pt-6 sm:p-6">
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="text-xs sm:text-sm text-muted-foreground">Total Revenue</p>
                          <p className="text-lg sm:text-2xl font-bold text-green-600">GH₵{analyticsData.totalRevenue.toFixed(2)}</p>
                        </div>
                        <TrendingUp className="h-6 w-6 sm:h-8 sm:w-8 text-green-500 opacity-50" />
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* Charts Row */}
                <div className="grid gap-3 sm:gap-4 grid-cols-1 md:grid-cols-2">
                  {/* Daily Sales Chart */}
                  <Card className="glass">
                    <CardHeader className="p-3 sm:p-6 pb-2 sm:pb-2">
                      <CardTitle className="text-sm sm:text-lg">Daily Sales (Last 7 Days)</CardTitle>
                    </CardHeader>
                    <CardContent className="p-2 sm:p-6 pt-0">
                      <div className="h-[180px] sm:h-[250px]">
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart data={analyticsData.dailySales}>
                            <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                            <XAxis dataKey="date" fontSize={10} tick={{ fontSize: 10 }} />
                            <YAxis fontSize={10} tick={{ fontSize: 10 }} width={30} />
                            <Tooltip 
                              contentStyle={{ backgroundColor: 'hsl(var(--card))', borderColor: 'hsl(var(--border))', fontSize: '12px' }}
                              formatter={(value, name) => [name === 'revenue' ? `GH₵${Number(value).toFixed(2)}` : value, name === 'revenue' ? 'Revenue' : 'Sales']}
                            />
                            <Bar dataKey="sales" fill="hsl(var(--primary))" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    </CardContent>
                  </Card>

                  {/* Revenue by Type */}
                  <Card className="glass">
                    <CardHeader className="p-3 sm:p-6 pb-2 sm:pb-2">
                      <CardTitle className="text-sm sm:text-lg">Revenue by Exam Type</CardTitle>
                    </CardHeader>
                    <CardContent className="p-2 sm:p-6 pt-0">
                      <div className="h-[180px] sm:h-[250px] flex items-center justify-center">
                        {analyticsData.revenueByType.length > 0 ? (
                          <ResponsiveContainer width="100%" height="100%">
                            <PieChart>
                              <Pie
                                data={analyticsData.revenueByType}
                                cx="50%"
                                cy="50%"
                                innerRadius={40}
                                outerRadius={60}
                                paddingAngle={5}
                                dataKey="value"
                                label={({ name, value }) => `${name}: GH₵${value.toFixed(0)}`}
                              >
                                {analyticsData.revenueByType.map((entry, index) => (
                                  <Cell key={`cell-${index}`} fill={entry.color} />
                                ))}
                              </Pie>
                              <Tooltip formatter={(value) => `GH₵${Number(value).toFixed(2)}`} />
                            </PieChart>
                          </ResponsiveContainer>
                        ) : (
                          <p className="text-muted-foreground">No data</p>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                </div>

                {/* Top Agents */}
                <Card className="glass">
                  <CardHeader className="p-3 sm:p-6">
                    <CardTitle className="text-sm sm:text-lg flex items-center gap-2">
                      <Users className="h-4 w-4 sm:h-5 sm:w-5" />
                      Top Performing Agents
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0 sm:p-6 sm:pt-0">
                    {analyticsData.topAgents.length === 0 ? (
                      <p className="text-muted-foreground text-center py-4 text-sm">No agent sales yet</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <Table>
                          <TableHeader>
                            <TableRow>
                              <TableHead className="text-xs sm:text-sm">#</TableHead>
                              <TableHead className="text-xs sm:text-sm">Agent</TableHead>
                              <TableHead className="text-right text-xs sm:text-sm">Sales</TableHead>
                              <TableHead className="text-right text-xs sm:text-sm">Revenue</TableHead>
                            </TableRow>
                          </TableHeader>
                          <TableBody>
                            {analyticsData.topAgents.map((agent, i) => (
                              <TableRow key={i}>
                                <TableCell className="py-2 sm:py-4">
                                  <Badge variant={i === 0 ? "default" : "secondary"} className="text-xs">#{i + 1}</Badge>
                                </TableCell>
                                <TableCell className="font-medium text-xs sm:text-sm py-2 sm:py-4 max-w-[100px] sm:max-w-none truncate">{agent.name}</TableCell>
                                <TableCell className="text-right text-xs sm:text-sm py-2 sm:py-4">{agent.sales}</TableCell>
                                <TableCell className="text-right text-green-600 font-medium text-xs sm:text-sm py-2 sm:py-4">
                                  GH₵{agent.revenue.toFixed(2)}
                                </TableCell>
                              </TableRow>
                            ))}
                          </TableBody>
                        </Table>
                      </div>
                    )}
                  </CardContent>
                </Card>
              </>
            )}
          </TabsContent>

          {/* Stock Tab */}
          <TabsContent value="stock" className="space-y-3 sm:space-y-4">
            <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-3 sm:gap-4">
              <div className="flex flex-wrap gap-2 sm:gap-4">
                <Badge variant="outline" className="py-1.5 sm:py-2 px-2.5 sm:px-4 text-xs sm:text-sm">
                  <GraduationCap className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1.5 sm:mr-2" />
                  WASSCE: {pins?.filter(p => p.exam_type === "WASSCE" && p.status === "available").length || 0}
                </Badge>
                <Badge variant="outline" className="py-1.5 sm:py-2 px-2.5 sm:px-4 text-xs sm:text-sm">
                  <FileText className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1.5 sm:mr-2" />
                  BECE: {pins?.filter(p => p.exam_type === "BECE" && p.status === "available").length || 0}
                </Badge>
              </div>
              <div className="flex gap-2 w-full sm:w-auto">
                <Button variant="outline" onClick={() => setIsBulkImportOpen(true)} className="flex-1 sm:flex-none h-9 sm:h-10 text-xs sm:text-sm">
                  <Upload className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1.5 sm:mr-2" />Bulk Import
                </Button>
                <Button variant="glow" onClick={() => setIsAddDialogOpen(true)} className="flex-1 sm:flex-none h-9 sm:h-10 text-xs sm:text-sm">
                  <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1.5 sm:mr-2" />Add PIN
                </Button>
              </div>
            </div>

            {pinsLoading ? (
              <div className="flex justify-center py-8 sm:py-12">
                <Loader2 className="h-6 w-6 sm:h-8 sm:w-8 animate-spin text-primary" />
              </div>
            ) : availablePins.length === 0 ? (
              <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-8 sm:py-12 px-4">
                  <Package className="h-12 w-12 sm:h-16 sm:w-16 text-muted-foreground mb-3 sm:mb-4" />
                  <h3 className="text-base sm:text-lg font-semibold mb-2 text-center">No PINs in Stock</h3>
                  <p className="text-sm text-muted-foreground mb-4 text-center">Add result checker PINs to start selling</p>
                  <Button variant="outline" onClick={() => setIsAddDialogOpen(true)} className="h-9 sm:h-10 text-xs sm:text-sm">
                    <Plus className="h-3.5 w-3.5 sm:h-4 sm:w-4 mr-1.5 sm:mr-2" />Add First PIN
                  </Button>
                </CardContent>
              </Card>
            ) : (
              <Card className="glass">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Type</TableHead>
                      <TableHead>PIN</TableHead>
                      <TableHead>Serial</TableHead>
                      <TableHead>Price</TableHead>
                      <TableHead>Notes</TableHead>
                      <TableHead>Added</TableHead>
                      <TableHead className="w-[50px]"></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {availablePins.map((pin) => (
                      <TableRow key={pin.id}>
                        <TableCell>
                          <Badge variant={pin.exam_type === "WASSCE" ? "default" : "secondary"}>
                            {pin.exam_type}
                          </Badge>
                        </TableCell>
                        <TableCell className="font-mono">{pin.pin}</TableCell>
                        <TableCell className="font-mono">{pin.serial_number}</TableCell>
                        <TableCell>GH₵ {pin.price.toFixed(2)}</TableCell>
                        <TableCell className="max-w-[150px] truncate text-muted-foreground">
                          {pin.notes || "-"}
                        </TableCell>
                        <TableCell className="text-muted-foreground">
                          {format(new Date(pin.created_at), "MMM d, yyyy")}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive hover:text-destructive hover:bg-destructive/10"
                            onClick={() => setDeleteConfirm(pin)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Card>
            )}
          </TabsContent>

          {/* Sales Tab */}
          <TabsContent value="sales" className="space-y-3 sm:space-y-4">
            {salesLoading ? (
              <div className="flex justify-center py-8 sm:py-12">
                <Loader2 className="h-6 w-6 sm:h-8 sm:w-8 animate-spin text-primary" />
              </div>
            ) : sales?.length === 0 ? (
              <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-8 sm:py-12">
                  <History className="h-12 w-12 sm:h-16 sm:w-16 text-muted-foreground mb-3 sm:mb-4" />
                  <p className="text-sm sm:text-base text-muted-foreground">No sales yet</p>
                </CardContent>
              </Card>
            ) : (
              <>
                {/* Mobile Card View */}
                <div className="sm:hidden space-y-3">
                  {sales?.map((sale) => (
                    <Card key={sale.id} className="glass">
                      <CardContent className="p-3">
                        <div className="flex items-start justify-between mb-2">
                          <Badge variant={sale.exam_type === "WASSCE" ? "default" : "secondary"} className="text-xs">
                            {sale.exam_type}
                          </Badge>
                          <span className="font-medium text-green-600 text-sm">+GH₵{sale.amount.toFixed(2)}</span>
                        </div>
                        <div className="space-y-1.5 text-xs">
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Agent:</span>
                            <span className="font-medium truncate max-w-[140px]">{sale.agent?.full_name || sale.agent?.email}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">PIN:</span>
                            <span className="font-mono">{sale.result_checker_pins?.pin}</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-muted-foreground">Serial:</span>
                            <span className="font-mono">{sale.result_checker_pins?.serial_number}</span>
                          </div>
                          <div className="flex justify-between text-muted-foreground">
                            <span>Date:</span>
                            <span>{format(new Date(sale.created_at), "MMM d, yyyy HH:mm")}</span>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>

                {/* Desktop Table View */}
                <Card className="glass hidden sm:block">
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead className="text-xs sm:text-sm">Type</TableHead>
                          <TableHead className="text-xs sm:text-sm">Agent</TableHead>
                          <TableHead className="text-xs sm:text-sm">Amount</TableHead>
                          <TableHead className="text-xs sm:text-sm">PIN</TableHead>
                          <TableHead className="text-xs sm:text-sm">Serial</TableHead>
                          <TableHead className="text-xs sm:text-sm">Date</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sales?.map((sale) => (
                          <TableRow key={sale.id}>
                            <TableCell className="py-2 sm:py-4">
                              <Badge variant={sale.exam_type === "WASSCE" ? "default" : "secondary"} className="text-xs">
                                {sale.exam_type}
                              </Badge>
                            </TableCell>
                            <TableCell className="text-xs sm:text-sm py-2 sm:py-4 max-w-[120px] truncate">{sale.agent?.full_name || sale.agent?.email}</TableCell>
                            <TableCell className="font-medium text-green-600 text-xs sm:text-sm py-2 sm:py-4">
                              +GH₵ {sale.amount.toFixed(2)}
                            </TableCell>
                            <TableCell className="font-mono text-xs py-2 sm:py-4">{sale.result_checker_pins?.pin}</TableCell>
                            <TableCell className="font-mono text-xs py-2 sm:py-4">{sale.result_checker_pins?.serial_number}</TableCell>
                            <TableCell className="text-muted-foreground text-xs sm:text-sm py-2 sm:py-4">
                              {format(new Date(sale.created_at), "MMM d, yyyy HH:mm")}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                </Card>
              </>
            )}
          </TabsContent>

          {/* Settings Tab */}
          <TabsContent value="settings" className="space-y-3 sm:space-y-4">
            <Card className="glass">
              <CardHeader className="p-3 sm:p-6">
                <CardTitle className="text-base sm:text-lg">Pricing & Activation</CardTitle>
              </CardHeader>
              <CardContent className="p-3 sm:p-6 pt-0 sm:pt-0 space-y-4 sm:space-y-6">
                {/* WASSCE Settings */}
                <div className="p-3 sm:p-4 rounded-lg bg-muted/50 space-y-3 sm:space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-0">
                    <div>
                      <h4 className="font-medium text-sm sm:text-base">WASSCE Result Checker</h4>
                      <p className="text-xs sm:text-sm text-muted-foreground">West African Senior School Certificate Examination</p>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3">
                      <Switch
                        checked={settingsData.is_wassce_active}
                        onCheckedChange={(checked) => setSettingsData({ ...settingsData, is_wassce_active: checked })}
                      />
                      <Badge variant={settingsData.is_wassce_active ? "default" : "secondary"} className="text-xs">
                        {settingsData.is_wassce_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 sm:gap-4">
                    <Label className="w-20 sm:w-24 text-xs sm:text-sm">Price (GH₵)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={settingsData.wassce_price}
                      onChange={(e) => setSettingsData({ ...settingsData, wassce_price: e.target.value })}
                      className="bg-input w-28 sm:w-32 h-9 sm:h-10 text-sm"
                    />
                  </div>
                </div>

                {/* BECE Settings */}
                <div className="p-3 sm:p-4 rounded-lg bg-muted/50 space-y-3 sm:space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 sm:gap-0">
                    <div>
                      <h4 className="font-medium text-sm sm:text-base">BECE Result Checker</h4>
                      <p className="text-xs sm:text-sm text-muted-foreground">Basic Education Certificate Examination</p>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3">
                      <Switch
                        checked={settingsData.is_bece_active}
                        onCheckedChange={(checked) => setSettingsData({ ...settingsData, is_bece_active: checked })}
                      />
                      <Badge variant={settingsData.is_bece_active ? "default" : "secondary"} className="text-xs">
                        {settingsData.is_bece_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </div>
                  <div className="flex items-center gap-3 sm:gap-4">
                    <Label className="w-20 sm:w-24 text-xs sm:text-sm">Price (GH₵)</Label>
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      value={settingsData.bece_price}
                      onChange={(e) => setSettingsData({ ...settingsData, bece_price: e.target.value })}
                      className="bg-input w-28 sm:w-32 h-9 sm:h-10 text-sm"
                    />
                  </div>
                </div>

                <Button
                  variant="glow"
                  onClick={handleSaveSettings}
                  disabled={saveSettingsMutation.isPending}
                  className="w-full sm:w-auto h-9 sm:h-10 text-sm"
                >
                  {saveSettingsMutation.isPending ? (
                    <><Loader2 className="h-3.5 w-3.5 sm:h-4 sm:w-4 animate-spin" />Saving...</>
                  ) : (
                    <><Save className="h-3.5 w-3.5 sm:h-4 sm:w-4" />Save Settings</>
                  )}
                </Button>
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>

        {/* Add PIN Dialog */}
        <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
          <DialogContent className="glass">
            <DialogHeader>
              <DialogTitle>Add Result Checker PIN</DialogTitle>
              <DialogDescription>
                Add a new PIN and serial number to your stock
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleAddPin} className="space-y-4">
              <div className="space-y-2">
                <Label>Exam Type *</Label>
                <Select
                  value={formData.exam_type}
                  onValueChange={(v) => setFormData({ ...formData, exam_type: v as "WASSCE" | "BECE" })}
                >
                  <SelectTrigger className="bg-input">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WASSCE">WASSCE</SelectItem>
                    <SelectItem value="BECE">BECE</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>PIN *</Label>
                <Input
                  value={formData.pin}
                  onChange={(e) => setFormData({ ...formData, pin: e.target.value })}
                  placeholder="Enter PIN"
                  className="bg-input font-mono"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Serial Number *</Label>
                <Input
                  value={formData.serial_number}
                  onChange={(e) => setFormData({ ...formData, serial_number: e.target.value })}
                  placeholder="Enter serial number"
                  className="bg-input font-mono"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Price (GH₵) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={formData.price}
                  onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                  placeholder="0.00"
                  className="bg-input"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>Notes (optional)</Label>
                <Textarea
                  value={formData.notes}
                  onChange={(e) => setFormData({ ...formData, notes: e.target.value })}
                  placeholder="e.g. Batch reference, supplier info"
                  className="bg-input"
                  rows={2}
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setIsAddDialogOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="glow" disabled={addPinMutation.isPending}>
                  {addPinMutation.isPending ? (
                    <><Loader2 className="h-4 w-4 animate-spin" />Adding...</>
                  ) : "Add PIN"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Bulk Import Dialog */}
        <Dialog open={isBulkImportOpen} onOpenChange={setIsBulkImportOpen}>
          <DialogContent className="glass max-w-lg">
            <DialogHeader>
              <DialogTitle>Bulk Import PINs</DialogTitle>
              <DialogDescription>
                Import multiple PINs at once from CSV or text input
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleBulkImport} className="space-y-4">
              <div className="space-y-2">
                <Label>Exam Type *</Label>
                <Select
                  value={bulkData.exam_type}
                  onValueChange={(v) => setBulkData({ ...bulkData, exam_type: v as "WASSCE" | "BECE" })}
                >
                  <SelectTrigger className="bg-input">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="WASSCE">WASSCE</SelectItem>
                    <SelectItem value="BECE">BECE</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Price per PIN (GH₵) *</Label>
                <Input
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={bulkData.price}
                  onChange={(e) => setBulkData({ ...bulkData, price: e.target.value })}
                  placeholder="0.00"
                  className="bg-input"
                  required
                />
              </div>
              <div className="space-y-2">
                <Label>PINs & Serial Numbers *</Label>
                <Textarea
                  value={bulkData.pins_text}
                  onChange={(e) => setBulkData({ ...bulkData, pins_text: e.target.value })}
                  placeholder={"Enter one PIN per line:\nPIN1    SERIAL1\nPIN2    SERIAL2\n\nSeparate PIN and Serial with tab, comma, or space"}
                  className="bg-input font-mono text-sm"
                  rows={8}
                  required
                />
                <p className="text-xs text-muted-foreground">
                  Format: PIN SERIAL (one per line, separated by tab, comma, or space)
                </p>
              </div>
              <div className="space-y-2">
                <Label>Batch Notes (optional)</Label>
                <Input
                  value={bulkData.notes}
                  onChange={(e) => setBulkData({ ...bulkData, notes: e.target.value })}
                  placeholder="e.g. Batch #123 from supplier"
                  className="bg-input"
                />
              </div>
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setIsBulkImportOpen(false)}>
                  Cancel
                </Button>
                <Button type="submit" variant="glow" disabled={bulkImportMutation.isPending}>
                  {bulkImportMutation.isPending ? (
                    <><Loader2 className="h-4 w-4 animate-spin" />Importing...</>
                  ) : (
                    <><Upload className="h-4 w-4" />Import PINs</>
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        {/* Delete Confirmation Dialog */}
        <AlertDialog open={!!deleteConfirm} onOpenChange={() => setDeleteConfirm(null)}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete PIN</AlertDialogTitle>
              <AlertDialogDescription>
                Are you sure you want to delete this {deleteConfirm?.exam_type} PIN? This action cannot be undone.
                <div className="mt-3 p-3 rounded bg-muted font-mono text-sm">
                  <p>PIN: {deleteConfirm?.pin}</p>
                  <p>Serial: {deleteConfirm?.serial_number}</p>
                </div>
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => deleteConfirm && deletePinMutation.mutate(deleteConfirm.id)}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                disabled={deletePinMutation.isPending}
              >
                {deletePinMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 animate-spin mr-2" />Deleting...</>
                ) : "Delete PIN"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  // ========= AGENT / MERCHANT VIEW =========
  if (isAgent) {
    return (
      <ResultsCheckerMerchantView
        activeTab={activeTab}
        onTabChange={setActiveTab}
        stockCounts={stockCounts}
        stockPrices={stockPrices}
        stockLoading={stockDataLoading || !superAdminId}
        walletBalance={walletBalance}
        agentPurchases={agentPurchases}
        agentPurchasesLoading={agentPurchasesLoading}
        revealedPins={revealedPins}
        onToggleRevealPin={toggleRevealPin}
        onCopy={copyToClipboard}
        copiedField={copiedField}
        purchaseDialog={purchaseDialog}
        onPurchaseDialogChange={() => setPurchaseDialog(null)}
        onOpenPurchase={(type, price) => setPurchaseDialog({ type, price })}
        purchasePinMutation={purchasePinMutation}
      />
    );
  }

  // ========= FALLBACK VIEW =========
  return (
    <div className="results-checker-sneat-page mx-auto max-w-3xl space-y-4 animate-fade-in pb-4">
      <div className="rounded-xl bg-gradient-to-b from-[#e8f4fd] via-[#f0f7fc] to-[#f8fafc] px-4 pb-5 pt-4">
        <span className="inline-flex rounded-md bg-[#fff7ed] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-[#f97316]">
          Results Checker
        </span>
        <h1 className="mt-2 text-xl font-bold leading-tight text-[#1e2a3b] sm:text-2xl">Results Checker</h1>
        <p className="mt-1 text-sm text-[#8a94a6]">
          Sign in as a merchant or super admin to use this feature.
        </p>
      </div>
      <div className="rounded-xl border border-[#e4e6eb] bg-white p-8 text-center shadow-sm">
        <GraduationCap className="mx-auto h-12 w-12 text-[#f97316] opacity-80" />
        <p className="mt-4 max-w-md mx-auto text-sm text-[#697a8d]">
          Merchants purchase WASSCE and BECE checker PINs from Buy Offers. Super admins manage stock and pricing.
        </p>
      </div>
    </div>
  );
};

export default ResultsChecker;
