import { useState, useEffect } from "react";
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
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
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
import { toast } from "@/hooks/use-toast";
import { 
  Play, Music, Tv, Save, Loader2, Plus, Trash2, Edit2, 
  Upload, Image, Clock, CheckCircle2, XCircle, AlertCircle,
  Calendar, Timer, RefreshCw, Eye
} from "lucide-react";
import { format, formatDistanceToNow, differenceInDays, addDays } from "date-fns";

// Preset streaming services list
const PRESET_SERVICES = [
  "Netflix", "Spotify", "Disney+", "Apple TV+", "Amazon Prime Video",
  "YouTube Premium", "Hulu", "HBO Max", "Paramount+", "Crunchyroll",
  "Deezer", "Showmax", "iQIYI", "Rakuten Viki", "Tidal", "Audiomack+",
  "SoundCloud Go+", "Apple Music", "Amazon Music Unlimited", "Peacock",
  "ESPN+", "DAZN"
];

const SERVICE_COLORS: Record<string, { color: string; bgColor: string }> = {
  netflix: { color: "text-red-500", bgColor: "bg-red-500/20" },
  spotify: { color: "text-green-500", bgColor: "bg-green-500/20" },
  "disney+": { color: "text-blue-500", bgColor: "bg-blue-500/20" },
  "apple tv+": { color: "text-gray-500", bgColor: "bg-gray-500/20" },
  "amazon prime video": { color: "text-blue-400", bgColor: "bg-blue-400/20" },
  "youtube premium": { color: "text-red-600", bgColor: "bg-red-600/20" },
  hulu: { color: "text-lime-500", bgColor: "bg-lime-500/20" },
  "hbo max": { color: "text-purple-500", bgColor: "bg-purple-500/20" },
  "paramount+": { color: "text-blue-600", bgColor: "bg-blue-600/20" },
  crunchyroll: { color: "text-orange-500", bgColor: "bg-orange-500/20" },
  deezer: { color: "text-pink-500", bgColor: "bg-pink-500/20" },
  showmax: { color: "text-red-400", bgColor: "bg-red-400/20" },
  tidal: { color: "text-cyan-500", bgColor: "bg-cyan-500/20" },
  "apple music": { color: "text-pink-600", bgColor: "bg-pink-600/20" },
};

interface StreamingProduct {
  id: string;
  name: string;
  description: string | null;
  type: string;
  duration_days: number;
  thumbnail_url: string | null;
  is_active: boolean;
}

interface StreamingPricing {
  id: string;
  product_id: string;
  admin_id: string;
  price: number;
  is_active: boolean;
}

interface StreamingSubscription {
  id: string;
  agent_id: string;
  product_id: string;
  admin_id: string;
  price_at_request: number;
  request_status: string;
  request_created_at: string;
  approved_at: string | null;
  rejected_at: string | null;
  rejection_reason: string | null;
  subscription_status: string;
  start_date: string | null;
  expiry_date: string | null;
  streaming_products?: StreamingProduct;
  profiles?: { full_name: string | null; email: string; avatar_url: string | null };
}

const getServiceColors = (name: string) => {
  const key = name.toLowerCase();
  return SERVICE_COLORS[key] || { color: "text-primary", bgColor: "bg-primary/20" };
};

const StreamingServices = () => {
  const { user, role, profile } = useAuth();
  const queryClient = useQueryClient();
  const { logEvent } = useAuditLog();
  
  // State
  const [editedPrices, setEditedPrices] = useState<Record<string, string>>({});
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StreamingProduct | null>(null);
  const [selectedService, setSelectedService] = useState<string>("preset");
  const [customServiceName, setCustomServiceName] = useState("");
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const [requestDialogProduct, setRequestDialogProduct] = useState<StreamingProduct | null>(null);
  const [approvalDialog, setApprovalDialog] = useState<{ subscription: StreamingSubscription; action: "approve" | "reject" } | null>(null);
  const [rejectionReason, setRejectionReason] = useState("");
  const [activeTab, setActiveTab] = useState("services");
  const [extendDialog, setExtendDialog] = useState<StreamingSubscription | null>(null);
  const [extendDays, setExtendDays] = useState("7");
  const [cancelDialog, setCancelDialog] = useState<StreamingSubscription | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  
  const [formData, setFormData] = useState({
    presetName: "",
    description: "",
    price: "",
    is_active: true,
  });

  // Queries
  const { data: products, isLoading: productsLoading } = useQuery({
    queryKey: ["streaming-products"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("streaming_products")
        .select("*")
        .order("name", { ascending: true });
      if (error) throw error;
      return data as StreamingProduct[];
    },
  });

  const { data: pricing, isLoading: pricingLoading } = useQuery({
    queryKey: ["streaming-pricing", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("streaming_product_pricing")
        .select("*")
        .eq("admin_id", user?.id);
      if (error) throw error;
      return data as StreamingPricing[];
    },
    enabled: role === "admin",
  });

  // Fetch subscriptions based on role
  const { data: subscriptions, isLoading: subscriptionsLoading } = useQuery({
    queryKey: ["streaming-subscriptions", user?.id, role],
    queryFn: async () => {
      let query = supabase
        .from("streaming_subscriptions")
        .select(`
          *,
          streaming_products(*),
          profiles!streaming_subscriptions_agent_id_fkey(full_name, email, avatar_url)
        `)
        .order("created_at", { ascending: false });

      if (role === "agent") {
        query = query.eq("agent_id", user?.id);
      } else if (role === "admin") {
        query = query.eq("admin_id", user?.id);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as StreamingSubscription[];
    },
    enabled: !!user?.id,
  });

  // Get agent's admin pricing
  const { data: agentAdminPricing } = useQuery({
    queryKey: ["agent-admin-streaming-pricing", profile?.parent_id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("streaming_product_pricing")
        .select("*")
        .eq("admin_id", profile?.parent_id);
      if (error) throw error;
      return data as StreamingPricing[];
    },
    enabled: role === "agent" && !!profile?.parent_id,
  });

  // Check for expired subscriptions on mount
  useEffect(() => {
    const expireSubscriptions = async () => {
      await supabase.rpc("expire_streaming_subscriptions");
    };
    expireSubscriptions();
  }, []);

  // Mutations
  const createProductMutation = useMutation({
    mutationFn: async (product: { name: string; description: string | null; type: string; duration_days: number; thumbnail_url: string | null; is_active: boolean }) => {
      // Check for duplicate name
      const { data: existing } = await supabase
        .from("streaming_products")
        .select("id")
        .ilike("name", product.name)
        .single();
      
      if (existing) {
        throw new Error("A streaming service with this name already exists");
      }

      const { data, error } = await supabase.from("streaming_products").insert(product).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast({ title: "Streaming service created" });
      logEvent({ action: "create", entityType: "streaming_product", entityId: data.id, newData: data });
      queryClient.invalidateQueries({ queryKey: ["streaming-products"] });
      closeDialog();
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const updateProductMutation = useMutation({
    mutationFn: async ({ id, ...product }: Partial<StreamingProduct> & { id: string }) => {
      // Check for duplicate name (excluding current)
      if (product.name) {
        const { data: existing } = await supabase
          .from("streaming_products")
          .select("id")
          .ilike("name", product.name)
          .neq("id", id)
          .single();
        
        if (existing) {
          throw new Error("A streaming service with this name already exists");
        }
      }

      const { data, error } = await supabase.from("streaming_products").update(product).eq("id", id).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast({ title: "Streaming service updated" });
      logEvent({ action: "update", entityType: "streaming_product", entityId: data.id, newData: data });
      queryClient.invalidateQueries({ queryKey: ["streaming-products"] });
      closeDialog();
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteProductMutation = useMutation({
    mutationFn: async (id: string) => {
      // Check for active subscriptions
      const { data: activeSubscriptions } = await supabase
        .from("streaming_subscriptions")
        .select("id")
        .eq("product_id", id)
        .in("subscription_status", ["active", "pending"]);
      
      if (activeSubscriptions && activeSubscriptions.length > 0) {
        throw new Error("Cannot delete: This service has active or pending subscriptions. Deactivate it instead.");
      }

      const { error } = await supabase.from("streaming_products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Streaming service deleted" });
      logEvent({ action: "delete", entityType: "streaming_product", entityId: deleteConfirmId! });
      queryClient.invalidateQueries({ queryKey: ["streaming-products"] });
      setDeleteConfirmId(null);
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
      setDeleteConfirmId(null);
    },
  });

  const savePricingMutation = useMutation({
    mutationFn: async (updates: { product_id: string; price: number }[]) => {
      for (const update of updates) {
        const { error } = await supabase
          .from("streaming_product_pricing")
          .upsert({
            product_id: update.product_id,
            admin_id: user?.id,
            price: update.price,
            is_active: true,
          }, {
            onConflict: "product_id,admin_id",
          });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast({ title: "Pricing saved" });
      queryClient.invalidateQueries({ queryKey: ["streaming-pricing"] });
      setEditedPrices({});
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const requestSubscriptionMutation = useMutation({
    mutationFn: async ({ productId, price }: { productId: string; price: number }) => {
      const { data, error } = await supabase
        .from("streaming_subscriptions")
        .insert({
          agent_id: user?.id,
          product_id: productId,
          admin_id: profile?.parent_id,
          price_at_request: price,
          request_status: "pending_approval",
          subscription_status: "pending",
        })
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      toast({ 
        title: "Subscription Requested",
        description: "Contact your admin to complete payment. Subscription starts after admin approval."
      });
      queryClient.invalidateQueries({ queryKey: ["streaming-subscriptions"] });
      setRequestDialogProduct(null);
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const approveSubscriptionMutation = useMutation({
    mutationFn: async ({ subscriptionId, approve, reason }: { subscriptionId: string; approve: boolean; reason?: string }) => {
      const subscription = subscriptions?.find(s => s.id === subscriptionId);
      if (!subscription) throw new Error("Subscription not found");

      // Check if service is active for approval
      if (approve && subscription.streaming_products && !subscription.streaming_products.is_active) {
        throw new Error("Cannot approve: This service is currently inactive");
      }

      const now = new Date();
      const durationDays = subscription.streaming_products?.duration_days || 30;
      const updateData = approve
        ? {
            request_status: "approved",
            approved_at: now.toISOString(),
            approved_by: user?.id,
            subscription_status: "active",
            start_date: now.toISOString(),
            expiry_date: addDays(now, durationDays).toISOString(),
          }
        : {
            request_status: "rejected",
            rejected_at: now.toISOString(),
            rejected_by: user?.id,
            rejection_reason: reason || null,
            subscription_status: "pending",
          };

      const { data, error } = await supabase
        .from("streaming_subscriptions")
        .update(updateData)
        .eq("id", subscriptionId)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data, variables) => {
      toast({ 
        title: variables.approve ? "Subscription Approved" : "Subscription Rejected",
        description: variables.approve ? "The subscription is now active." : undefined
      });
      logEvent({ 
        action: variables.approve ? "approve" : "reject", 
        entityType: "streaming_subscription", 
        entityId: data.id,
        newData: data
      });
      queryClient.invalidateQueries({ queryKey: ["streaming-subscriptions"] });
      setApprovalDialog(null);
      setRejectionReason("");
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Extend subscription mutation
  const extendSubscriptionMutation = useMutation({
    mutationFn: async ({ subscriptionId, days }: { subscriptionId: string; days: number }) => {
      const subscription = subscriptions?.find(s => s.id === subscriptionId);
      if (!subscription) throw new Error("Subscription not found");
      if (subscription.subscription_status !== "active") throw new Error("Can only extend active subscriptions");

      const currentExpiry = subscription.expiry_date ? new Date(subscription.expiry_date) : new Date();
      const newExpiry = addDays(currentExpiry, days);

      const { data, error } = await supabase
        .from("streaming_subscriptions")
        .update({ expiry_date: newExpiry.toISOString() })
        .eq("id", subscriptionId)
        .select()
        .single();
      if (error) throw error;
      return { data, days, oldExpiry: subscription.expiry_date };
    },
    onSuccess: (result) => {
      toast({ title: "Subscription Extended", description: `Extended by ${result.days} days` });
      logEvent({ 
        action: "extend", 
        entityType: "streaming_subscription", 
        entityId: result.data.id,
        oldData: { expiry_date: result.oldExpiry },
        newData: { expiry_date: result.data.expiry_date, days_extended: result.days }
      });
      queryClient.invalidateQueries({ queryKey: ["streaming-subscriptions"] });
      setExtendDialog(null);
      setExtendDays("7");
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Cancel subscription mutation
  const cancelSubscriptionMutation = useMutation({
    mutationFn: async ({ subscriptionId, reason }: { subscriptionId: string; reason?: string }) => {
      const subscription = subscriptions?.find(s => s.id === subscriptionId);
      if (!subscription) throw new Error("Subscription not found");

      const { data, error } = await supabase
        .from("streaming_subscriptions")
        .update({ 
          subscription_status: "cancelled",
          expiry_date: new Date().toISOString()
        })
        .eq("id", subscriptionId)
        .select()
        .single();
      if (error) throw error;
      return { data, reason };
    },
    onSuccess: (result) => {
      toast({ title: "Subscription Cancelled" });
      logEvent({ 
        action: "cancel", 
        entityType: "streaming_subscription", 
        entityId: result.data.id,
        newData: { cancelled_reason: result.reason, cancelled_at: new Date().toISOString() }
      });
      queryClient.invalidateQueries({ queryKey: ["streaming-subscriptions"] });
      setCancelDialog(null);
      setCancelReason("");
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Upload thumbnail
  const uploadThumbnail = async (file: File): Promise<string> => {
    const fileExt = file.name.split('.').pop();
    const fileName = `${Date.now()}-${Math.random().toString(36).substring(7)}.${fileExt}`;
    const filePath = `streaming-thumbnails/${fileName}`;

    const { error: uploadError } = await supabase.storage
      .from("storefront-assets")
      .upload(filePath, file, { upsert: true });

    if (uploadError) throw uploadError;

    const { data: { publicUrl } } = supabase.storage
      .from("storefront-assets")
      .getPublicUrl(filePath);

    return publicUrl;
  };

  // Handlers
  const closeDialog = () => {
    setIsDialogOpen(false);
    setEditingProduct(null);
    setSelectedService("preset");
    setCustomServiceName("");
    setThumbnailFile(null);
    setThumbnailPreview(null);
    setFormData({ presetName: "", description: "", price: "", is_active: true });
  };

  const openEditDialog = (product: StreamingProduct) => {
    setEditingProduct(product);
    const isPreset = PRESET_SERVICES.some(p => p.toLowerCase() === product.name.toLowerCase());
    setSelectedService(isPreset ? "preset" : "other");
    setFormData({
      presetName: isPreset ? product.name : "",
      description: product.description || "",
      price: "",
      is_active: product.is_active,
    });
    if (!isPreset) setCustomServiceName(product.name);
    if (product.thumbnail_url) setThumbnailPreview(product.thumbnail_url);
    setIsDialogOpen(true);
  };

  const handleThumbnailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      // Validate file type
      if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
        toast({ title: "Invalid file type", description: "Please upload JPG, PNG or WEBP", variant: "destructive" });
        return;
      }
      setThumbnailFile(file);
      setThumbnailPreview(URL.createObjectURL(file));
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    const serviceName = selectedService === "other" ? customServiceName.trim() : formData.presetName;
    
    if (!serviceName || serviceName.length < 3) {
      toast({ title: "Invalid name", description: "Service name must be at least 3 characters", variant: "destructive" });
      return;
    }

    if (!editingProduct && !thumbnailFile && !thumbnailPreview) {
      toast({ title: "Thumbnail required", description: "Please upload a thumbnail image", variant: "destructive" });
      return;
    }

    let thumbnailUrl = editingProduct?.thumbnail_url || null;
    if (thumbnailFile) {
      try {
        thumbnailUrl = await uploadThumbnail(thumbnailFile);
      } catch (error) {
        toast({ title: "Upload failed", description: "Could not upload thumbnail", variant: "destructive" });
        return;
      }
    }

    const payload = {
      name: serviceName,
      description: formData.description || null,
      type: serviceName.toLowerCase().replace(/[^a-z0-9]/g, "_"),
      duration_days: 30, // Fixed monthly
      thumbnail_url: thumbnailUrl,
      is_active: formData.is_active,
    };

    if (editingProduct) {
      updateProductMutation.mutate({ id: editingProduct.id, ...payload });
    } else {
      createProductMutation.mutate(payload);
    }
  };

  const handlePriceChange = (productId: string, value: string) => {
    setEditedPrices((prev) => ({ ...prev, [productId]: value }));
  };

  const handleSavePricing = () => {
    const updates = Object.entries(editedPrices)
      .filter(([_, value]) => value !== "" && parseFloat(value) > 0)
      .map(([productId, price]) => ({
        product_id: productId,
        price: parseFloat(price),
      }));
    
    if (updates.length > 0) {
      savePricingMutation.mutate(updates);
    }
  };

  const getPrice = (productId: string) => {
    if (editedPrices[productId] !== undefined) return editedPrices[productId];
    const existingPrice = pricing?.find((p) => p.product_id === productId);
    return existingPrice ? String(existingPrice.price) : "";
  };

  const getAgentPrice = (productId: string) => {
    const p = agentAdminPricing?.find((p) => p.product_id === productId);
    return p?.price;
  };

  const getStatusBadge = (subscription: StreamingSubscription) => {
    if (subscription.request_status === "pending_approval") {
      return <Badge variant="outline" className="bg-yellow-500/20 text-yellow-600"><Clock className="h-3 w-3 mr-1" />Pending Approval</Badge>;
    }
    if (subscription.request_status === "rejected") {
      return <Badge variant="outline" className="bg-destructive/20 text-destructive"><XCircle className="h-3 w-3 mr-1" />Rejected</Badge>;
    }
    if (subscription.subscription_status === "active") {
      return <Badge variant="outline" className="bg-green-500/20 text-green-600"><CheckCircle2 className="h-3 w-3 mr-1" />Active</Badge>;
    }
    if (subscription.subscription_status === "expired") {
      return <Badge variant="outline" className="bg-muted text-muted-foreground"><AlertCircle className="h-3 w-3 mr-1" />Expired</Badge>;
    }
    return <Badge variant="outline">Unknown</Badge>;
  };

  const getRemainingDays = (expiryDate: string | null) => {
    if (!expiryDate) return null;
    const days = differenceInDays(new Date(expiryDate), new Date());
    return days > 0 ? days : 0;
  };

  const activeProducts = products?.filter(p => p.is_active) || [];
  const hasChanges = Object.keys(editedPrices).length > 0;
  const isLoading = productsLoading || pricingLoading;
  const isPending = createProductMutation.isPending || updateProductMutation.isPending;

  const pendingSubscriptions = subscriptions?.filter(s => s.request_status === "pending_approval") || [];
  const activeSubscriptions = subscriptions?.filter(s => s.subscription_status === "active") || [];
  const historySubscriptions = subscriptions?.filter(s => 
    s.request_status === "rejected" || 
    s.subscription_status === "expired" || 
    s.subscription_status === "cancelled"
  ) || [];

  // Super admin now uses dedicated /streaming-services-admin page
  if (role === "super_admin") {
    return (
      <div className="space-y-6 animate-fade-in">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Streaming Services</h1>
          <p className="text-muted-foreground">Super admins should use the dedicated Streaming Services page in the sidebar.</p>
        </div>
      </div>
    );
  }

  // Toggle availability mutation for admin pricing
  const toggleAvailabilityMutation = useMutation({
    mutationFn: async ({ productId, isActive }: { productId: string; isActive: boolean }) => {
      const existingPricing = pricing?.find(p => p.product_id === productId);
      
      if (existingPricing) {
        const { error } = await supabase
          .from("streaming_product_pricing")
          .update({ is_active: isActive })
          .eq("id", existingPricing.id);
        if (error) throw error;
      } else {
        // Create new pricing entry with is_active status
        const { error } = await supabase
          .from("streaming_product_pricing")
          .insert({
            product_id: productId,
            admin_id: user?.id,
            price: 0,
            is_active: isActive,
          });
        if (error) throw error;
      }
    },
    onSuccess: () => {
      toast({ title: "Availability updated" });
      queryClient.invalidateQueries({ queryKey: ["streaming-pricing"] });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const isPricingActive = (productId: string) => {
    const p = pricing?.find(p => p.product_id === productId);
    return p?.is_active !== false; // Default to true if no pricing exists
  };

  // ============ ADMIN VIEW ============
  if (role === "admin") {
    return (
      <div className="space-y-4 sm:space-y-6 animate-fade-in px-1 sm:px-0">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Streaming Services</h1>
          <p className="text-sm sm:text-base text-muted-foreground">Set prices and manage agent subscription requests</p>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="w-full flex flex-wrap h-auto gap-1 sm:gap-0 sm:h-10">
            <TabsTrigger value="services" className="flex-1 sm:flex-none text-xs sm:text-sm px-2 sm:px-4 py-2">Services</TabsTrigger>
            <TabsTrigger value="requests" className="flex-1 sm:flex-none text-xs sm:text-sm px-2 sm:px-4 py-2 relative">
              Requests
              {pendingSubscriptions.length > 0 && (
                <span className="ml-1 bg-primary text-primary-foreground text-[10px] sm:text-xs px-1 sm:px-1.5 py-0.5 rounded-full">
                  {pendingSubscriptions.length}
                </span>
              )}
            </TabsTrigger>
            <TabsTrigger value="active" className="flex-1 sm:flex-none text-xs sm:text-sm px-2 sm:px-4 py-2">Active ({activeSubscriptions.length})</TabsTrigger>
            <TabsTrigger value="history" className="flex-1 sm:flex-none text-xs sm:text-sm px-2 sm:px-4 py-2">History</TabsTrigger>
          </TabsList>

          <TabsContent value="services" className="space-y-4 mt-4">
            <div className="flex justify-end">
              <Button
                variant="glow"
                size="sm"
                onClick={handleSavePricing}
                disabled={!hasChanges || savePricingMutation.isPending}
                className="text-xs sm:text-sm"
              >
                {savePricingMutation.isPending ? (
                  <><Loader2 className="h-3 w-3 sm:h-4 sm:w-4 animate-spin" />Saving...</>
                ) : (
                  <><Save className="h-3 w-3 sm:h-4 sm:w-4" />Save</>
                )}
              </Button>
            </div>

            {isLoading ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
              </div>
            ) : (
              <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
                {activeProducts.map((product) => {
                  const colors = getServiceColors(product.name);
                  const isAvailable = isPricingActive(product.id);
                  return (
                    <Card key={product.id} className={`glass transition-opacity ${!isAvailable ? 'opacity-60' : ''}`}>
                      <CardHeader className="pb-2 sm:pb-3 px-3 sm:px-6 pt-3 sm:pt-6">
                        <div className="flex items-center gap-2 sm:gap-3">
                          {product.thumbnail_url ? (
                            <Avatar className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg shrink-0">
                              <AvatarImage src={product.thumbnail_url} className="object-cover" />
                              <AvatarFallback className={`rounded-lg ${colors.bgColor}`}>
                                <Tv className={`h-5 w-5 sm:h-6 sm:w-6 ${colors.color}`} />
                              </AvatarFallback>
                            </Avatar>
                          ) : (
                            <div className={`h-10 w-10 sm:h-12 sm:w-12 rounded-lg flex items-center justify-center shrink-0 ${colors.bgColor}`}>
                              <Tv className={`h-5 w-5 sm:h-6 sm:w-6 ${colors.color}`} />
                            </div>
                          )}
                          <div className="min-w-0 flex-1">
                            <CardTitle className="text-sm sm:text-base truncate">{product.name}</CardTitle>
                            <p className="text-[10px] sm:text-xs text-muted-foreground">{product.duration_days} days</p>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="px-3 sm:px-6 pb-3 sm:pb-6">
                        <div className="space-y-3">
                          <div className="flex items-center justify-between">
                            <Label className="text-xs sm:text-sm">Available</Label>
                            <Switch
                              checked={isAvailable}
                              onCheckedChange={(checked) => 
                                toggleAvailabilityMutation.mutate({ productId: product.id, isActive: checked })
                              }
                              disabled={toggleAvailabilityMutation.isPending}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <Label className="text-xs sm:text-sm">Price (GH₵)</Label>
                            <Input
                              type="number"
                              step="0.01"
                              min="0.01"
                              placeholder="0.00"
                              value={getPrice(product.id)}
                              onChange={(e) => handlePriceChange(product.id, e.target.value)}
                              className="bg-input h-9 sm:h-10 text-sm"
                              disabled={!isAvailable}
                            />
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="requests" className="space-y-3 sm:space-y-4 mt-4">
            {pendingSubscriptions.length === 0 ? (
              <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-8 sm:py-12">
                  <Clock className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-3 sm:mb-4" />
                  <p className="text-sm sm:text-base text-muted-foreground">No pending requests</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3 sm:space-y-4">
                {pendingSubscriptions.map((sub) => (
                  <Card key={sub.id} className="glass">
                    <CardContent className="p-3 sm:p-4">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:justify-between">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
                            <AvatarImage src={sub.profiles?.avatar_url || undefined} />
                            <AvatarFallback className="text-sm">{sub.profiles?.full_name?.[0] || "A"}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0">
                            <p className="font-medium text-sm sm:text-base truncate">{sub.profiles?.full_name || sub.profiles?.email}</p>
                            <p className="text-xs sm:text-sm text-muted-foreground">
                              {sub.streaming_products?.name} · GH₵ {sub.price_at_request.toFixed(2)}
                            </p>
                            <p className="text-[10px] sm:text-xs text-muted-foreground">
                              {formatDistanceToNow(new Date(sub.request_created_at), { addSuffix: true })}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-2 ml-auto sm:ml-0">
                          <Button
                            size="sm"
                            variant="outline"
                            className="text-destructive h-8 sm:h-9 px-2 sm:px-3"
                            onClick={() => setApprovalDialog({ subscription: sub, action: "reject" })}
                          >
                            <XCircle className="h-3 w-3 sm:h-4 sm:w-4" />
                          </Button>
                          <Button
                            size="sm"
                            variant="glow"
                            className="h-8 sm:h-9 px-2 sm:px-3 text-xs sm:text-sm"
                            onClick={() => setApprovalDialog({ subscription: sub, action: "approve" })}
                            disabled={!sub.streaming_products?.is_active}
                          >
                            <CheckCircle2 className="h-3 w-3 sm:h-4 sm:w-4 mr-1" />Approve
                          </Button>
                        </div>
                      </div>
                      {!sub.streaming_products?.is_active && (
                        <p className="text-[10px] sm:text-xs text-destructive mt-2">
                          ⚠️ This service is currently inactive. Reactivate it or reject this request.
                        </p>
                      )}
                    </CardContent>
                  </Card>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="active" className="space-y-3 sm:space-y-4 mt-4">
            {activeSubscriptions.length === 0 ? (
              <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-8 sm:py-12">
                  <CheckCircle2 className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-3 sm:mb-4" />
                  <p className="text-sm sm:text-base text-muted-foreground">No active subscriptions</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3 sm:space-y-4">
                {activeSubscriptions.map((sub) => {
                  const remaining = getRemainingDays(sub.expiry_date);
                  return (
                    <Card key={sub.id} className="glass">
                      <CardContent className="p-3 sm:p-4">
                        <div className="flex flex-col gap-3">
                          <div className="flex items-center gap-3">
                            <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
                              <AvatarImage src={sub.profiles?.avatar_url || undefined} />
                              <AvatarFallback className="text-sm">{sub.profiles?.full_name?.[0] || "A"}</AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <p className="font-medium text-sm sm:text-base truncate">{sub.profiles?.full_name || sub.profiles?.email}</p>
                              <p className="text-xs sm:text-sm text-muted-foreground">
                                {sub.streaming_products?.name} · GH₵ {sub.price_at_request.toFixed(2)}
                              </p>
                            </div>
                            <Badge variant="outline" className="bg-green-500/20 text-green-600 text-[10px] sm:text-xs shrink-0">Active</Badge>
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="text-xs sm:text-sm text-muted-foreground">
                              <p className="flex items-center gap-1">
                                <Timer className="h-3 w-3" />
                                {remaining} days left
                              </p>
                              {sub.expiry_date && (
                                <p className="text-[10px] sm:text-xs">
                                  Expires {format(new Date(sub.expiry_date), "MMM d, yyyy")}
                                </p>
                              )}
                            </div>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 px-2 sm:px-3 text-xs"
                                onClick={() => setExtendDialog(sub)}
                              >
                                <Plus className="h-3 w-3 mr-1" />Extend
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-destructive h-8 px-2"
                                onClick={() => setCancelDialog(sub)}
                              >
                                <XCircle className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>

          <TabsContent value="history" className="space-y-3 sm:space-y-4 mt-4">
            {historySubscriptions.length === 0 ? (
              <Card className="glass">
                <CardContent className="flex flex-col items-center justify-center py-8 sm:py-12">
                  <Clock className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-3 sm:mb-4" />
                  <p className="text-sm sm:text-base text-muted-foreground">No subscription history</p>
                </CardContent>
              </Card>
            ) : (
              <div className="space-y-3 sm:space-y-4">
                {historySubscriptions.map((sub) => {
                  const isRejected = sub.request_status === "rejected";
                  const isCancelled = sub.subscription_status === "cancelled";
                  const isExpired = sub.subscription_status === "expired";
                  
                  return (
                    <Card key={sub.id} className="glass">
                      <CardContent className="p-3 sm:p-4">
                        <div className="flex items-start gap-3">
                          <Avatar className="h-10 w-10 sm:h-12 sm:w-12 shrink-0">
                            <AvatarImage src={sub.profiles?.avatar_url || undefined} />
                            <AvatarFallback className="text-sm">{sub.profiles?.full_name?.[0] || "A"}</AvatarFallback>
                          </Avatar>
                          <div className="min-w-0 flex-1">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="font-medium text-sm sm:text-base truncate">{sub.profiles?.full_name || sub.profiles?.email}</p>
                                <p className="text-xs sm:text-sm text-muted-foreground">
                                  {sub.streaming_products?.name} · GH₵ {sub.price_at_request.toFixed(2)}
                                </p>
                              </div>
                              <div className="shrink-0">
                                {isRejected && (
                                  <Badge variant="outline" className="bg-destructive/20 text-destructive text-[10px] sm:text-xs">
                                    <XCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1" />Rejected
                                  </Badge>
                                )}
                                {isCancelled && (
                                  <Badge variant="outline" className="bg-orange-500/20 text-orange-600 text-[10px] sm:text-xs">
                                    <XCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1" />Cancelled
                                  </Badge>
                                )}
                                {isExpired && !isCancelled && (
                                  <Badge variant="outline" className="bg-muted text-muted-foreground text-[10px] sm:text-xs">
                                    <AlertCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1" />Expired
                                  </Badge>
                                )}
                              </div>
                            </div>
                            
                            {/* Audit Trail Details */}
                            <div className="mt-3 pt-3 border-t border-border/50 space-y-1.5 text-xs sm:text-sm">
                              <p className="text-[10px] sm:text-xs text-muted-foreground font-medium uppercase tracking-wider">Audit Trail</p>
                              
                              <div className="grid gap-1.5 text-muted-foreground text-[10px] sm:text-xs">
                                <div className="flex items-center gap-1.5">
                                  <Calendar className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0" />
                                  <span className="truncate">Requested: {format(new Date(sub.request_created_at), "MMM d, yy")}</span>
                                </div>
                                
                                {isRejected && sub.rejected_at && (
                                  <div className="flex items-center gap-1.5">
                                    <XCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-destructive shrink-0" />
                                    <span className="truncate">Rejected: {format(new Date(sub.rejected_at), "MMM d, yy")}</span>
                                  </div>
                                )}
                                
                                {sub.approved_at && (
                                  <div className="flex items-center gap-1.5">
                                    <CheckCircle2 className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-green-500 shrink-0" />
                                    <span className="truncate">Approved: {format(new Date(sub.approved_at), "MMM d, yy")}</span>
                                  </div>
                                )}
                                
                                {sub.start_date && (
                                  <div className="flex items-center gap-1.5">
                                    <Play className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0" />
                                    <span className="truncate">Started: {format(new Date(sub.start_date), "MMM d, yy")}</span>
                                  </div>
                                )}
                                
                                {sub.expiry_date && (
                                  <div className="flex items-center gap-1.5">
                                    <Timer className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0" />
                                    <span className="truncate">{isCancelled ? "Cancelled" : "Expired"}: {format(new Date(sub.expiry_date), "MMM d, yy")}</span>
                                  </div>
                                )}
                              </div>
                              
                              {sub.rejection_reason && (
                                <div className="mt-2 p-2 rounded bg-destructive/10 text-[10px] sm:text-xs text-destructive">
                                  <strong>Reason:</strong> {sub.rejection_reason}
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </TabsContent>
        </Tabs>

        {/* Approval Dialog */}
        <AlertDialog open={!!approvalDialog} onOpenChange={() => { setApprovalDialog(null); setRejectionReason(""); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>
                {approvalDialog?.action === "approve" ? "Approve Subscription?" : "Reject Subscription?"}
              </AlertDialogTitle>
              <AlertDialogDescription>
                {approvalDialog?.action === "approve" 
                  ? `The subscription will start immediately and be active for ${approvalDialog?.subscription.streaming_products?.duration_days || 30} days.`
                  : "Please provide a reason for rejection (optional)."}
              </AlertDialogDescription>
            </AlertDialogHeader>
            {approvalDialog?.action === "reject" && (
              <Textarea
                placeholder="Reason for rejection (e.g., Service currently unavailable)"
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                className="bg-input"
              />
            )}
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => approvalDialog && approveSubscriptionMutation.mutate({
                  subscriptionId: approvalDialog.subscription.id,
                  approve: approvalDialog.action === "approve",
                  reason: rejectionReason,
                })}
                className={approvalDialog?.action === "reject" ? "bg-destructive text-destructive-foreground" : ""}
              >
                {approvalDialog?.action === "approve" ? "Approve" : "Reject"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>

        {/* Extend Subscription Dialog */}
        <Dialog open={!!extendDialog} onOpenChange={() => { setExtendDialog(null); setExtendDays("7"); }}>
          <DialogContent className="glass">
            <DialogHeader>
              <DialogTitle>Extend Subscription</DialogTitle>
              <DialogDescription>
                Extend {extendDialog?.profiles?.full_name}'s {extendDialog?.streaming_products?.name} subscription
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="flex items-center gap-4 p-4 rounded-lg bg-muted/50">
                <Avatar>
                  <AvatarImage src={extendDialog?.profiles?.avatar_url || undefined} />
                  <AvatarFallback>{extendDialog?.profiles?.full_name?.[0] || "A"}</AvatarFallback>
                </Avatar>
                <div>
                  <p className="font-medium">{extendDialog?.profiles?.full_name || extendDialog?.profiles?.email}</p>
                  <p className="text-sm text-muted-foreground">{extendDialog?.streaming_products?.name}</p>
                  {extendDialog?.expiry_date && (
                    <p className="text-xs text-muted-foreground">
                      Current expiry: {format(new Date(extendDialog.expiry_date), "MMM d, yyyy")}
                    </p>
                  )}
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="extendDays">Extend by (days)</Label>
                <Input
                  id="extendDays"
                  type="number"
                  min={1}
                  max={365}
                  value={extendDays}
                  onChange={(e) => setExtendDays(e.target.value)}
                  className="bg-input"
                />
              </div>
              {extendDialog?.expiry_date && (
                <p className="text-sm text-muted-foreground">
                  New expiry: {format(addDays(new Date(extendDialog.expiry_date), parseInt(extendDays) || 0), "MMM d, yyyy")}
                </p>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setExtendDialog(null)}>Cancel</Button>
              <Button
                variant="glow"
                onClick={() => extendDialog && extendSubscriptionMutation.mutate({
                  subscriptionId: extendDialog.id,
                  days: parseInt(extendDays) || 7,
                })}
                disabled={extendSubscriptionMutation.isPending}
              >
                {extendSubscriptionMutation.isPending ? (
                  <><Loader2 className="h-4 w-4 animate-spin" />Extending...</>
                ) : "Extend Subscription"}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>

        {/* Cancel Subscription Dialog */}
        <AlertDialog open={!!cancelDialog} onOpenChange={() => { setCancelDialog(null); setCancelReason(""); }}>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Cancel Subscription?</AlertDialogTitle>
              <AlertDialogDescription>
                This will immediately cancel {cancelDialog?.profiles?.full_name}'s {cancelDialog?.streaming_products?.name} subscription. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <Textarea
              placeholder="Reason for cancellation (optional)"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              className="bg-input"
            />
            <AlertDialogFooter>
              <AlertDialogCancel>Keep Active</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => cancelDialog && cancelSubscriptionMutation.mutate({
                  subscriptionId: cancelDialog.id,
                  reason: cancelReason,
                })}
                className="bg-destructive text-destructive-foreground"
              >
                Cancel Subscription
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    );
  }

  const agentActiveSubscriptions = subscriptions?.filter(s => s.subscription_status === "active") || [];
  const agentHistorySubscriptions = subscriptions?.filter(s => 
    s.request_status === "rejected" || 
    s.subscription_status === "expired" || 
    s.subscription_status === "cancelled"
  ) || [];

  // ============ AGENT VIEW ============
  return (
    <div className="space-y-4 sm:space-y-6 animate-fade-in px-1 sm:px-0">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Streaming Services</h1>
        <p className="text-sm sm:text-base text-muted-foreground">Request streaming subscriptions</p>
      </div>

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList className="w-full flex flex-wrap h-auto gap-1 sm:gap-0 sm:h-10">
          <TabsTrigger value="services" className="flex-1 sm:flex-none text-xs sm:text-sm px-2 sm:px-4 py-2">Services</TabsTrigger>
          <TabsTrigger value="subscriptions" className="flex-1 sm:flex-none text-xs sm:text-sm px-2 sm:px-4 py-2">Active ({agentActiveSubscriptions.length})</TabsTrigger>
          <TabsTrigger value="history" className="flex-1 sm:flex-none text-xs sm:text-sm px-2 sm:px-4 py-2">History</TabsTrigger>
        </TabsList>

        <TabsContent value="services" className="space-y-3 sm:space-y-4 mt-4">
          {isLoading || subscriptionsLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
            <div className="grid gap-3 sm:gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3">
              {activeProducts.filter(p => {
                const price = getAgentPrice(p.id);
                const pricingEntry = agentAdminPricing?.find(pr => pr.product_id === p.id);
                return price && price > 0 && pricingEntry?.is_active !== false;
              }).map((product) => {
                const price = getAgentPrice(product.id);
                const colors = getServiceColors(product.name);
                const hasPending = subscriptions?.some(
                  s => s.product_id === product.id && s.request_status === "pending_approval"
                );
                const hasActive = subscriptions?.some(
                  s => s.product_id === product.id && s.subscription_status === "active"
                );

                return (
                  <Card key={product.id} className="glass">
                    <CardHeader className="pb-2 sm:pb-3 px-3 sm:px-6 pt-3 sm:pt-6">
                      <div className="flex items-center gap-2 sm:gap-3">
                        {product.thumbnail_url ? (
                          <Avatar className="h-12 w-12 sm:h-14 sm:w-14 rounded-xl shrink-0">
                            <AvatarImage src={product.thumbnail_url} className="object-cover" />
                            <AvatarFallback className={`rounded-xl ${colors.bgColor}`}>
                              <Tv className={`h-6 w-6 sm:h-7 sm:w-7 ${colors.color}`} />
                            </AvatarFallback>
                          </Avatar>
                        ) : (
                          <div className={`h-12 w-12 sm:h-14 sm:w-14 rounded-xl flex items-center justify-center shrink-0 ${colors.bgColor}`}>
                            <Tv className={`h-6 w-6 sm:h-7 sm:w-7 ${colors.color}`} />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <CardTitle className="text-base sm:text-lg truncate">{product.name}</CardTitle>
                          <p className="text-xs sm:text-sm text-muted-foreground">{product.duration_days} days</p>
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent className="px-3 sm:px-6 pb-3 sm:pb-6">
                      {product.description && (
                        <p className="text-xs sm:text-sm text-muted-foreground mb-3 sm:mb-4 line-clamp-2">{product.description}</p>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xl sm:text-2xl font-bold text-primary">
                          GH₵ {price?.toFixed(2)}
                        </span>
                        {hasPending ? (
                          <Badge variant="outline" className="bg-yellow-500/20 text-yellow-600 text-[10px] sm:text-xs">
                            <Clock className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1" />Pending
                          </Badge>
                        ) : hasActive ? (
                          <Badge variant="outline" className="bg-green-500/20 text-green-600 text-[10px] sm:text-xs">
                            <CheckCircle2 className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1" />Active
                          </Badge>
                        ) : (
                          <Button
                            variant="glow"
                            size="sm"
                            className="text-xs sm:text-sm h-8 sm:h-9 px-3"
                            onClick={() => price && setRequestDialogProduct(product)}
                          >
                            Request
                          </Button>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="subscriptions" className="space-y-3 sm:space-y-4 mt-4">
          {agentActiveSubscriptions.length === 0 ? (
            <Card className="glass">
              <CardContent className="flex flex-col items-center justify-center py-8 sm:py-12">
                <Tv className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-3 sm:mb-4" />
                <p className="text-sm sm:text-base text-muted-foreground">No active subscriptions</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3 sm:space-y-4">
              {agentActiveSubscriptions.map((sub) => {
                const remaining = getRemainingDays(sub.expiry_date);
                return (
                  <Card key={sub.id} className="glass">
                    <CardContent className="p-3 sm:p-4">
                      <div className="flex items-start gap-3">
                        {sub.streaming_products?.thumbnail_url ? (
                          <Avatar className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg shrink-0">
                            <AvatarImage src={sub.streaming_products.thumbnail_url} className="object-cover" />
                            <AvatarFallback className="rounded-lg"><Tv className="h-5 w-5 sm:h-6 sm:w-6" /></AvatarFallback>
                          </Avatar>
                        ) : (
                          <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg bg-muted flex items-center justify-center shrink-0">
                            <Tv className="h-5 w-5 sm:h-6 sm:w-6" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="font-medium text-sm sm:text-base truncate">{sub.streaming_products?.name}</p>
                              <p className="text-xs sm:text-sm text-muted-foreground">GH₵ {sub.price_at_request.toFixed(2)}</p>
                              {sub.start_date && (
                                <p className="text-[10px] sm:text-xs text-muted-foreground">
                                  Started {format(new Date(sub.start_date), "MMM d, yy")}
                                </p>
                              )}
                            </div>
                            <div className="text-right shrink-0">
                              {getStatusBadge(sub)}
                              {remaining !== null && (
                                <p className="text-xs sm:text-sm mt-1 text-green-600">
                                  <Timer className="h-2.5 w-2.5 sm:h-3 sm:w-3 inline mr-0.5" />
                                  {remaining} days left
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                );
              })}
            </div>
          )}
        </TabsContent>

        {/* Agent History Tab */}
        <TabsContent value="history" className="space-y-3 sm:space-y-4 mt-4">
          {agentHistorySubscriptions.length === 0 ? (
            <Card className="glass">
              <CardContent className="flex flex-col items-center justify-center py-8 sm:py-12">
                <Clock className="h-10 w-10 sm:h-12 sm:w-12 text-muted-foreground mb-3 sm:mb-4" />
                <p className="text-sm sm:text-base text-muted-foreground">No subscription history</p>
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3 sm:space-y-4">
              {agentHistorySubscriptions.map((sub) => (
                <Card key={sub.id} className="glass">
                  <CardContent className="p-3 sm:p-4">
                    <div className="flex items-start gap-3">
                      {sub.streaming_products?.thumbnail_url ? (
                        <Avatar className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg shrink-0">
                          <AvatarImage src={sub.streaming_products.thumbnail_url} className="object-cover" />
                          <AvatarFallback className="rounded-lg"><Tv className="h-5 w-5 sm:h-6 sm:w-6" /></AvatarFallback>
                        </Avatar>
                      ) : (
                        <div className="h-10 w-10 sm:h-12 sm:w-12 rounded-lg bg-muted flex items-center justify-center shrink-0">
                          <Tv className="h-5 w-5 sm:h-6 sm:w-6" />
                        </div>
                      )}
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="font-medium text-sm sm:text-base truncate">{sub.streaming_products?.name}</p>
                            <p className="text-xs sm:text-sm text-muted-foreground">GH₵ {sub.price_at_request.toFixed(2)}</p>
                          </div>
                          <div className="shrink-0">
                            {sub.request_status === "rejected" && (
                              <Badge variant="outline" className="bg-destructive/20 text-destructive text-[10px] sm:text-xs">
                                <XCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1" />Rejected
                              </Badge>
                            )}
                            {sub.subscription_status === "expired" && (
                              <Badge variant="outline" className="bg-muted text-muted-foreground text-[10px] sm:text-xs">
                                <AlertCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1" />Expired
                              </Badge>
                            )}
                            {sub.subscription_status === "cancelled" && (
                              <Badge variant="outline" className="bg-orange-500/20 text-orange-600 text-[10px] sm:text-xs">
                                <XCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1" />Cancelled
                              </Badge>
                            )}
                          </div>
                        </div>
                        {/* Audit Trail */}
                        <div className="mt-3 pt-3 border-t border-border/50 grid grid-cols-2 gap-1.5 text-[10px] sm:text-xs text-muted-foreground">
                          <div className="flex items-center gap-1">
                            <Calendar className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0" />
                            <span className="truncate">Requested: {format(new Date(sub.request_created_at), "MMM d, yy")}</span>
                          </div>
                          {sub.approved_at && (
                            <div className="flex items-center gap-1">
                              <CheckCircle2 className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-green-500 shrink-0" />
                              <span className="truncate">Approved: {format(new Date(sub.approved_at), "MMM d, yy")}</span>
                            </div>
                          )}
                          {sub.rejected_at && (
                            <div className="flex items-center gap-1">
                              <XCircle className="h-2.5 w-2.5 sm:h-3 sm:w-3 text-destructive shrink-0" />
                              <span className="truncate">Rejected: {format(new Date(sub.rejected_at), "MMM d, yy")}</span>
                            </div>
                          )}
                          {sub.start_date && (
                            <div className="flex items-center gap-1">
                              <Play className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0" />
                              <span className="truncate">Started: {format(new Date(sub.start_date), "MMM d, yy")}</span>
                            </div>
                          )}
                          {sub.expiry_date && (
                            <div className="flex items-center gap-1">
                              <Timer className="h-2.5 w-2.5 sm:h-3 sm:w-3 shrink-0" />
                              <span className="truncate">Expired: {format(new Date(sub.expiry_date), "MMM d, yy")}</span>
                            </div>
                          )}
                        </div>
                        {sub.rejection_reason && (
                          <div className="mt-2 p-2 rounded bg-destructive/10 text-[10px] sm:text-xs text-destructive">
                            <strong>Reason:</strong> {sub.rejection_reason}
                          </div>
                        )}
                        {(sub.subscription_status === "expired" || sub.subscription_status === "cancelled") && (
                          <div className="mt-3 flex justify-end">
                            <Button
                              size="sm"
                              variant="outline"
                              className="h-7 sm:h-8 px-2 sm:px-3 text-[10px] sm:text-xs"
                              onClick={() => sub.streaming_products && setRequestDialogProduct(sub.streaming_products)}
                            >
                              <RefreshCw className="h-2.5 w-2.5 sm:h-3 sm:w-3 mr-0.5 sm:mr-1" />Request Again
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Request Subscription Dialog */}
      <Dialog open={!!requestDialogProduct} onOpenChange={() => setRequestDialogProduct(null)}>
        <DialogContent className="glass">
          <DialogHeader>
            <DialogTitle>Request Subscription</DialogTitle>
            <DialogDescription>
              Request a subscription to {requestDialogProduct?.name}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="flex items-center gap-4 p-4 rounded-lg bg-muted/50">
              {requestDialogProduct?.thumbnail_url ? (
                <Avatar className="h-16 w-16 rounded-xl">
                  <AvatarImage src={requestDialogProduct.thumbnail_url} className="object-cover" />
                  <AvatarFallback className="rounded-xl"><Tv className="h-8 w-8" /></AvatarFallback>
                </Avatar>
              ) : (
                <div className="h-16 w-16 rounded-xl bg-primary/20 flex items-center justify-center">
                  <Tv className="h-8 w-8 text-primary" />
                </div>
              )}
              <div>
                <p className="font-semibold text-lg">{requestDialogProduct?.name}</p>
                <p className="text-muted-foreground">{requestDialogProduct?.duration_days} days subscription</p>
                <p className="text-xl font-bold text-primary mt-1">
                  GH₵ {requestDialogProduct && getAgentPrice(requestDialogProduct.id)?.toFixed(2)}
                </p>
              </div>
            </div>
            <div className="p-4 rounded-lg bg-yellow-500/10 border border-yellow-500/20">
              <p className="text-sm text-yellow-600 flex items-start gap-2">
                <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
                <span>
                  <strong>Admin approval required.</strong> Contact your admin to complete payment. 
                  Your subscription will only start after admin approval.
                </span>
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRequestDialogProduct(null)}>Cancel</Button>
            <Button
              variant="glow"
              onClick={() => {
                if (requestDialogProduct) {
                  const price = getAgentPrice(requestDialogProduct.id);
                  if (price) {
                    requestSubscriptionMutation.mutate({ productId: requestDialogProduct.id, price });
                  }
                }
              }}
              disabled={requestSubscriptionMutation.isPending}
            >
              {requestSubscriptionMutation.isPending ? (
                <><Loader2 className="h-4 w-4 animate-spin" />Requesting...</>
              ) : "Submit Request"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
};

export default StreamingServices;
