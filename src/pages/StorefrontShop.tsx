import { useState, useMemo, useEffect, useRef } from "react";
import { useParams, Link } from "react-router-dom";
import { getAppUrl, getStorefrontPath } from "@/lib/storefrontUrl";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  Store,
  Search,
  ShoppingCart,
  AlertCircle,
  Loader2,
  ArrowLeft,
  Package,
  Filter,
  SlidersHorizontal,
  Heart,
  Star,
  Plus,
  Minus,
  X,
  MessageCircle,
  Grid3X3,
  List,
  TrendingUp,
  ChevronRight,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { openWhatsAppChat } from "@/lib/phoneNumber";
import defaultLogo from "@/assets/logo.png";

interface CartItem {
  id: string;
  name: string;
  price: number;
  quantity: number;
  image_url?: string | null;
  variant?: string;
  variantPrice?: number;
}

interface ProductVariant {
  name: string;
  options: {
    value: string;
    priceAdjustment?: number;
  }[];
}

interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  category: string | null;
  subcategory?: string | null;
  stock_quantity: number;
  is_active: boolean;
  is_featured?: boolean;
  is_promoted?: boolean;
  gallery_urls?: string[] | null;
  tags?: string[] | null;
  has_variants?: boolean;
  variants?: ProductVariant[] | any;
}

export default function StorefrontShop() {
  const { username } = useParams<{ username: string }>();
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [selectedPriceRange, setSelectedPriceRange] = useState<string>("all");
  const [sortBy, setSortBy] = useState<string>("newest");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [activeTab, setActiveTab] = useState<"all" | "featured" | "promoted">("all");
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [activeGalleryIndex, setActiveGalleryIndex] = useState(0);
  const [selectedVariants, setSelectedVariants] = useState<Record<string, string>>({});
  const [filterOpen, setFilterOpen] = useState(false);

  // Store original document metadata for cleanup
  const originalMetaRef = useRef({
    title: document.title,
    description: document.querySelector('meta[name="description"]')?.getAttribute("content") || "",
    favicon: (document.querySelector("link[rel~='icon']") as HTMLLinkElement)?.href || "",
  });

  // Fetch agent profile using case-insensitive RPC
  const { data: agent, isLoading: loadingAgent, error: agentError } = useQuery({
    queryKey: ["shop-agent", username?.toLowerCase()],
    queryFn: async () => {
      const { data, error } = await supabase
        .rpc("get_public_storefront_profile", { p_username: username })
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!username,
  });

  // Update page metadata based on store data
  useEffect(() => {
    if (!agent) return;

    const storeName = agent.store_name || agent.business_name || `Store`;
    const storeDescription = agent.store_description || `Shop products and services at ${storeName}`;
    const storeFavicon = agent.store_logo_url || defaultLogo;

    // Update document title
    document.title = storeName;

    // Update meta description
    let metaDescription = document.querySelector('meta[name="description"]');
    if (!metaDescription) {
      metaDescription = document.createElement("meta");
      metaDescription.setAttribute("name", "description");
      document.head.appendChild(metaDescription);
    }
    metaDescription.setAttribute("content", storeDescription);

    // Update OG meta tags
    const updateOGMeta = (property: string, content: string) => {
      let meta = document.querySelector(`meta[property="${property}"]`);
      if (!meta) {
        meta = document.createElement("meta");
        meta.setAttribute("property", property);
        document.head.appendChild(meta);
      }
      meta.setAttribute("content", content);
    };

    updateOGMeta("og:title", storeName);
    updateOGMeta("og:description", storeDescription);
    if (storeFavicon) updateOGMeta("og:image", storeFavicon);

    // Update favicon
    let faviconLink = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
    if (!faviconLink) {
      faviconLink = document.createElement("link");
      faviconLink.setAttribute("rel", "icon");
      document.head.appendChild(faviconLink);
    }
    faviconLink.href = storeFavicon;

    // Cleanup on unmount - restore original metadata
    return () => {
      document.title = originalMetaRef.current.title;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) metaDesc.setAttribute("content", originalMetaRef.current.description);
      const favicon = document.querySelector("link[rel~='icon']") as HTMLLinkElement;
      if (favicon && originalMetaRef.current.favicon) favicon.href = originalMetaRef.current.favicon;
    };
  }, [agent]);

  // Fetch all products
  const { data: products, isLoading: loadingProducts } = useQuery({
    queryKey: ["shop-products", agent?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("store_products")
        .select("*")
        .eq("owner_id", agent?.id)
        .eq("is_active", true)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Product[];
    },
    enabled: !!agent?.id,
  });

  // Extract unique categories
  const categories = useMemo(() => {
    if (!products) return [];
    const cats = [...new Set(products.map((p) => p.category).filter(Boolean))] as string[];
    return cats.sort();
  }, [products]);

  const priceRanges = useMemo(
    () => [
      { id: "0-50", label: "Under GHS 50", min: 0, max: 50 },
      { id: "50-100", label: "GHS 50 - 100", min: 50, max: 100 },
      { id: "100-200", label: "GHS 100 - 200", min: 100, max: 200 },
      { id: "200-500", label: "GHS 200 - 500", min: 200, max: 500 },
      { id: "500+", label: "GHS 500+", min: 500, max: null },
    ],
    []
  );

  // Filter and sort products
  const filteredProducts = useMemo(() => {
    if (!products) return [];
    
    let filtered = products;
    
    // Search filter
    if (searchQuery) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(
        (p) =>
          p.name.toLowerCase().includes(query) ||
          p.description?.toLowerCase().includes(query) ||
          p.category?.toLowerCase().includes(query) ||
          p.tags?.some((t: string) => t.toLowerCase().includes(query))
      );
    }
    
    // Category filter
    if (selectedCategory !== "all") {
      filtered = filtered.filter((p) => p.category === selectedCategory);
    }

    // Price filter
    if (selectedPriceRange !== "all") {
      const range = priceRanges.find((r) => r.id === selectedPriceRange);
      if (range) {
        filtered = filtered.filter(
          (p) => p.price >= range.min && (range.max === null || p.price <= range.max)
        );
      }
    }
    
    // Sorting
    switch (sortBy) {
      case "price-low":
        filtered = [...filtered].sort((a, b) => a.price - b.price);
        break;
      case "price-high":
        filtered = [...filtered].sort((a, b) => b.price - a.price);
        break;
      case "name":
        filtered = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
        break;
      case "newest":
      default:
        // Already sorted by created_at desc
        break;
    }
    
    return filtered;
  }, [products, searchQuery, selectedCategory, selectedPriceRange, sortBy, priceRanges]);

  const displayedProducts = useMemo(() => {
    if (activeTab === "featured") {
      return filteredProducts.filter((p) => p.is_featured);
    }
    if (activeTab === "promoted") {
      return filteredProducts.filter((p) => p.is_promoted);
    }
    return filteredProducts;
  }, [activeTab, filteredProducts]);

  // Calculate price with variant adjustments
  const calculateVariantPrice = (product: Product, variants: Record<string, string>): number => {
    let price = product.price;
    if (product.has_variants && product.variants && Array.isArray(product.variants)) {
      product.variants.forEach((variant: ProductVariant) => {
        const selectedValue = variants[variant.name];
        if (selectedValue) {
          const option = variant.options?.find((o) => o.value === selectedValue);
          if (option?.priceAdjustment) {
            price += option.priceAdjustment;
          }
        }
      });
    }
    return price;
  };

  // Format variant string for cart
  const formatVariantString = (variants: Record<string, string>): string => {
    return Object.entries(variants)
      .filter(([_, value]) => value)
      .map(([key, value]) => `${key}: ${value}`)
      .join(", ");
  };

  // Cart functions
  const addToCart = (product: Product, variantSelections?: Record<string, string>) => {
    const variantString = variantSelections ? formatVariantString(variantSelections) : undefined;
    const finalPrice = variantSelections ? calculateVariantPrice(product, variantSelections) : product.price;
    
    const existingIndex = cart.findIndex(
      (item) => item.id === product.id && item.variant === variantString
    );
    
    if (existingIndex > -1) {
      const newCart = [...cart];
      newCart[existingIndex].quantity += 1;
      setCart(newCart);
    } else {
      setCart([
        ...cart,
        {
          id: product.id,
          name: product.name,
          price: finalPrice,
          quantity: 1,
          image_url: product.image_url,
          variant: variantString,
        },
      ]);
    }
    toast({ title: "Added to cart", description: product.name });
  };

  const updateCartQuantity = (index: number, delta: number) => {
    const newCart = [...cart];
    newCart[index].quantity += delta;
    if (newCart[index].quantity <= 0) {
      newCart.splice(index, 1);
    }
    setCart(newCart);
  };

  const removeFromCart = (index: number) => {
    setCart(cart.filter((_, i) => i !== index));
  };

  const cartTotal = cart.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const handleCheckoutWhatsApp = () => {
    if (!agent?.store_support_whatsapp) {
      toast({ title: "WhatsApp not configured", variant: "destructive" });
      return;
    }
    
    const items = cart
      .map((item) => `• ${item.name}${item.variant ? ` (${item.variant})` : ""} x${item.quantity} - GHS ${(
        item.price * item.quantity
      ).toLocaleString()}`)
      .join("\n");

    const opened = openWhatsAppChat(
      agent.store_support_whatsapp,
      `Hi! I'd like to order:\n\n${items}\n\n*Total: GHS ${cartTotal.toLocaleString()}*\n\nPlease confirm availability.`,
    );
    if (!opened) {
      toast({
        title: "Could not open WhatsApp",
        description: "The store WhatsApp number looks invalid.",
        variant: "destructive",
      });
    }
  };

  const primaryColor = (agent as any)?.store_primary_color || "#FBBF24";
  const accentColor = (agent as any)?.store_accent_color || "#1F2937";

  const filterContent = (
    <div className="space-y-6">
      <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <Filter className="h-4 w-4" />
        Filters
      </div>
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Categories
        </p>
        <div className="space-y-2">
          <Button
            variant={selectedCategory === "all" ? "default" : "outline"}
            size="sm"
            className="w-full justify-start"
            onClick={() => setSelectedCategory("all")}
            style={selectedCategory === "all" ? { backgroundColor: primaryColor } : {}}
          >
            All Products
          </Button>
          {categories.map((cat) => (
            <Button
              key={cat}
              variant={selectedCategory === cat ? "default" : "outline"}
              size="sm"
              className="w-full justify-start"
              onClick={() => setSelectedCategory(cat)}
              style={selectedCategory === cat ? { backgroundColor: primaryColor } : {}}
            >
              {cat}
            </Button>
          ))}
        </div>
      </div>
      <div className="space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Price
        </p>
        <div className="space-y-2">
          <Button
            variant={selectedPriceRange === "all" ? "default" : "outline"}
            size="sm"
            className="w-full justify-start"
            onClick={() => setSelectedPriceRange("all")}
            style={selectedPriceRange === "all" ? { backgroundColor: primaryColor } : {}}
          >
            Any Price
          </Button>
          {priceRanges.map((range) => (
            <Button
              key={range.id}
              variant={selectedPriceRange === range.id ? "default" : "outline"}
              size="sm"
              className="w-full justify-start"
              onClick={() => setSelectedPriceRange(range.id)}
              style={selectedPriceRange === range.id ? { backgroundColor: primaryColor } : {}}
            >
              {range.label}
            </Button>
          ))}
        </div>
      </div>
      {(selectedCategory !== "all" || selectedPriceRange !== "all") && (
        <Button
          variant="ghost"
          size="sm"
          className="w-full justify-start text-muted-foreground"
          onClick={() => {
            setSelectedCategory("all");
            setSelectedPriceRange("all");
          }}
        >
          Clear filters
        </Button>
      )}
    </div>
  );

  if (loadingAgent) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (!agent || agentError) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 text-center">
            <AlertCircle className="h-16 w-16 text-destructive mx-auto mb-4" />
            <h1 className="text-2xl font-bold mb-2">Store Not Found</h1>
            <p className="text-muted-foreground mb-4">This store doesn't exist or is unavailable.</p>
            <a href={getAppUrl("/auth")}>
              <Button variant="outline">Go to Login</Button>
            </a>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="sticky top-0 z-50 bg-background/95 backdrop-blur-lg border-b">
        <div className="container mx-auto px-4 py-3">
          <div className="flex items-center gap-4">
            <Link to={getStorefrontPath(username ?? "")}>
              <Button variant="ghost" size="icon">
                <ArrowLeft className="h-5 w-5" />
              </Button>
            </Link>
            
            <div className="flex items-center gap-2 flex-1">
              {(agent as any)?.store_logo_url ? (
                <img
                  src={(agent as any).store_logo_url}
                  alt=""
                  className="h-8 w-8 rounded-lg object-cover"
                />
              ) : (
                <Store className="h-6 w-6" style={{ color: primaryColor }} />
              )}
              <span className="font-semibold">{agent.store_name || username}</span>
            </div>

            {/* Search */}
            <div className="flex-1 max-w-md relative hidden md:block">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search products..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-10"
              />
            </div>

            {/* Cart Button */}
            <Sheet open={cartOpen} onOpenChange={setCartOpen}>
              <SheetTrigger asChild>
                <Button variant="outline" className="relative">
                  <ShoppingCart className="h-5 w-5" />
                  {cartCount > 0 && (
                    <Badge
                      className="absolute -top-2 -right-2 h-5 w-5 flex items-center justify-center p-0 text-xs"
                      style={{ backgroundColor: primaryColor }}
                    >
                      {cartCount}
                    </Badge>
                  )}
                </Button>
              </SheetTrigger>
              <SheetContent className="w-full sm:max-w-md">
                <SheetHeader>
                  <SheetTitle className="flex items-center gap-2">
                    <ShoppingCart className="h-5 w-5" />
                    Your Cart ({cartCount})
                  </SheetTitle>
                </SheetHeader>
                
                {cart.length === 0 ? (
                  <div className="flex flex-col items-center justify-center h-64 text-center">
                    <ShoppingCart className="h-16 w-16 text-muted-foreground mb-4" />
                    <p className="text-muted-foreground">Your cart is empty</p>
                    <Button variant="outline" className="mt-4" onClick={() => setCartOpen(false)}>
                      Continue Shopping
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col h-full">
                    <ScrollArea className="flex-1 -mx-6 px-6">
                      <div className="space-y-4 py-4">
                        {cart.map((item, idx) => (
                          <div key={`${item.id}-${item.variant}`} className="flex gap-3">
                            <div className="h-16 w-16 rounded-lg bg-muted overflow-hidden flex-shrink-0">
                              {item.image_url ? (
                                <img src={item.image_url} alt="" className="h-full w-full object-cover" />
                              ) : (
                                <div className="h-full w-full flex items-center justify-center">
                                  <Package className="h-6 w-6 text-muted-foreground" />
                                </div>
                              )}
                            </div>
                            <div className="flex-1 min-w-0">
                              <h4 className="font-medium text-sm line-clamp-1">{item.name}</h4>
                              {item.variant && (
                                <p className="text-xs text-muted-foreground">{item.variant}</p>
                              )}
                              <p className="text-sm font-bold" style={{ color: primaryColor }}>
                                GHS {(item.price * item.quantity).toLocaleString()}
                              </p>
                            </div>
                            <div className="flex items-center gap-1">
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => updateCartQuantity(idx, -1)}
                              >
                                <Minus className="h-3 w-3" />
                              </Button>
                              <span className="w-6 text-center text-sm">{item.quantity}</span>
                              <Button
                                variant="outline"
                                size="icon"
                                className="h-7 w-7"
                                onClick={() => updateCartQuantity(idx, 1)}
                              >
                                <Plus className="h-3 w-3" />
                              </Button>
                              <Button
                                variant="ghost"
                                size="icon"
                                className="h-7 w-7 text-destructive"
                                onClick={() => removeFromCart(idx)}
                              >
                                <X className="h-3 w-3" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </ScrollArea>
                    
                    <div className="border-t pt-4 space-y-4">
                      <div className="flex justify-between text-lg font-bold">
                        <span>Total</span>
                        <span style={{ color: primaryColor }}>GHS {cartTotal.toLocaleString()}</span>
                      </div>
                      <Button
                        className="w-full text-white"
                        style={{ backgroundColor: primaryColor }}
                        onClick={handleCheckoutWhatsApp}
                      >
                        <MessageCircle className="h-4 w-4 mr-2" />
                        Checkout via WhatsApp
                      </Button>
                    </div>
                  </div>
                )}
              </SheetContent>
            </Sheet>
          </div>

          {/* Mobile Search */}
          <div className="mt-3 md:hidden relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search products..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>
      </header>

            <main className="container mx-auto px-4 py-6">
        <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
          <aside className="hidden lg:block">
            <div className="sticky top-24">
              <Card className="border border-muted/40 shadow-sm">
                <CardContent className="p-4">{filterContent}</CardContent>
              </Card>
            </div>
          </aside>
          <section className="space-y-6">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex-1 space-y-2">
                <h2 className="text-xl font-semibold text-foreground">
                 Available Product  ({displayedProducts.length})
                </h2>
                <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as typeof activeTab)}>
                  <TabsList className="grid w-full max-w-md grid-cols-3">
                    <TabsTrigger value="all">All</TabsTrigger>
                    <TabsTrigger value="featured">Featured</TabsTrigger>
                    <TabsTrigger value="promoted">Promoted</TabsTrigger>
                  </TabsList>
                </Tabs>
              </div>
              <div className="flex items-center gap-2">
                <Sheet open={filterOpen} onOpenChange={setFilterOpen}>
                  <SheetTrigger asChild>
                    <Button variant="outline" className="lg:hidden">
                      <Filter className="h-4 w-4 mr-2" />
                      Filter
                    </Button>
                  </SheetTrigger>
                  <SheetContent className="w-full sm:max-w-sm">
                    <SheetHeader>
                      <SheetTitle>Filters</SheetTitle>
                    </SheetHeader>
                    <div className="mt-4">{filterContent}</div>
                  </SheetContent>
                </Sheet>
                <Select value={sortBy} onValueChange={setSortBy}>
                  <SelectTrigger className="w-[160px]">
                    <SlidersHorizontal className="h-4 w-4 mr-2" />
                    <SelectValue placeholder="Sort by" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="newest">Newest</SelectItem>
                    <SelectItem value="price-low">Price: Low to High</SelectItem>
                    <SelectItem value="price-high">Price: High to Low</SelectItem>
                    <SelectItem value="name">Name</SelectItem>
                  </SelectContent>
                </Select>
                <div className="hidden sm:flex border rounded-lg">
                  <Button
                    variant={viewMode === "grid" ? "secondary" : "ghost"}
                    size="icon"
                    className="rounded-r-none"
                    onClick={() => setViewMode("grid")}
                  >
                    <Grid3X3 className="h-4 w-4" />
                  </Button>
                  <Button
                    variant={viewMode === "list" ? "secondary" : "ghost"}
                    size="icon"
                    className="rounded-l-none"
                    onClick={() => setViewMode("list")}
                  >
                    <List className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </div>

            {loadingProducts ? (
              <div className="flex items-center justify-center py-12">
                <Loader2 className="h-8 w-8 animate-spin" style={{ color: primaryColor }} />
              </div>
            ) : displayedProducts.length === 0 ? (
              <div className="text-center py-12">
                <Package className="h-16 w-16 text-muted-foreground mx-auto mb-4" />
                <h3 className="text-lg font-semibold mb-2">No products found</h3>
                <p className="text-muted-foreground">Try adjusting your search or filters</p>
              </div>
            ) : viewMode === "grid" ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-4 gap-5">
                {displayedProducts.map((product) => (
                  <Card
                    key={product.id}
                    className="overflow-hidden hover:shadow-xl transition-all cursor-pointer group border border-muted/40"
                    onClick={() => setSelectedProduct(product)}
                  >
                    <div className="aspect-square bg-muted relative overflow-hidden">
                      {product.image_url ? (
                        <img
                          src={product.image_url}
                          alt={product.name}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Package className="h-10 w-10 text-muted-foreground" />
                        </div>
                      )}
                      <button
                        type="button"
                        className="absolute top-2 right-2 h-8 w-8 rounded-full bg-white/90 shadow flex items-center justify-center"
                      >
                        <Heart className="h-4 w-4 text-muted-foreground" />
                      </button>
                      {product.is_promoted && (
                        <Badge className="absolute top-2 left-2 bg-red-500 text-white">
                          <TrendingUp className="h-3 w-3 mr-1" /> Hot
                        </Badge>
                      )}
                    </div>
                    <CardContent className="p-3 sm:p-4 space-y-3">
                      <div>
                        <p className="text-xs text-muted-foreground uppercase tracking-wide">
                          {product.category || "General"}
                        </p>
                        <h3 className="font-semibold text-sm line-clamp-2">{product.name}</h3>
                      </div>
                      <div className="flex items-center gap-1 text-amber-400">
                        {Array.from({ length: 5 }).map((_, index) => (
                          <Star key={`${product.id}-rating-${index}`} className="h-3 w-3 fill-current" />
                        ))}
                        <span className="text-xs text-muted-foreground">(350)</span>
                      </div>
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <p className="text-base sm:text-lg font-bold" style={{ color: primaryColor }}>
                          GHS {product.price.toLocaleString()}
                        </p>
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-9 w-full sm:w-auto"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (product.has_variants && product.variants?.length > 0) {
                              setSelectedVariants({});
                              setSelectedProduct(product);
                            } else {
                              addToCart(product);
                            }
                          }}
                        >
                          <ShoppingCart className="h-4 w-4 mr-2" />
                          Add to cart
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="space-y-4">
                {displayedProducts.map((product) => (
                  <Card
                    key={product.id}
                    className="overflow-hidden hover:shadow-lg transition-all cursor-pointer"
                    onClick={() => setSelectedProduct(product)}
                  >
                    <div className="flex flex-col sm:flex-row">
                      <div className="h-24 w-full sm:h-28 sm:w-28 bg-muted flex-shrink-0">
                        {product.image_url ? (
                          <img src={product.image_url} alt={product.name} className="w-full h-full object-cover" />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center">
                            <Package className="h-6 w-6 text-muted-foreground" />
                          </div>
                        )}
                      </div>
                      <CardContent className="flex-1 p-3 sm:p-4 flex flex-col justify-between gap-2">
                        <div>
                          <div className="flex items-start justify-between">
                            <div>
                              <p className="text-xs text-muted-foreground uppercase tracking-wide">
                                {product.category || "General"}
                              </p>
                              <h3 className="font-medium text-sm">{product.name}</h3>
                            </div>
                            {product.category && <Badge variant="secondary">{product.category}</Badge>}
                          </div>
                          {product.description && (
                            <p className="text-sm text-muted-foreground line-clamp-2 mt-1">{product.description}</p>
                          )}
                        </div>
                        <div className="flex items-center justify-between mt-2">
                          <p className="text-lg font-bold" style={{ color: primaryColor }}>
                            GHS {product.price.toLocaleString()}
                          </p>
                          <Button
                            size="sm"
                            style={{ backgroundColor: primaryColor }}
                            className="text-white"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (product.has_variants && product.variants?.length > 0) {
                                setSelectedVariants({});
                                setSelectedProduct(product);
                              } else {
                                addToCart(product);
                              }
                            }}
                          >
                            <Plus className="h-4 w-4 mr-1" /> Add to Cart
                          </Button>
                        </div>
                      </CardContent>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </section>
        </div>
      </main>

      {/* Product Detail Modal */}
      {selectedProduct && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          onClick={() => setSelectedProduct(null)}
        >
          <Card
            className="max-w-2xl w-full max-h-[90vh] overflow-hidden flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex-1 overflow-y-auto">
              <div className="grid gap-6 p-6 sm:grid-cols-[260px_1fr]">
                <div className="space-y-4">
                  <div className="relative">
                    {/* Gallery */}
                    <div className="aspect-[4/3] max-h-[280px] bg-muted relative">
                      {selectedProduct.gallery_urls && selectedProduct.gallery_urls.length > 0 ? (
                        <img
                          src={selectedProduct.gallery_urls[activeGalleryIndex] || selectedProduct.image_url || ""}
                          alt={selectedProduct.name}
                          className="w-full h-full object-cover"
                        />
                      ) : selectedProduct.image_url ? (
                        <img src={selectedProduct.image_url} alt={selectedProduct.name} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center">
                          <Package className="h-16 w-16 text-muted-foreground" />
                        </div>
                      )}
                      <Button
                        variant="ghost"
                        size="icon"
                        className="absolute top-2 right-2 bg-white/80 hover:bg-white"
                        onClick={() => setSelectedProduct(null)}
                      >
                        <X className="h-5 w-5" />
                      </Button>
                    </div>
                  </div>

                  {/* Gallery Thumbnails */}
                  {selectedProduct.gallery_urls && selectedProduct.gallery_urls.length > 1 && (
                    <div className="flex gap-2 overflow-x-auto">
                      {selectedProduct.gallery_urls.map((url, idx) => (
                        <button
                          key={idx}
                          className={cn(
                            "h-14 w-14 rounded-lg overflow-hidden border-2 flex-shrink-0",
                            activeGalleryIndex === idx ? "border-primary" : "border-transparent"
                          )}
                          onClick={() => setActiveGalleryIndex(idx)}
                        >
                          <img src={url} alt="" className="w-full h-full object-cover" />
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <div className="space-y-6">
                  <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                    <div>
                      <h2 className="text-xl font-semibold">{selectedProduct.name}</h2>
                      {selectedProduct.category && (
                        <Badge variant="secondary" className="mt-2">{selectedProduct.category}</Badge>
                      )}
                    </div>
                    <div className="text-left sm:text-right">
                      <p className="text-2xl font-semibold" style={{ color: primaryColor }}>
                        GHS {calculateVariantPrice(selectedProduct, selectedVariants).toLocaleString()}
                      </p>
                      {selectedProduct.has_variants && Object.keys(selectedVariants).length > 0 && 
                       calculateVariantPrice(selectedProduct, selectedVariants) !== selectedProduct.price && (
                        <p className="text-sm text-muted-foreground line-through">
                          GHS {selectedProduct.price.toLocaleString()}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1 text-amber-400">
                    {Array.from({ length: 5 }).map((_, index) => (
                      <Star key={`${selectedProduct.id}-modal-rating-${index}`} className="h-4 w-4 fill-current" />
                    ))}
                    <span className="text-xs text-muted-foreground">(350)</span>
                  </div>

                  {selectedProduct.description && (
                    <p className="text-muted-foreground">{selectedProduct.description}</p>
                  )}

                  {/* Variant Selectors */}
                  {selectedProduct.has_variants && selectedProduct.variants && Array.isArray(selectedProduct.variants) && selectedProduct.variants.length > 0 && (
                    <div className="space-y-4">
                      {selectedProduct.variants.map((variant: ProductVariant, vIdx: number) => (
                        <div key={vIdx} className="space-y-2">
                          <label className="text-sm font-medium">{variant.name}</label>
                          <div className="flex flex-wrap gap-2">
                            {variant.options?.map((option, oIdx) => {
                              const isSelected = selectedVariants[variant.name] === option.value;
                              return (
                                <Button
                                  key={oIdx}
                                  type="button"
                                  variant={isSelected ? "default" : "outline"}
                                  size="sm"
                                  className={cn(
                                    "min-w-[60px]",
                                    isSelected && "ring-2 ring-offset-2"
                                  )}
                                  style={isSelected ? { backgroundColor: primaryColor } : {}}
                                  onClick={() => setSelectedVariants({
                                    ...selectedVariants,
                                    [variant.name]: option.value
                                  })}
                                >
                                  {option.value}
                                  {option.priceAdjustment && option.priceAdjustment !== 0 && (
                                    <span className="ml-1 text-xs opacity-75">
                                      {option.priceAdjustment > 0 ? "+" : ""}GHS {option.priceAdjustment}
                                    </span>
                                  )}
                                </Button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Tags */}
                  {selectedProduct.tags && selectedProduct.tags.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {selectedProduct.tags.map((tag, idx) => (
                        <Badge key={idx} variant="outline">{tag}</Badge>
                      ))}
                    </div>
                  )}

                  {/* Stock Status */}
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        "h-2 w-2 rounded-full",
                        selectedProduct.stock_quantity > 0 ? "bg-green-500" : "bg-red-500"
                      )}
                    />
                    <span className="text-sm text-muted-foreground">
                      {selectedProduct.stock_quantity > 0
                        ? `${selectedProduct.stock_quantity} in stock`
                        : "Out of stock"}
                    </span>
                  </div>
                </div>
              </div>
            </div>
            <div className="border-t bg-background p-4">
              <div className="flex gap-3">
                <Button
                  className="flex-1 text-white"
                  style={{ backgroundColor: primaryColor }}
                  disabled={selectedProduct.stock_quantity === 0}
                  onClick={() => {
                    addToCart(selectedProduct, selectedProduct.has_variants ? selectedVariants : undefined);
                    setSelectedProduct(null);
                    setSelectedVariants({});
                  }}
                >
                  <ShoppingCart className="h-4 w-4 mr-2" />
                  Add to Cart - GHS {calculateVariantPrice(selectedProduct, selectedVariants).toLocaleString()}
                </Button>
                <Button variant="outline" size="icon">
                  <Heart className="h-5 w-5" />
                </Button>
              </div>
            </div>
          </Card>
        </div>
      )}

      {/* Footer */}
      <footer className="border-t py-6 mt-8">
        <div className="container mx-auto px-4 text-center text-sm text-muted-foreground">
          <p>© {new Date().getFullYear()} {agent.store_name || username}. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}




