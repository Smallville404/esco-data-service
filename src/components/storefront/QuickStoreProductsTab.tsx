import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { MessageCircle, Package, SearchX, SlidersHorizontal, Star, X } from "lucide-react";
import { adjustBrightness } from "./quickStorefrontUtils";
import { openWhatsAppChat } from "@/lib/phoneNumber";
import { toast } from "@/hooks/use-toast";

interface Product {
  id: string;
  name: string;
  description: string | null;
  price: number;
  image_url: string | null;
  category: string | null;
  stock_quantity: number;
  is_featured?: boolean;
  gallery_urls?: string[] | null;
}

interface QuickStoreProductsTabProps {
  agentId?: string;
  storeName?: string;
  whatsapp?: string | null;
  primaryColor: string;
}

function getRating(id: string) {
  let hash = 0;
  for (let i = 0; i < id.length; i += 1) hash = (hash * 31 + id.charCodeAt(i)) % 100;
  return 4 + (hash % 10) / 10;
}

export function QuickStoreProductsTab({
  agentId,
  storeName,
  whatsapp,
  primaryColor,
}: QuickStoreProductsTabProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [sortBy, setSortBy] = useState("newest");
  const [selectedCategory, setSelectedCategory] = useState("");
  const [stockFilter, setStockFilter] = useState("");
  const [filterOpen, setFilterOpen] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null);
  const [activeImage, setActiveImage] = useState(0);

  const darkerColor = adjustBrightness(primaryColor, -30);

  const { data: products, isLoading } = useQuery({
    queryKey: ["quick-store-products", agentId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("store_products")
        .select("*")
        .eq("owner_id", agentId!)
        .eq("is_active", true)
        .order("is_featured", { ascending: false })
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Product[];
    },
    enabled: !!agentId,
  });

  const categories = useMemo(() => {
    const counts: Record<string, number> = {};
    (products || []).forEach((p) => {
      const cat = p.category || "General";
      counts[cat] = (counts[cat] || 0) + 1;
    });
    return Object.entries(counts).sort(([a], [b]) => a.localeCompare(b));
  }, [products]);

  const filtered = useMemo(() => {
    let list = products || [];
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.description?.toLowerCase().includes(q) ||
          p.category?.toLowerCase().includes(q)
      );
    }
    if (selectedCategory) {
      list = list.filter((p) => (p.category || "General") === selectedCategory);
    }
    if (stockFilter === "In Stock") list = list.filter((p) => p.stock_quantity > 0);
    if (stockFilter === "Out of Stock") list = list.filter((p) => p.stock_quantity <= 0);

    switch (sortBy) {
      case "name-asc":
        return [...list].sort((a, b) => a.name.localeCompare(b.name));
      case "name-desc":
        return [...list].sort((a, b) => b.name.localeCompare(a.name));
      case "price-low":
        return [...list].sort((a, b) => a.price - b.price);
      case "price-high":
        return [...list].sort((a, b) => b.price - a.price);
      default:
        return list;
    }
  }, [products, searchQuery, selectedCategory, stockFilter, sortBy]);

  const openProduct = (product: Product) => {
    setSelectedProduct(product);
    setActiveImage(0);
  };

  const productImages = (product: Product) => {
    const gallery = product.gallery_urls?.filter(Boolean) || [];
    return [product.image_url, ...gallery].filter(Boolean) as string[];
  };

  const checkoutWhatsApp = (product: Product) => {
    if (!whatsapp) return;
    const opened = openWhatsAppChat(
      whatsapp,
      `Hello ${storeName || ""}! I want to buy:\n• ${product.name} — GHS ${product.price.toLocaleString()}`,
    );
    if (!opened) {
      toast({
        title: "Could not open WhatsApp",
        description: "The store WhatsApp number looks invalid.",
        variant: "destructive",
      });
    }
  };

  const renderCategoryList = (idPrefix: string) => (
    <ul className="category-filter-list" id={`${idPrefix}-category-filter-list`}>
      <li
        className={!selectedCategory ? "active" : ""}
        onClick={() => setSelectedCategory("")}
        data-category=""
      >
        All Products
        <span className="filter-count">{products?.length || 0}</span>
      </li>
      {categories.map(([cat, count]) => (
        <li
          key={cat}
          className={selectedCategory === cat ? "active" : ""}
          onClick={() => setSelectedCategory(cat)}
          data-category={cat}
        >
          {cat}
          <span className="filter-count">{count}</span>
        </li>
      ))}
    </ul>
  );

  const renderStockList = () => (
    <ul className="stock-filter-list">
      {["", "In Stock", "Out of Stock"].map((value) => (
        <li
          key={value || "all"}
          className={stockFilter === value ? "active" : ""}
          onClick={() => setStockFilter(value)}
          data-stock={value}
        >
          {value || "All Products"}
        </li>
      ))}
    </ul>
  );

  return (
    <>
      <div className="products-layout">
        <aside className="products-sidebar">
          <div className="products-sidebar-header">
            <h3 className="products-sidebar-title">
              <SlidersHorizontal className="inline h-5 w-5 mr-1" />
              Filters
            </h3>
          </div>
          <div className="products-sidebar-widget">
            <h4>
              <Package className="inline h-[18px] w-[18px] mr-1" />
              Category
            </h4>
            {renderCategoryList("desktop")}
          </div>
          <div className="products-sidebar-widget">
            <h4>
              <Package className="inline h-[18px] w-[18px] mr-1" />
              Availability
            </h4>
            {renderStockList()}
          </div>
          <div className="products-sidebar-widget">
            <button
              type="button"
              className="btn-primary filter-reset-btn"
              onClick={() => {
                setSelectedCategory("");
                setStockFilter("");
                setSearchQuery("");
              }}
            >
              Reset All Filters
            </button>
          </div>
        </aside>

        <main className="products-main">
          <div className="products-filters-top">
            <div style={{ display: "flex", gap: 12 }}>
              <input
                type="text"
                className="form-input"
                placeholder="Search products..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              <button type="button" id="mobile-filter-trigger" onClick={() => setFilterOpen(true)}>
                <SlidersHorizontal className="h-4 w-4" /> Filters
              </button>
            </div>
            <select className="form-select" value={sortBy} onChange={(e) => setSortBy(e.target.value)}>
              <option value="newest">Sort by: Newest</option>
              <option value="name-asc">Name: A-Z</option>
              <option value="name-desc">Name: Z-A</option>
              <option value="price-low">Price: Low-High</option>
              <option value="price-high">Price: High-Low</option>
            </select>
          </div>

          <div className="agent-products-grid" id="agent-products-grid">
            {isLoading && (
              <div className="products-loading active">Loading products...</div>
            )}
            {!isLoading && filtered.length === 0 && (
              <div id="no-products-found" style={{ display: "block" }}>
                <SearchX className="mx-auto h-10 w-10 mb-2" />
                <p>No Products Match Your Filters</p>
                <span>Try adjusting your selection.</span>
              </div>
            )}
            {filtered.map((product) => (
              <div
                key={product.id}
                className={`product-card-item${product.stock_quantity <= 0 ? " out-of-stock" : ""}`}
                onClick={() => openProduct(product)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => e.key === "Enter" && openProduct(product)}
              >
                <div className="product-image-container">
                  {product.image_url ? (
                    <img src={product.image_url} alt={product.name} className="product-image" />
                  ) : (
                    <div className="product-image flex items-center justify-center bg-slate-100">
                      <Package className="h-10 w-10 text-slate-400" />
                    </div>
                  )}
                  <div className="product-badges-container">
                    {product.is_featured && (
                      <span className="product-badge discount">Featured</span>
                    )}
                    {product.stock_quantity <= 0 && (
                      <span className="product-badge">Out of Stock</span>
                    )}
                  </div>
                </div>
                <div className="product-info">
                  <div className="product-rating">
                    <span className="star-rating">★★★★★</span>
                    <span>{getRating(product.id).toFixed(1)}</span>
                  </div>
                  <h4 className="product-title">{product.name}</h4>
                  <p className="product-brief">{product.category || "General"}</p>
                  <p className="product-price">GHS {product.price.toLocaleString()}</p>
                  <button type="button" className="btn-quick-view">
                    Quick View
                  </button>
                </div>
              </div>
            ))}
          </div>
        </main>
      </div>

      <div
        className={`filters-offcanvas-backdrop${filterOpen ? " active" : ""}`}
        onClick={() => setFilterOpen(false)}
      />
      <div className={`filters-offcanvas${filterOpen ? " active" : ""}`}>
        <div className="offcanvas-header">
          <h3>
            <SlidersHorizontal className="inline h-5 w-5 mr-2" />
            Filters
          </h3>
          <button type="button" onClick={() => setFilterOpen(false)} style={{ background: "none", border: "none", cursor: "pointer" }}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="offcanvas-body">
          <div className="offcanvas-filter-section">
            <h4>Category</h4>
            {renderCategoryList("offcanvas")}
          </div>
          <div className="offcanvas-filter-section">
            <h4>Availability</h4>
            {renderStockList()}
          </div>
        </div>
        <div className="offcanvas-footer">
          <div className="offcanvas-actions">
            <button type="button" className="btn-secondary" onClick={() => { setSelectedCategory(""); setStockFilter(""); }}>
              Clear All
            </button>
            <button type="button" className="btn-primary" onClick={() => setFilterOpen(false)}>
              Show Results
            </button>
          </div>
        </div>
      </div>

      <div className={`product-modal${selectedProduct ? " active" : ""}`} onClick={() => setSelectedProduct(null)}>
        {selectedProduct && (
          <div className="product-modal-content" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="product-modal-close" onClick={() => setSelectedProduct(null)}>
              <X className="h-5 w-5" />
            </button>
            <div className="product-modal-gallery">
              <div className="vertical-thumbnails">
                {productImages(selectedProduct).map((url, i) => (
                  <button
                    key={url + i}
                    type="button"
                    className={`thumbnail-item${activeImage === i ? " active" : ""}`}
                    onClick={() => setActiveImage(i)}
                  >
                    <img src={url} alt="" />
                  </button>
                ))}
              </div>
              <div className="main-image-display">
                {productImages(selectedProduct)[activeImage] ? (
                  <img src={productImages(selectedProduct)[activeImage]} alt={selectedProduct.name} />
                ) : (
                  <Package className="h-16 w-16 text-slate-300 m-auto" />
                )}
              </div>
            </div>
            <div className="product-modal-details">
              <div className="product-modal-details-content">
                <h2 className="product-modal-title">{selectedProduct.name}</h2>
                <div className="product-modal-price-section">
                  <span className="product-modal-price" style={{ color: darkerColor }}>
                    GHS {selectedProduct.price.toLocaleString()}
                  </span>
                </div>
                {selectedProduct.category && (
                  <div className="product-modal-section">
                    <h4>Category</h4>
                    <div className="badges">
                      <span className="badge">{selectedProduct.category}</span>
                    </div>
                  </div>
                )}
                {selectedProduct.description && (
                  <div className="product-modal-section">
                    <h4>Product Details</h4>
                    <div className="product-modal-description">{selectedProduct.description}</div>
                  </div>
                )}
              </div>
              <div className="product-modal-footer">
                <button
                  type="button"
                  className="btn-primary btn-product-action"
                  disabled={!whatsapp}
                  onClick={() => checkoutWhatsApp(selectedProduct)}
                >
                  <MessageCircle className="inline h-5 w-5 mr-2" />
                  Checkout on WhatsApp
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
