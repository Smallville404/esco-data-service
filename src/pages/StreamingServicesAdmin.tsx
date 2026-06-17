import { useState, useRef } from "react";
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
  Plus, Trash2, Edit2, Upload, Image, Loader2, Tv, Music, 
  XCircle, Calendar
} from "lucide-react";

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

const getServiceColors = (name: string) => {
  const key = name.toLowerCase();
  return SERVICE_COLORS[key] || { color: "text-primary", bgColor: "bg-primary/20" };
};

const StreamingServicesAdmin = () => {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const { logEvent } = useAuditLog();
  
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StreamingProduct | null>(null);
  const [selectedService, setSelectedService] = useState<string>("preset");
  const [customServiceName, setCustomServiceName] = useState("");
  const [thumbnailFile, setThumbnailFile] = useState<File | null>(null);
  const [thumbnailPreview, setThumbnailPreview] = useState<string | null>(null);
  const [deleteConfirmId, setDeleteConfirmId] = useState<string | null>(null);
  const thumbnailInputRef = useRef<HTMLInputElement>(null);
  
  const [formData, setFormData] = useState({
    presetName: "",
    description: "",
    duration_days: "30",
    is_active: true,
  });

  // Queries
  const { data: products, isLoading } = useQuery({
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

  // Mutations
  const createProductMutation = useMutation({
    mutationFn: async (product: { name: string; description: string | null; type: string; duration_days: number; thumbnail_url: string | null; is_active: boolean }) => {
      const { data: existing } = await supabase
        .from("streaming_products")
        .select("id")
        .ilike("name", product.name)
        .maybeSingle();
      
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
      if (product.name) {
        const { data: existing } = await supabase
          .from("streaming_products")
          .select("id")
          .ilike("name", product.name)
          .neq("id", id)
          .maybeSingle();
        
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
      const { data: activeSubscriptions } = await supabase
        .from("streaming_subscriptions")
        .select("id")
        .eq("product_id", id)
        .in("subscription_status", ["active", "pending"]);
      
      if (activeSubscriptions && activeSubscriptions.length > 0) {
        throw new Error("Cannot delete: This service has active or pending subscriptions. Deactivate it instead.");
      }

      // Delete pricing first
      await supabase.from("streaming_product_pricing").delete().eq("product_id", id);
      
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

  // Toggle active status
  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { data, error } = await supabase
        .from("streaming_products")
        .update({ is_active })
        .eq("id", id)
        .select()
        .single();
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      toast({ title: data.is_active ? "Service activated" : "Service deactivated" });
      logEvent({ 
        action: data.is_active ? "activate" : "deactivate", 
        entityType: "streaming_product", 
        entityId: data.id,
        newData: { is_active: data.is_active }
      });
      queryClient.invalidateQueries({ queryKey: ["streaming-products"] });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Upload thumbnail
  const uploadThumbnail = async (file: File, userId: string): Promise<string> => {
    const fileExt = file.name.split('.').pop();
    const fileName = `streaming-thumb-${Date.now()}.${fileExt}`;
    const filePath = `${userId}/${fileName}`;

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
    setFormData({ presetName: "", description: "", duration_days: "30", is_active: true });
  };

  const openEditDialog = (product: StreamingProduct) => {
    setEditingProduct(product);
    const isPreset = PRESET_SERVICES.some(p => p.toLowerCase() === product.name.toLowerCase());
    setSelectedService(isPreset ? "preset" : "other");
    setFormData({
      presetName: isPreset ? product.name : "",
      description: product.description || "",
      duration_days: String(product.duration_days),
      is_active: product.is_active,
    });
    if (!isPreset) setCustomServiceName(product.name);
    if (product.thumbnail_url) setThumbnailPreview(product.thumbnail_url);
    setIsDialogOpen(true);
  };

  const handleThumbnailChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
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

    const durationDays = parseInt(formData.duration_days);
    if (isNaN(durationDays) || durationDays < 1) {
      toast({ title: "Invalid duration", description: "Duration must be at least 1 day", variant: "destructive" });
      return;
    }

    if (!editingProduct && !thumbnailFile && !thumbnailPreview) {
      toast({ title: "Thumbnail required", description: "Please upload a thumbnail image", variant: "destructive" });
      return;
    }

    let thumbnailUrl = editingProduct?.thumbnail_url || null;
    if (thumbnailFile && user?.id) {
      try {
        thumbnailUrl = await uploadThumbnail(thumbnailFile, user.id);
      } catch {
        toast({ title: "Upload failed", description: "Could not upload thumbnail", variant: "destructive" });
        return;
      }
    }

    const payload = {
      name: serviceName,
      description: formData.description || null,
      type: serviceName.toLowerCase().replace(/[^a-z0-9]/g, "_"),
      duration_days: durationDays,
      thumbnail_url: thumbnailUrl,
      is_active: formData.is_active,
    };

    if (editingProduct) {
      updateProductMutation.mutate({ id: editingProduct.id, ...payload });
    } else {
      createProductMutation.mutate(payload);
    }
  };

  const isPending = createProductMutation.isPending || updateProductMutation.isPending;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Streaming Services</h1>
          <p className="text-muted-foreground">Manage streaming service catalog</p>
        </div>
        <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
          <DialogTrigger asChild>
            <Button variant="glow" onClick={() => { setEditingProduct(null); setIsDialogOpen(true); }}>
              <Plus className="h-4 w-4" />
              Add Service
            </Button>
          </DialogTrigger>
          <DialogContent className="glass max-w-lg">
            <DialogHeader>
              <DialogTitle>{editingProduct ? "Edit Service" : "Add Streaming Service"}</DialogTitle>
              <DialogDescription>
                {editingProduct ? "Update the streaming service details" : "Add a new streaming service for admins to price"}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit} className="space-y-4">
              {/* Service Selection */}
              <div className="space-y-2">
                <Label>Service Name</Label>
                <Select value={selectedService} onValueChange={setSelectedService}>
                  <SelectTrigger className="bg-input">
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="preset">Choose from list</SelectItem>
                    <SelectItem value="other">Other (Custom)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {selectedService === "preset" ? (
                <div className="space-y-2">
                  <Label>Select Service</Label>
                  <Select value={formData.presetName} onValueChange={(v) => setFormData({ ...formData, presetName: v })}>
                    <SelectTrigger className="bg-input">
                      <SelectValue placeholder="Select a service" />
                    </SelectTrigger>
                    <SelectContent>
                      {PRESET_SERVICES.map((service) => (
                        <SelectItem key={service} value={service}>{service}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ) : (
                <div className="space-y-2">
                  <Label htmlFor="customName">Custom Service Name *</Label>
                  <Input
                    id="customName"
                    placeholder="Enter service name (min 3 characters)"
                    value={customServiceName}
                    onChange={(e) => setCustomServiceName(e.target.value)}
                    className="bg-input"
                    minLength={3}
                    required
                  />
                </div>
              )}

              {/* Thumbnail */}
              <div className="space-y-2">
                <Label>Thumbnail Image (512×512 recommended) *</Label>
                <div className="flex items-center gap-4">
                  {thumbnailPreview ? (
                    <div className="relative h-20 w-20 rounded-lg overflow-hidden border">
                      <img src={thumbnailPreview} alt="Preview" className="h-full w-full object-cover" />
                      <button
                        type="button"
                        onClick={() => { setThumbnailFile(null); setThumbnailPreview(null); }}
                        className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-1"
                      >
                        <XCircle className="h-3 w-3" />
                      </button>
                    </div>
                  ) : (
                    <div className="h-20 w-20 rounded-lg border-2 border-dashed flex items-center justify-center text-muted-foreground">
                      <Image className="h-8 w-8" />
                    </div>
                  )}
                  <div>
                    <input
                      ref={thumbnailInputRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handleThumbnailChange}
                      className="absolute h-px w-px opacity-0 overflow-hidden"
                    />
                    <Button 
                      type="button" 
                      variant="outline" 
                      size="sm" 
                      onClick={() => thumbnailInputRef.current?.click()}
                    >
                      <Upload className="h-4 w-4 mr-2" />Upload
                    </Button>
                  </div>
                </div>
                <p className="text-xs text-muted-foreground">Accepted: JPG, PNG, WEBP. Square aspect ratio (1:1).</p>
              </div>

              {/* Duration - Configurable */}
              <div className="space-y-2">
                <Label htmlFor="duration">Duration (days) *</Label>
                <div className="flex items-center gap-2">
                  <Calendar className="h-4 w-4 text-muted-foreground" />
                  <Input
                    id="duration"
                    type="number"
                    min={1}
                    max={365}
                    value={formData.duration_days}
                    onChange={(e) => setFormData({ ...formData, duration_days: e.target.value })}
                    className="bg-input w-24"
                    required
                  />
                  <span className="text-sm text-muted-foreground">days per subscription cycle</span>
                </div>
              </div>

              {/* Description */}
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  placeholder="Optional description..."
                  value={formData.description}
                  onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                  className="bg-input"
                  rows={2}
                />
              </div>

              {/* Active Toggle */}
              <div className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                <div>
                  <Label>Status</Label>
                  <p className="text-xs text-muted-foreground">Active services are visible to agents</p>
                </div>
                <Switch
                  checked={formData.is_active}
                  onCheckedChange={(checked) => setFormData({ ...formData, is_active: checked })}
                />
              </div>

              <DialogFooter>
                <Button type="button" variant="outline" onClick={closeDialog}>Cancel</Button>
                <Button type="submit" variant="glow" disabled={isPending}>
                  {isPending ? (
                    <><Loader2 className="h-4 w-4 animate-spin" />{editingProduct ? "Updating..." : "Creating..."}</>
                  ) : editingProduct ? "Update Service" : "Create Service"}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {products?.map((product) => {
            const colors = getServiceColors(product.name);
            return (
              <Card key={product.id} className={`glass ${!product.is_active ? "opacity-60" : ""}`}>
                <CardHeader className="pb-3">
                  <div className="flex items-start justify-between">
                    <div className="flex items-center gap-3">
                      {product.thumbnail_url ? (
                        <Avatar className="h-12 w-12 rounded-lg">
                          <AvatarImage src={product.thumbnail_url} className="object-cover" />
                          <AvatarFallback className={`rounded-lg ${colors.bgColor}`}>
                            <Tv className={`h-6 w-6 ${colors.color}`} />
                          </AvatarFallback>
                        </Avatar>
                      ) : (
                        <div className={`h-12 w-12 rounded-lg flex items-center justify-center ${colors.bgColor}`}>
                          <Tv className={`h-6 w-6 ${colors.color}`} />
                        </div>
                      )}
                      <div>
                        <CardTitle className="text-base">{product.name}</CardTitle>
                        <p className="text-xs text-muted-foreground">{product.duration_days} days</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={product.is_active}
                        onCheckedChange={(checked) => toggleActiveMutation.mutate({ id: product.id, is_active: checked })}
                        disabled={toggleActiveMutation.isPending}
                      />
                      <Badge variant={product.is_active ? "default" : "secondary"}>
                        {product.is_active ? "Active" : "Inactive"}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  {product.description && (
                    <p className="text-sm text-muted-foreground mb-4 line-clamp-2">{product.description}</p>
                  )}
                  <div className="flex gap-2">
                    <Button variant="outline" size="sm" className="flex-1" onClick={() => openEditDialog(product)}>
                      <Edit2 className="h-4 w-4 mr-1" />Edit
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="text-destructive"
                      onClick={() => setDeleteConfirmId(product.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </CardContent>
              </Card>
            );
          })}
          {products?.length === 0 && (
            <Card className="glass col-span-full">
              <CardContent className="flex flex-col items-center justify-center py-12">
                <Music className="h-16 w-16 text-muted-foreground mb-4" />
                <h3 className="text-lg font-semibold mb-2">No Streaming Services</h3>
                <p className="text-muted-foreground mb-4">Add streaming services for admins to price and sell.</p>
              </CardContent>
            </Card>
          )}
        </div>
      )}

      {/* Delete Confirmation */}
      <AlertDialog open={!!deleteConfirmId} onOpenChange={() => setDeleteConfirmId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Streaming Service?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete the service and its pricing. Services with active subscriptions cannot be deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => deleteConfirmId && deleteProductMutation.mutate(deleteConfirmId)}
              className="bg-destructive text-destructive-foreground"
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
};

export default StreamingServicesAdmin;
