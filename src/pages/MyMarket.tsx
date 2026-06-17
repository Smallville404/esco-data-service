import { useState, useRef, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  SneatFieldGroup,
  SneatFieldLabel,
  SneatProductSection,
  sneatFieldInputClass,
  sneatFieldTextareaClass,
} from "@/components/storefront/SneatFormField";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import { 
  Plus, 
  Store, 
  Package, 
  Edit2, 
  Trash2, 
  ExternalLink,
  Loader2,
  ImageIcon,
  ShoppingBag,
  Star,
  TrendingUp,
  Upload,
  X,
  Tag,
  Layers,
  Search,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { getStorefrontUrl } from "@/lib/storefrontUrl";
import { useStorefrontSetupStatus } from "@/components/storefront/StorefrontSetupReminder";

interface ProductVariant {
  name: string;
  options: {
    value: string;
    priceAdjustment?: number;
  }[];
}

interface StoreProduct {
  id: string;
  owner_id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  category: string | null;
  subcategory: string | null;
  stock_quantity: number;
  is_active: boolean;
  is_featured: boolean;
  is_promoted: boolean;
  gallery_urls: string[] | null;
  tags: string[] | null;
  has_variants: boolean;
  variants: any[];
  sku: string | null;
  created_at: string;
}

const CATEGORY_OPTIONS = [
  "Electronics",
  "Clothing",
  "Accessories",
  "Home & Living",
  "Beauty & Health",
  "Food & Beverages",
  "Sports & Outdoors",
  "Books & Media",
  "Services",
  "Other",
];

const MyMarket = () => {
  const { user, profile } = useAuth();
  const { isStorefrontSetup, storeUsername, storeName } = useStorefrontSetupStatus();
  const publicStoreUrl =
    isStorefrontSetup && storeUsername ? getStorefrontUrl(storeUsername) : null;
  const queryClient = useQueryClient();
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState<StoreProduct | null>(null);
  const [activeTab, setActiveTab] = useState("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [uploadingImage, setUploadingImage] = useState(false);
  const [uploadingGallery, setUploadingGallery] = useState(false);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  
  const [formData, setFormData] = useState({
    name: "",
    description: "",
    price: "",
    image_url: "",
    category: "",
    subcategory: "",
    stock_quantity: "0",
    is_featured: false,
    is_promoted: false,
    gallery_urls: [] as string[],
    tags: [] as string[],
    sku: "",
    has_variants: false,
    variants: [] as ProductVariant[],
  });
  const [tagInput, setTagInput] = useState("");
  const [variantName, setVariantName] = useState("");
  const [variantOption, setVariantOption] = useState("");
  const [variantPriceAdj, setVariantPriceAdj] = useState("");

  const { data: products, isLoading } = useQuery({
    queryKey: ["market-products", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("store_products")
        .select("*")
        .eq("owner_id", user?.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as StoreProduct[];
    },
    enabled: !!user?.id,
  });

  const uploadImage = async (file: File) => {
    if (!user?.id) return null;
    const fileExt = file.name.split(".").pop();
    const fileName = `${user.id}/product-${Date.now()}.${fileExt}`;
    
    const { error: uploadError } = await supabase.storage
      .from("storefront-assets")
      .upload(fileName, file, { upsert: true });
      
    if (uploadError) throw uploadError;
    
    const { data: urlData } = supabase.storage
      .from("storefront-assets")
      .getPublicUrl(fileName);
      
    return urlData.publicUrl;
  };

  const handleMainImageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    
    if (!file.type.startsWith("image/")) {
      toast({ title: "Please select an image file", variant: "destructive" });
      return;
    }
    
    if (file.size > 5 * 1024 * 1024) {
      toast({ title: "Image must be less than 5MB", variant: "destructive" });
      return;
    }
    
    setUploadingImage(true);
    try {
      const url = await uploadImage(file);
      if (url) {
        setFormData({ ...formData, image_url: url });
        toast({ title: "Image uploaded" });
      }
    } catch (error: any) {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    } finally {
      setUploadingImage(false);
    }
  };

  const handleGalleryUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files) return;
    
    setUploadingGallery(true);
    try {
      const urls: string[] = [];
      for (const file of Array.from(files)) {
        if (file.type.startsWith("image/") && file.size <= 5 * 1024 * 1024) {
          const url = await uploadImage(file);
          if (url) urls.push(url);
        }
      }
      setFormData({ ...formData, gallery_urls: [...formData.gallery_urls, ...urls] });
      toast({ title: `${urls.length} images added to gallery` });
    } catch (error: any) {
      toast({ title: "Upload failed", description: error.message, variant: "destructive" });
    } finally {
      setUploadingGallery(false);
    }
  };

  const removeGalleryImage = (index: number) => {
    setFormData({
      ...formData,
      gallery_urls: formData.gallery_urls.filter((_, i) => i !== index),
    });
  };

  const addTag = () => {
    if (tagInput.trim() && !formData.tags.includes(tagInput.trim())) {
      setFormData({ ...formData, tags: [...formData.tags, tagInput.trim()] });
      setTagInput("");
    }
  };

  const removeTag = (tag: string) => {
    setFormData({ ...formData, tags: formData.tags.filter((t) => t !== tag) });
  };

  // Variant management functions
  const addVariant = () => {
    if (!variantName.trim()) return;
    const existing = formData.variants.find((v) => v.name === variantName.trim());
    if (existing) {
      toast({ title: "Variant type already exists", variant: "destructive" });
      return;
    }
    setFormData({
      ...formData,
      has_variants: true,
      variants: [...formData.variants, { name: variantName.trim(), options: [] }],
    });
    setVariantName("");
  };

  const removeVariant = (name: string) => {
    const newVariants = formData.variants.filter((v) => v.name !== name);
    setFormData({
      ...formData,
      has_variants: newVariants.length > 0,
      variants: newVariants,
    });
  };

  const addVariantOption = (variantName: string) => {
    if (!variantOption.trim()) return;
    const newVariants = formData.variants.map((v) => {
      if (v.name === variantName) {
        const optExists = v.options.some((o) => o.value === variantOption.trim());
        if (optExists) return v;
        return {
          ...v,
          options: [
            ...v.options,
            {
              value: variantOption.trim(),
              priceAdjustment: variantPriceAdj ? parseFloat(variantPriceAdj) : 0,
            },
          ],
        };
      }
      return v;
    });
    setFormData({ ...formData, variants: newVariants });
    setVariantOption("");
    setVariantPriceAdj("");
  };

  const removeVariantOption = (variantName: string, optionValue: string) => {
    const newVariants = formData.variants.map((v) => {
      if (v.name === variantName) {
        return { ...v, options: v.options.filter((o) => o.value !== optionValue) };
      }
      return v;
    });
    setFormData({ ...formData, variants: newVariants });
  };

  const createMutation = useMutation({
    mutationFn: async (product: { name: string; price: number; [key: string]: any }) => {
      const { error } = await supabase.from("store_products").insert({
        name: product.name,
        price: product.price,
        owner_id: user?.id as string,
        description: product.description || null,
        image_url: product.image_url || null,
        category: product.category || null,
        subcategory: product.subcategory || null,
        stock_quantity: product.stock_quantity || 0,
        is_active: product.is_active ?? true,
        is_featured: product.is_featured ?? false,
        is_promoted: product.is_promoted ?? false,
        gallery_urls: product.gallery_urls || null,
        tags: product.tags || null,
        sku: product.sku || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Product added to market" });
      queryClient.invalidateQueries({ queryKey: ["market-products"] });
      closeDialog();
    },
    onError: (error) => {
      toast({ title: "Error creating product", description: error.message, variant: "destructive" });
    },
  });

  const updateMutation = useMutation({
    mutationFn: async ({ id, ...product }: Partial<StoreProduct> & { id: string }) => {
      const { error } = await supabase.from("store_products").update(product).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Product updated" });
      queryClient.invalidateQueries({ queryKey: ["market-products"] });
      closeDialog();
    },
    onError: (error) => {
      toast({ title: "Error updating product", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("store_products").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Product removed" });
      queryClient.invalidateQueries({ queryKey: ["market-products"] });
    },
    onError: (error) => {
      toast({ title: "Error deleting product", description: error.message, variant: "destructive" });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, field, value }: { id: string; field: string; value: boolean }) => {
      const { error } = await supabase.from("store_products").update({ [field]: value }).eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["market-products"] });
    },
  });

  const resetProductForm = () => {
    setFormData({
      name: "",
      description: "",
      price: "",
      image_url: "",
      category: "",
      subcategory: "",
      stock_quantity: "0",
      is_featured: false,
      is_promoted: false,
      gallery_urls: [],
      tags: [],
      sku: "",
      has_variants: false,
      variants: [],
    });
    setTagInput("");
    setVariantName("");
    setVariantOption("");
    setVariantPriceAdj("");
  };

  const closeDialog = () => {
    setIsDialogOpen(false);
    setEditingProduct(null);
    resetProductForm();
  };

  const openAddDialog = () => {
    setEditingProduct(null);
    resetProductForm();
    setIsDialogOpen(true);
  };

  const openEditDialog = (product: StoreProduct) => {
    setEditingProduct(product);
    setFormData({
      name: product.name,
      description: product.description || "",
      price: String(product.price),
      image_url: product.image_url || "",
      category: product.category || "",
      subcategory: product.subcategory || "",
      stock_quantity: String(product.stock_quantity),
      is_featured: product.is_featured || false,
      is_promoted: product.is_promoted || false,
      gallery_urls: product.gallery_urls || [],
      tags: product.tags || [],
      sku: product.sku || "",
      has_variants: product.has_variants || false,
      variants: (product.variants as ProductVariant[]) || [],
    });
    setIsDialogOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: formData.name,
      description: formData.description || null,
      price: parseFloat(formData.price),
      image_url: formData.image_url || null,
      category: formData.category || null,
      subcategory: formData.subcategory || null,
      stock_quantity: parseInt(formData.stock_quantity) || 0,
      is_active: true,
      is_featured: formData.is_featured,
      is_promoted: formData.is_promoted,
      gallery_urls: formData.gallery_urls.length > 0 ? formData.gallery_urls : null,
      tags: formData.tags.length > 0 ? formData.tags : null,
      sku: formData.sku || null,
      has_variants: formData.has_variants,
      variants: formData.variants.length > 0 ? formData.variants : null,
    };

    if (editingProduct) {
      updateMutation.mutate({ id: editingProduct.id, ...payload });
    } else {
      createMutation.mutate(payload);
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  const productStats = useMemo(
    () => ({
      total: products?.length ?? 0,
      active: products?.filter((p) => p.is_active).length ?? 0,
      featured: products?.filter((p) => p.is_featured).length ?? 0,
      promoted: products?.filter((p) => p.is_promoted).length ?? 0,
    }),
    [products],
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products?.filter((p) => {
      if (activeTab === "featured" && !p.is_featured) return false;
      if (activeTab === "promoted" && !p.is_promoted) return false;
      if (activeTab === "hidden" && p.is_active) return false;
      if (q) {
        const haystack = [p.name, p.category, p.subcategory, p.sku, ...(p.tags ?? [])]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [products, activeTab, searchQuery]);

  const productFormDialog = (
    <Dialog
      open={isDialogOpen}
      onOpenChange={(open) => {
        if (!open) closeDialog();
        else setIsDialogOpen(true);
      }}
    >
      <DialogContent className="sneat-product-dialog">
            <DialogHeader className="sneat-product-dialog-header text-left">
              <DialogTitle asChild>
                <h2>{editingProduct ? "Edit Product" : "Add New Product"}</h2>
              </DialogTitle>
              <DialogDescription>
                {editingProduct
                  ? "Update details shown on your public storefront."
                  : "Fill in the details customers will see on your storefront Products tab."}
              </DialogDescription>
            </DialogHeader>
            <form onSubmit={handleSubmit}>
              <div className="sneat-product-dialog-body">
                <div className="sneat-product-form-grid">
                  <SneatFieldGroup className="sm:col-span-2">
                    <SneatFieldLabel htmlFor="name" required>
                      Product Name
                    </SneatFieldLabel>
                    <Input
                      id="name"
                      placeholder="e.g., Wireless Headphones"
                      value={formData.name}
                      onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                      className={sneatFieldInputClass}
                      required
                    />
                  </SneatFieldGroup>
                  <SneatFieldGroup className="sm:col-span-2">
                    <SneatFieldLabel htmlFor="description">Description</SneatFieldLabel>
                    <Textarea
                      id="description"
                      placeholder="Detailed product description..."
                      value={formData.description}
                      onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                      className={sneatFieldTextareaClass}
                      rows={3}
                    />
                  </SneatFieldGroup>
                  <SneatFieldGroup>
                    <SneatFieldLabel htmlFor="price" required>
                      Price (GH₵)
                    </SneatFieldLabel>
                    <Input
                      id="price"
                      type="number"
                      step="0.01"
                      placeholder="0.00"
                      value={formData.price}
                      onChange={(e) => setFormData({ ...formData, price: e.target.value })}
                      className={sneatFieldInputClass}
                      required
                    />
                  </SneatFieldGroup>
                  <SneatFieldGroup>
                    <SneatFieldLabel htmlFor="stock">Stock Quantity</SneatFieldLabel>
                    <Input
                      id="stock"
                      type="number"
                      placeholder="0"
                      value={formData.stock_quantity}
                      onChange={(e) => setFormData({ ...formData, stock_quantity: e.target.value })}
                      className={sneatFieldInputClass}
                    />
                  </SneatFieldGroup>
                  <SneatFieldGroup>
                    <SneatFieldLabel htmlFor="category">Category</SneatFieldLabel>
                    <Select
                      value={formData.category}
                      onValueChange={(v) => setFormData({ ...formData, category: v })}
                    >
                      <SelectTrigger id="category" className={sneatFieldInputClass}>
                        <SelectValue placeholder="Select category" />
                      </SelectTrigger>
                      <SelectContent>
                        {CATEGORY_OPTIONS.map((cat) => (
                          <SelectItem key={cat} value={cat}>
                            {cat}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </SneatFieldGroup>
                  <SneatFieldGroup>
                    <SneatFieldLabel htmlFor="subcategory">Subcategory</SneatFieldLabel>
                    <Input
                      id="subcategory"
                      placeholder="e.g., Wireless Audio"
                      value={formData.subcategory}
                      onChange={(e) => setFormData({ ...formData, subcategory: e.target.value })}
                      className={sneatFieldInputClass}
                    />
                  </SneatFieldGroup>
                  <SneatFieldGroup className="sm:col-span-2">
                    <SneatFieldLabel htmlFor="sku">SKU (Optional)</SneatFieldLabel>
                    <Input
                      id="sku"
                      placeholder="e.g., WH-2024-001"
                      value={formData.sku}
                      onChange={(e) => setFormData({ ...formData, sku: e.target.value })}
                      className={sneatFieldInputClass}
                    />
                  </SneatFieldGroup>
                </div>

                <SneatProductSection title="Images" icon={ImageIcon}>
                  <SneatFieldGroup>
                    <SneatFieldLabel>Main Image</SneatFieldLabel>
                    <div className="sneat-upload-row">
                      <div
                        className="sneat-upload-preview"
                        onClick={() => imageInputRef.current?.click()}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => e.key === "Enter" && imageInputRef.current?.click()}
                      >
                        {uploadingImage ? (
                          <Loader2 className="h-7 w-7 animate-spin text-[#f97316]" />
                        ) : formData.image_url ? (
                          <img src={formData.image_url} alt="Product preview" />
                        ) : (
                          <ImageIcon />
                        )}
                      </div>
                      <div className="sneat-upload-actions">
                        <input
                          ref={imageInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleMainImageUpload}
                          className="hidden"
                        />
                        <button
                          type="button"
                          className="sneat-upload-btn"
                          onClick={() => imageInputRef.current?.click()}
                          disabled={uploadingImage}
                        >
                          <Upload className="h-4 w-4" />
                          Upload Image
                        </button>
                        {formData.image_url && (
                          <button
                            type="button"
                            className="sneat-upload-btn text-[#ff3e1d] hover:border-[#ff3e1d]/30 hover:bg-[#fff5f5] hover:text-[#ff3e1d]"
                            onClick={() => setFormData({ ...formData, image_url: "" })}
                          >
                            <Trash2 className="h-4 w-4" />
                            Remove
                          </button>
                        )}
                        <p className="sneat-upload-hint">JPG or PNG, max 5MB. Shown as the product cover.</p>
                      </div>
                    </div>
                  </SneatFieldGroup>

                  <SneatFieldGroup className="mt-5">
                    <SneatFieldLabel>Gallery Images</SneatFieldLabel>
                    <div className="sneat-gallery-grid">
                      {formData.gallery_urls.map((url, idx) => (
                        <div key={idx} className="sneat-gallery-thumb">
                          <img src={url} alt="" />
                          <button type="button" onClick={() => removeGalleryImage(idx)} aria-label="Remove image">
                            <X className="h-4 w-4 text-white" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        className="sneat-gallery-add"
                        onClick={() => galleryInputRef.current?.click()}
                        disabled={uploadingGallery}
                        aria-label="Add gallery image"
                      >
                        {uploadingGallery ? (
                          <Loader2 className="h-5 w-5 animate-spin" />
                        ) : (
                          <Plus className="h-5 w-5" />
                        )}
                      </button>
                    </div>
                    <input
                      ref={galleryInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleGalleryUpload}
                      className="hidden"
                    />
                    <p className="sneat-upload-hint mt-2">Add extra photos for the product detail view.</p>
                  </SneatFieldGroup>
                </SneatProductSection>

                <SneatProductSection title="Tags" icon={Tag}>
                  <div className="sneat-tag-input-row">
                    <Input
                      placeholder="Add a tag..."
                      value={tagInput}
                      onChange={(e) => setTagInput(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && (e.preventDefault(), addTag())}
                      className={cn(sneatFieldInputClass, "flex-1")}
                    />
                    <Button type="button" className="sneat-upload-btn shrink-0 px-3" onClick={addTag}>
                      <Tag className="h-4 w-4" />
                    </Button>
                  </div>
                  {formData.tags.length > 0 && (
                    <div className="mt-3 flex flex-wrap gap-2">
                      {formData.tags.map((tag) => (
                        <span key={tag} className="sneat-tag-pill">
                          {tag}
                          <button type="button" onClick={() => removeTag(tag)} aria-label={`Remove ${tag}`}>
                            <X className="h-3 w-3" />
                          </button>
                        </span>
                      ))}
                    </div>
                  )}
                </SneatProductSection>

                <SneatProductSection title="Product Variants" icon={Layers}>
                  <div className="mb-4 flex items-center justify-between rounded-xl border border-[#e4e6ef] bg-[#fafbfc] px-4 py-3">
                    <span className="text-sm font-medium text-[#697a8d]">Enable size, color, or other options</span>
                    <Switch
                      checked={formData.has_variants}
                      onCheckedChange={(checked) =>
                        setFormData({
                          ...formData,
                          has_variants: checked,
                          variants: checked ? formData.variants : [],
                        })
                      }
                    />
                  </div>

                  {formData.has_variants && (
                    <div className="sneat-variants-panel">
                      <div className="flex gap-2">
                        <Input
                          placeholder="Variant type (e.g., Size, Color)"
                          value={variantName}
                          onChange={(e) => setVariantName(e.target.value)}
                          className={cn(sneatFieldInputClass, "flex-1")}
                        />
                        <Button type="button" className="sneat-upload-btn shrink-0" onClick={addVariant}>
                          <Plus className="h-4 w-4" />
                        </Button>
                      </div>

                      {formData.variants.map((variant) => (
                        <div key={variant.name} className="sneat-variant-card">
                          <div className="sneat-variant-card-header">
                            <span>{variant.name}</span>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-8 w-8 p-0 text-[#ff3e1d] hover:bg-[#fff5f5]"
                              onClick={() => removeVariant(variant.name)}
                            >
                              <Trash2 className="h-4 w-4" />
                            </Button>
                          </div>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <Input
                              placeholder="Option (e.g., Large, Red)"
                              value={variantOption}
                              onChange={(e) => setVariantOption(e.target.value)}
                              className={cn(sneatFieldInputClass, "flex-1")}
                            />
                            <Input
                              type="number"
                              placeholder="+/- Price"
                              value={variantPriceAdj}
                              onChange={(e) => setVariantPriceAdj(e.target.value)}
                              className={cn(sneatFieldInputClass, "sm:w-28")}
                            />
                            <Button
                              type="button"
                              className="sneat-upload-btn shrink-0"
                              onClick={() => addVariantOption(variant.name)}
                            >
                              Add
                            </Button>
                          </div>
                          {variant.options.length > 0 && (
                            <div className="flex flex-wrap gap-2">
                              {variant.options.map((opt) => (
                                <span key={opt.value} className="sneat-tag-pill">
                                  {opt.value}
                                  {opt.priceAdjustment !== 0 && (
                                    <span className="opacity-70">
                                      ({opt.priceAdjustment! > 0 ? "+" : ""}₵{opt.priceAdjustment})
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => removeVariantOption(variant.name, opt.value)}
                                  >
                                    <X className="h-3 w-3" />
                                  </button>
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}

                      {formData.variants.length === 0 && (
                        <p className="py-2 text-center text-sm text-[#a1acb8]">
                          Add variant types like Size, Color, or Material
                        </p>
                      )}
                    </div>
                  )}
                </SneatProductSection>

                <SneatProductSection title="Visibility" icon={Star}>
                  <div className="sneat-visibility-grid">
                    <div className="sneat-visibility-card">
                      <span className="sneat-visibility-card-label">
                        <Star className="h-4 w-4 text-[#ffab00]" />
                        Featured
                      </span>
                      <Switch
                        checked={formData.is_featured}
                        onCheckedChange={(checked) => setFormData({ ...formData, is_featured: checked })}
                      />
                    </div>
                    <div className="sneat-visibility-card">
                      <span className="sneat-visibility-card-label">
                        <TrendingUp className="h-4 w-4 text-[#ff3e1d]" />
                        Promoted
                      </span>
                      <Switch
                        checked={formData.is_promoted}
                        onCheckedChange={(checked) => setFormData({ ...formData, is_promoted: checked })}
                      />
                    </div>
                  </div>
                </SneatProductSection>
              </div>

              <DialogFooter className="sneat-product-dialog-footer">
                <Button
                  type="button"
                  variant="outline"
                  className="sneat-product-dialog-cancel"
                  onClick={() => setIsDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button type="submit" className="sneat-product-dialog-submit" disabled={isPending}>
                  {isPending ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      {editingProduct ? "Updating..." : "Adding..."}
                    </>
                  ) : editingProduct ? (
                    "Update Product"
                  ) : (
                    "Add Product"
                  )}
                </Button>
              </DialogFooter>
            </form>
          </DialogContent>
    </Dialog>
  );

  return (
    <>
      <div className="sneat-products-page animate-fade-in">
        <header className="sneat-products-heading">
          <div>
            <h4>My Products</h4>
            <p>
              Manage ecommerce products displayed on your public storefront under the Products tab.
            </p>
          </div>
          <div className="sneat-products-heading-actions">
            {isStorefrontSetup && publicStoreUrl && (
              <a
                href={publicStoreUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="sneat-products-btn-outline"
              >
                <ExternalLink className="h-4 w-4" />
                {storeName || "View store"}
              </a>
            )}
            <button type="button" className="sneat-products-btn-primary" onClick={openAddDialog}>
              <Plus className="h-4 w-4" />
              Add Product
            </button>
          </div>
        </header>

        <div className="sneat-products-summary-grid">
          <div className="sneat-products-summary-card total">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="sneat-products-summary-label">Total Products</p>
                <p className="sneat-products-summary-value">{productStats.total}</p>
                <small className="sneat-products-summary-meta">In your catalog</small>
              </div>
              <div className="sneat-products-summary-icon">
                <Package className="h-5 w-5 text-[#f97316]" />
              </div>
            </div>
          </div>
          <div className="sneat-products-summary-card active">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="sneat-products-summary-label">Active</p>
                <p className="sneat-products-summary-value">{productStats.active}</p>
                <small className="sneat-products-summary-meta">Visible on storefront</small>
              </div>
              <div className="sneat-products-summary-icon">
                <Store className="h-5 w-5 text-[#56ca00]" />
              </div>
            </div>
          </div>
          <div className="sneat-products-summary-card featured">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="sneat-products-summary-label">Featured</p>
                <p className="sneat-products-summary-value">{productStats.featured}</p>
                <small className="sneat-products-summary-meta">Highlighted items</small>
              </div>
              <div className="sneat-products-summary-icon">
                <Star className="h-5 w-5 text-[#e69a00]" />
              </div>
            </div>
          </div>
          <div className="sneat-products-summary-card promoted">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="sneat-products-summary-label">Promoted</p>
                <p className="sneat-products-summary-value">{productStats.promoted}</p>
                <small className="sneat-products-summary-meta">Boosted visibility</small>
              </div>
              <div className="sneat-products-summary-icon">
                <TrendingUp className="h-5 w-5 text-[#ff3e1d]" />
              </div>
            </div>
          </div>
        </div>

        <div className="sneat-products-shell">
          <div className="sneat-products-toolbar">
            <div>
              <h5>Product catalog</h5>
              <small>
                {filteredProducts?.length ?? 0} of {productStats.total} products
                {searchQuery.trim() ? " (filtered)" : ""}
              </small>
            </div>
            <div className="sneat-products-toolbar-end">
              <div className="sneat-products-search">
                <Search aria-hidden />
                <input
                  type="search"
                  placeholder="Search products..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  aria-label="Search products"
                />
              </div>
            </div>
          </div>

          <div className="sneat-products-tabs-bar">
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="sneat-pill-tabs">
                <TabsTrigger value="all" className="sneat-pill-tab">
                  All
                </TabsTrigger>
                <TabsTrigger value="featured" className="sneat-pill-tab">
                  <Star className="h-4 w-4" />
                  Featured
                </TabsTrigger>
                <TabsTrigger value="promoted" className="sneat-pill-tab">
                  <TrendingUp className="h-4 w-4" />
                  Promoted
                </TabsTrigger>
                <TabsTrigger value="hidden" className="sneat-pill-tab">
                  Hidden
                </TabsTrigger>
              </TabsList>
            </Tabs>
          </div>

          <div className="sneat-products-panel">
            {isLoading ? (
              <div className="sneat-products-loading">
                <Loader2 className="animate-spin" />
                <p>Loading products...</p>
              </div>
            ) : filteredProducts?.length === 0 ? (
              <div className="sneat-products-empty">
                <div className="sneat-products-empty-icon">
                  <ShoppingBag className="h-10 w-10" />
                </div>
                <h3>
                  {productStats.total === 0 ? "No products yet" : "No matching products"}
                </h3>
                <p>
                  {productStats.total === 0
                    ? "Add your first product to start selling on your storefront Products tab."
                    : "Try a different filter or search term."}
                </p>
                {productStats.total === 0 && (
                  <button type="button" className="sneat-products-btn-primary" onClick={openAddDialog}>
                    <Plus className="h-4 w-4" />
                    Add Your First Product
                  </button>
                )}
              </div>
            ) : (
              <div className="sneat-products-table-wrap">
                <table className="sneat-products-table">
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Stock</th>
                      <th>Price</th>
                      <th>Status</th>
                      <th className="text-right">Visible</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredProducts.map((product) => (
                      <tr
                        key={product.id}
                        className={cn(!product.is_active && "is-hidden-row")}
                      >
                        <td>
                          <div className="sneat-products-table-product">
                            <div className="sneat-products-table-thumb">
                              {product.image_url ? (
                                <img src={product.image_url} alt="" />
                              ) : (
                                <ImageIcon />
                              )}
                            </div>
                            <div className="min-w-0">
                              <span className="sneat-products-table-name">{product.name}</span>
                              {product.sku && (
                                <span className="sneat-products-table-sku">SKU: {product.sku}</span>
                              )}
                            </div>
                          </div>
                        </td>
                        <td>
                          {product.category ? (
                            <span>{product.category}</span>
                          ) : (
                            <span className="text-[#c7cdd4]">—</span>
                          )}
                        </td>
                        <td>
                          <strong className="text-[#566a7f]">{product.stock_quantity}</strong>
                        </td>
                        <td>
                          <span className="sneat-products-table-price">
                            GH₵ {product.price.toLocaleString()}
                          </span>
                        </td>
                        <td>
                          <div className="sneat-products-status-badges">
                            <span
                              className={cn(
                                "sneat-products-status-pill",
                                product.is_active
                                  ? "sneat-products-status-pill--active"
                                  : "sneat-products-status-pill--hidden",
                              )}
                            >
                              {product.is_active ? "Active" : "Hidden"}
                            </span>
                            {product.is_featured && (
                              <span className="sneat-products-status-pill sneat-products-status-pill--featured">
                                Featured
                              </span>
                            )}
                            {product.is_promoted && (
                              <span className="sneat-products-status-pill sneat-products-status-pill--promoted">
                                Promoted
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="sneat-products-visibility">
                            <Switch
                              checked={product.is_active}
                              onCheckedChange={(checked) =>
                                toggleMutation.mutate({
                                  id: product.id,
                                  field: "is_active",
                                  value: checked,
                                })
                              }
                            />
                          </div>
                        </td>
                        <td>
                          <div className="sneat-products-table-actions">
                            <button
                              type="button"
                              className="sneat-products-action-btn"
                              onClick={() => openEditDialog(product)}
                              aria-label={`Edit ${product.name}`}
                            >
                              <Edit2 className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              className="sneat-products-action-btn sneat-products-action-btn--danger"
                              onClick={() => {
                                if (confirm("Remove this product?")) {
                                  deleteMutation.mutate(product.id);
                                }
                              }}
                              aria-label={`Delete ${product.name}`}
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </div>
      {productFormDialog}
    </>
  );
};

export default MyMarket;
