import { useEffect, useMemo, useRef, useState } from "react";
import { Tag, Save, Loader2, ChevronDown } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Switch } from "@/components/ui/switch";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import mtnLogo from "@/assets/networks/mtn.svg";
import telecelLogo from "@/assets/networks/telecel.svg";
import atLogo from "@/assets/networks/at.svg";
import wassceLogo from "@/assets/wassce.png";
import beceLogo from "@/assets/bece.png";

type PackageItem = {
  id: string;
  label: string;
  cost: number;
  price: number;
};

type PricingCategory = {
  id: string;
  title: string;
  subtitle: string;
  iconType: "network";
  icon?: string;
  iconBg?: string;
  defaultEnabled: boolean;
  infoBanner?: { title: string; subtitle: string };
  packages?: PackageItem[];
  isAfa?: boolean;
  isChecker?: "WASSCE" | "BECE";
  networkId?: string;
};

function networkIcon(name: string): { icon: string; bg: string } {
  const n = name.toLowerCase();
  if (n.includes("mtn")) return { icon: mtnLogo, bg: "bg-[#FFCC00]" };
  if (n.includes("telecel") || n.includes("vodafone")) return { icon: telecelLogo, bg: "bg-[#E60000]" };
  return { icon: atLogo, bg: "bg-[#ED1C24]" };
}

function formatGhs(value: number) {
  return value.toFixed(2);
}

function CategoryIcon({ category }: { category: PricingCategory }) {
  return (
    <div className={cn("store-pricing-cat-icon", category.iconBg)}>
      <img src={category.icon} alt="" className="h-5 w-5 object-contain" />
    </div>
  );
}

function PackagePriceCard({
  pkg,
  networkIconSrc,
  networkIconBg,
  price,
  onPriceChange,
  showHeader = true,
}: {
  pkg: PackageItem;
  networkIconSrc?: string;
  networkIconBg?: string;
  price: string;
  onPriceChange: (value: string) => void;
  showHeader?: boolean;
}) {
  const numericPrice = parseFloat(price) || 0;
  const profit = numericPrice - pkg.cost;

  return (
    <div className="store-pricing-pkg-card">
      {showHeader && networkIconSrc && (
        <div className="store-pricing-pkg-head">
          <div className={cn("store-pricing-pkg-icon", networkIconBg ?? "bg-[#FFCC00]")}>
            <img src={networkIconSrc} alt="" className="h-3.5 w-3.5 object-contain" />
          </div>
          <span className="store-pricing-pkg-label">{pkg.label}</span>
        </div>
      )}
      <p className="store-pricing-pkg-cost">Cost: GHS {formatGhs(pkg.cost)}</p>
      <div className="store-pricing-pkg-input-wrap">
        <span className="store-pricing-pkg-currency">GHS</span>
        <Input
          type="text"
          inputMode="decimal"
          value={price}
          onChange={(e) => onPriceChange(e.target.value)}
          className="store-pricing-pkg-input"
          aria-label={`Selling price for ${pkg.label}`}
        />
      </div>
      <p
        className={cn(
          "store-pricing-pkg-profit",
          profit > 0 ? "store-pricing-pkg-profit--up" : "store-pricing-pkg-profit--flat",
        )}
      >
        Profit: GHS {profit > 0 ? formatGhs(profit) : "0.00"}
      </p>
    </div>
  );
}

function CategoryAccordionItem({
  category,
  enabled,
  prices,
  onToggleEnabled,
  onPriceChange,
}: {
  category: PricingCategory;
  enabled: boolean;
  prices: Record<string, string>;
  onToggleEnabled: (checked: boolean) => void;
  onPriceChange: (pkgId: string, value: string) => void;
}) {
  const isSinglePackage = category.packages?.length === 1;
  const hasPackages = (category.packages?.length ?? 0) > 0;

  return (
    <AccordionItem value={category.id} className="store-pricing-cat-item">
      <div className="store-pricing-cat-row">
        <AccordionTrigger className="store-pricing-cat-trigger">
          <CategoryIcon category={category} />
          <div className="store-pricing-cat-text">
            <p className="store-pricing-cat-title">{category.title}</p>
            <p className="store-pricing-cat-sub">{category.subtitle}</p>
          </div>
          <ChevronDown className="store-pricing-cat-chevron" aria-hidden />
        </AccordionTrigger>
        <div
          className="store-pricing-cat-switch"
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
        >
          <Switch
            checked={enabled}
            onCheckedChange={onToggleEnabled}
            aria-label={`${enabled ? "Hide" : "Show"} ${category.title} on storefront`}
            className="scale-[0.88] data-[state=checked]:bg-[#f97316]"
          />
        </div>
      </div>

      {hasPackages && (
        <AccordionContent className="store-pricing-cat-body">
          {category.infoBanner && !isSinglePackage && (
            <div className="store-pricing-info-banner">
              <p>{category.infoBanner.title}</p>
              <p>{category.infoBanner.subtitle}</p>
            </div>
          )}

          {isSinglePackage ? (
            <PackagePriceCard
              pkg={category.packages![0]}
              price={prices[category.packages![0].id] ?? formatGhs(category.packages![0].price)}
              onPriceChange={(value) => onPriceChange(category.packages![0].id, value)}
              showHeader={false}
            />
          ) : (
            <div className="store-pricing-packages-scroll">
              {category.packages!.map((pkg) => (
                <PackagePriceCard
                  key={pkg.id}
                  pkg={pkg}
                  networkIconSrc={category.icon}
                  networkIconBg={category.iconBg}
                  price={prices[pkg.id] ?? formatGhs(pkg.price)}
                  onPriceChange={(value) => onPriceChange(pkg.id, value)}
                />
              ))}
            </div>
          )}
        </AccordionContent>
      )}
    </AccordionItem>
  );
}

type PlanRow = {
  id: string;
  size_gb: number;
  network_id: string;
  base_price: number;
};

export default function StoreProductPricing() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();
  const merchantId = user?.id;
  const merchantTier = profile?.pricing_tier || "subscriber";

  const [expandedId, setExpandedId] = useState<string>("");
  const [enabledMap, setEnabledMap] = useState<Record<string, boolean>>({});
  const [prices, setPrices] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const lastDerivedEnabledRef = useRef<Record<string, boolean>>({});
  const lastDerivedPricesRef = useRef<Record<string, string>>({});

  const { data: networks } = useQuery({
    queryKey: ["spp-networks"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("networks")
        .select("id, name, logo_url, is_active")
        .eq("is_active", true)
        .order("name");
      if (error) throw error;
      return data || [];
    },
  });

  const { data: plans } = useQuery({
    queryKey: ["spp-plans"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plans")
        .select("id, size_gb, network_id, base_price")
        .eq("is_active", true)
        .order("size_gb");
      if (error) throw error;
      return (data || []) as PlanRow[];
    },
  });

  const { data: tierPricing } = useQuery({
    queryKey: ["spp-tier-pricing", merchantTier],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("data_plan_tier_pricing")
        .select("plan_id, price")
        .eq("pricing_tier", merchantTier);
      if (error) throw error;
      return data || [];
    },
    enabled: !!merchantTier,
  });

  const { data: storePricing } = useQuery({
    queryKey: ["spp-store-pricing", merchantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_store_pricing")
        .select("id, plan_id, price, is_active")
        .eq("agent_id", merchantId);
      if (error) throw error;
      return data || [];
    },
    enabled: !!merchantId,
  });

  const { data: stockSettings } = useQuery({
    queryKey: ["spp-store-stock", merchantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_store_stock")
        .select("id, network_id, is_out_of_stock")
        .eq("agent_id", merchantId);
      if (error) throw error;
      return data || [];
    },
    enabled: !!merchantId,
  });

  const { data: afaCostRow } = useQuery({
    queryKey: ["spp-afa-cost", merchantTier],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("afa_tier_pricing")
        .select("price")
        .eq("pricing_tier", merchantTier)
        .eq("is_active", true)
        .maybeSingle();
      if (error) return null;
      return data;
    },
    enabled: !!merchantTier,
  });

  const { data: afaPricingRow } = useQuery({
    queryKey: ["spp-afa-pricing", merchantId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("agent_afa_pricing")
        .select("id, price, is_active")
        .eq("agent_id", merchantId)
        .maybeSingle();
      if (error) return null;
      return data;
    },
    enabled: !!merchantId,
  });

  const { data: merchantCheckerSettings } = useQuery({
    queryKey: ["spp-merchant-checker-settings", merchantId],
    queryFn: async () => {
      if (!merchantId) return null;
      const { data, error } = await supabase
        .from("admin_result_checker_settings")
        .select("wassce_price, bece_price, is_wassce_active, is_bece_active")
        .eq("admin_id", merchantId)
        .maybeSingle();
      if (error) return null;
      return data;
    },
    enabled: !!merchantId,
  });

  const { data: platformSuperAdminId } = useQuery({
    queryKey: ["platform-super-admin-id"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_platform_super_admin_id");
      if (error) throw error;
      return (data as string | null) || null;
    },
    staleTime: 60_000,
  });

  const { data: platformCheckerSettings } = useQuery({
    queryKey: ["spp-platform-checker-settings", platformSuperAdminId],
    queryFn: async () => {
      if (!platformSuperAdminId) return null;
      const { data, error } = await supabase
        .from("admin_result_checker_settings")
        .select("wassce_price, bece_price, is_wassce_active, is_bece_active")
        .eq("admin_id", platformSuperAdminId)
        .maybeSingle();
      if (error) return null;
      return data;
    },
    enabled: !!platformSuperAdminId,
    staleTime: 60_000,
  });

  const { data: checkerStockData } = useQuery({
    queryKey: ["spp-checker-stock-data", platformSuperAdminId],
    queryFn: async () => {
      if (!platformSuperAdminId) return { wassce: [], bece: [] };
      const [w, b] = await Promise.all([
        supabase
          .from("result_checker_pins")
          .select("id")
          .eq("admin_id", platformSuperAdminId)
          .eq("exam_type", "WASSCE")
          .eq("status", "available"),
        supabase
          .from("result_checker_pins")
          .select("id")
          .eq("admin_id", platformSuperAdminId)
          .eq("exam_type", "BECE")
          .eq("status", "available"),
      ]);
      return {
        wassce: w.data ?? [],
        bece: b.data ?? [],
      };
    },
    enabled: !!platformSuperAdminId,
    staleTime: 60_000,
  });

  const categories = useMemo<PricingCategory[]>(() => {
    if (!networks || !plans) return [];

    const tierPriceByPlan = new Map<string, number>();
    tierPricing?.forEach((t) => tierPriceByPlan.set(t.plan_id, Number(t.price)));

    const storePriceByPlan = new Map<string, number>();
    storePricing?.forEach((s) => storePriceByPlan.set(s.plan_id, Number(s.price)));

    const result: PricingCategory[] = networks.map((network) => {
      const netPlans = plans.filter((p) => p.network_id === network.id);
      const icon = networkIcon(network.name);
      const stock = stockSettings?.find((s) => s.network_id === network.id);
      const enabled = stock ? !stock.is_out_of_stock : true;

      const packages: PackageItem[] = netPlans.map((p) => {
        const cost = tierPriceByPlan.get(p.id) ?? Number(p.base_price);
        const sellPrice = storePriceByPlan.get(p.id) ?? cost;
        return {
          id: p.id,
          label: `${p.size_gb}GB`,
          cost,
          price: sellPrice,
        };
      });

      return {
        id: network.id,
        title: `${network.name} Data`,
        subtitle: `${packages.length} package${packages.length === 1 ? "" : "s"} available`,
        iconType: "network" as const,
        icon: network.logo_url || icon.icon,
        iconBg: icon.bg,
        defaultEnabled: enabled,
        infoBanner:
          packages.length > 1
            ? { title: "Customer selling price", subtitle: "Edit to set your margin" }
            : undefined,
        packages,
        networkId: network.id,
      };
    });

    const afaCost = afaCostRow ? Number(afaCostRow.price) : 0;
    const afaPrice = afaPricingRow ? Number(afaPricingRow.price) : afaCost;
    result.push({
      id: "afa",
      title: "AFA Registration",
      subtitle: "Manual review enabled",
      iconType: "network",
      icon: mtnLogo,
      iconBg: "bg-[#FFCC00]",
      defaultEnabled: afaPricingRow ? !!afaPricingRow.is_active : false,
      packages: [{ id: "afa-pkg", label: "AFA Registration", cost: afaCost, price: afaPrice }],
      isAfa: true,
    });

    const wassceAvailablePins = checkerStockData?.wassce ?? [];
    const beceAvailablePins = checkerStockData?.bece ?? [];
    const wassceCost = platformCheckerSettings
      ? Number(platformCheckerSettings.wassce_price) || 0
      : 0;
    const beceCost = platformCheckerSettings
      ? Number(platformCheckerSettings.bece_price) || 0
      : 0;
    const wassceSell = merchantCheckerSettings ? Number(merchantCheckerSettings.wassce_price) : wassceCost;
    const beceSell = merchantCheckerSettings ? Number(merchantCheckerSettings.bece_price) : beceCost;
    const wassceStock = wassceAvailablePins.length;
    const beceStock = beceAvailablePins.length;

    result.push({
      id: "checker-wassce",
      title: "WASSCE Checker",
      subtitle: `${wassceStock} pin${wassceStock === 1 ? "" : "s"} in stock`,
      iconType: "network",
      icon: wassceLogo,
      iconBg: "bg-[#FEE440]",
      defaultEnabled: merchantCheckerSettings?.is_wassce_active ?? false,
      packages: [{ id: "checker-wassce-pkg", label: "WASSCE Checker", cost: wassceCost, price: wassceSell }],
      isChecker: "WASSCE",
    });

    result.push({
      id: "checker-bece",
      title: "BECE Checker",
      subtitle: `${beceStock} pin${beceStock === 1 ? "" : "s"} in stock`,
      iconType: "network",
      icon: beceLogo,
      iconBg: "bg-[#1a1a1a]",
      defaultEnabled: merchantCheckerSettings?.is_bece_active ?? false,
      packages: [{ id: "checker-bece-pkg", label: "BECE Checker", cost: beceCost, price: beceSell }],
      isChecker: "BECE",
    });

    return result;
  }, [
    networks,
    plans,
    tierPricing,
    storePricing,
    stockSettings,
    afaCostRow,
    afaPricingRow,
    merchantCheckerSettings,
    platformCheckerSettings,
    checkerStockData,
  ]);

  useEffect(() => {
    if (categories.length === 0) return;
    const shouldSyncCheckerPrice = (pkgId: string) => {
      if (pkgId === "checker-wassce-pkg") {
        const sell = Number(merchantCheckerSettings?.wassce_price) || 0;
        const cost = Number(platformCheckerSettings?.wassce_price) || 0;
        return !merchantCheckerSettings || sell <= 0 || sell < cost;
      }
      if (pkgId === "checker-bece-pkg") {
        const sell = Number(merchantCheckerSettings?.bece_price) || 0;
        const cost = Number(platformCheckerSettings?.bece_price) || 0;
        return !merchantCheckerSettings || sell <= 0 || sell < cost;
      }
      return false;
    };

    setEnabledMap((prev) => {
      const previousDerived = lastDerivedEnabledRef.current;
      const next = { ...prev };
      categories.forEach((c) => {
        const currentValue = prev[c.id];
        const nextDerivedValue = c.defaultEnabled;
        if (currentValue === undefined || currentValue === previousDerived[c.id]) {
          next[c.id] = nextDerivedValue;
        }
      });
      lastDerivedEnabledRef.current = categories.reduce<Record<string, boolean>>((acc, category) => {
        acc[category.id] = category.defaultEnabled;
        return acc;
      }, {});
      return next;
    });
    setPrices((prev) => {
      const previousDerived = lastDerivedPricesRef.current;
      const next = { ...prev };
      categories.forEach((c) => {
        c.packages?.forEach((pkg) => {
          const nextDerivedPrice = formatGhs(pkg.price);
          const currentValue = prev[pkg.id];
          if (
            currentValue === undefined ||
            currentValue === previousDerived[pkg.id] ||
            shouldSyncCheckerPrice(pkg.id)
          ) {
            next[pkg.id] = nextDerivedPrice;
          }
        });
      });
      lastDerivedPricesRef.current = categories.reduce<Record<string, string>>((acc, category) => {
        category.packages?.forEach((pkg) => {
          acc[pkg.id] = formatGhs(pkg.price);
        });
        return acc;
      }, {});
      return next;
    });
    if (!expandedId && categories.length > 0) {
      setExpandedId(categories[0].id);
    }
    setIsDirty(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [categories, expandedId, merchantCheckerSettings, platformCheckerSettings]);

  const handleSave = async () => {
    if (!merchantId) {
      toast({ title: "Not signed in", variant: "destructive" });
      return;
    }
    setSaving(true);
    try {
      const pricingRows: Array<{ agent_id: string; plan_id: string; price: number; is_active: boolean }> = [];
      categories.forEach((cat) => {
        if (cat.isAfa || cat.isChecker) return;
        cat.packages?.forEach((pkg) => {
          const raw = prices[pkg.id];
          const value = parseFloat(raw ?? "");
          if (!isNaN(value) && value >= 0) {
            pricingRows.push({
              agent_id: merchantId,
              plan_id: pkg.id,
              price: value,
              is_active: true,
            });
          }
        });
      });

      if (pricingRows.length > 0) {
        const { error } = await supabase
          .from("agent_store_pricing")
          .upsert(pricingRows, { onConflict: "agent_id,plan_id" });
        if (error) throw error;
      }

      const stockRows = categories
        .filter((c) => !c.isAfa && !c.isChecker && c.networkId)
        .map((c) => ({
          agent_id: merchantId,
          network_id: c.networkId!,
          is_out_of_stock: !(enabledMap[c.id] ?? true),
        }));

      if (stockRows.length > 0) {
        const { error } = await supabase
          .from("agent_store_stock")
          .upsert(stockRows, { onConflict: "agent_id,network_id" });
        if (error) throw error;
      }

      const afaCat = categories.find((c) => c.isAfa);
      if (afaCat && afaCat.packages?.[0]) {
        const afaPriceVal = parseFloat(prices["afa-pkg"] ?? String(afaCat.packages[0].price));
        if (!isNaN(afaPriceVal) && afaPriceVal >= 0) {
          const { error } = await supabase
            .from("agent_afa_pricing")
            .upsert(
              {
                agent_id: merchantId,
                price: afaPriceVal,
                is_active: enabledMap["afa"] ?? false,
              },
              { onConflict: "agent_id" },
            );
          if (error) throw error;
        }
      }

      const wassceCat = categories.find((c) => c.isChecker === "WASSCE");
      const beceCat = categories.find((c) => c.isChecker === "BECE");
      if (wassceCat || beceCat) {
        const wassceRaw = prices["checker-wassce-pkg"];
        const beceRaw = prices["checker-bece-pkg"];
        const wassceVal = parseFloat(wassceRaw ?? String(wassceCat?.packages?.[0]?.price ?? 0));
        const beceVal = parseFloat(beceRaw ?? String(beceCat?.packages?.[0]?.price ?? 0));
        const { error } = await supabase
          .from("admin_result_checker_settings")
          .upsert(
            {
              admin_id: merchantId,
              wassce_price: isNaN(wassceVal) ? 0 : wassceVal,
              bece_price: isNaN(beceVal) ? 0 : beceVal,
              is_wassce_active: enabledMap["checker-wassce"] ?? false,
              is_bece_active: enabledMap["checker-bece"] ?? false,
            },
            { onConflict: "admin_id" },
          );
        if (error) throw error;
      }

      setIsDirty(false);
      toast({ title: "Pricing saved", description: "Your storefront prices have been updated." });
      queryClient.invalidateQueries({ queryKey: ["spp-store-pricing", merchantId] });
      queryClient.invalidateQueries({ queryKey: ["spp-store-stock", merchantId] });
      queryClient.invalidateQueries({ queryKey: ["spp-afa-pricing", merchantId] });
      queryClient.invalidateQueries({ queryKey: ["spp-merchant-checker-settings", merchantId] });
    } catch (err) {
      console.error("Save pricing error", err);
      toast({
        title: "Failed to save",
        description: err instanceof Error ? err.message : "Unknown error",
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="store-pricing-page">
      <section className="store-pricing-panel">
        <header className="store-pricing-panel-head">
          <span className="store-pricing-panel-icon" aria-hidden>
            <Tag className="h-5 w-5" />
          </span>
          <div className="min-w-0">
            <h5>Product Pricing</h5>
            <p>Set customer prices and keep margins visible before saving.</p>
          </div>
        </header>

        <div className="store-pricing-panel-body">
          {categories.length === 0 && (
            <p className="store-pricing-loading">Loading products…</p>
          )}

          {categories.length > 0 && (
            <Accordion
              type="single"
              collapsible
              value={expandedId}
              onValueChange={(value) => setExpandedId(value ?? "")}
              className="store-pricing-accordion"
            >
              {categories.map((category) => (
                <CategoryAccordionItem
                  key={category.id}
                  category={category}
                  enabled={enabledMap[category.id] ?? category.defaultEnabled}
                  prices={prices}
                  onToggleEnabled={(checked) => {
                    setEnabledMap((prev) => ({ ...prev, [category.id]: checked }));
                    setIsDirty(true);
                  }}
                  onPriceChange={(pkgId, value) => {
                    setPrices((prev) => ({ ...prev, [pkgId]: value }));
                    setIsDirty(true);
                  }}
                />
              ))}
            </Accordion>
          )}
        </div>
      </section>

      <div className={cn("store-pricing-save-bar", isDirty && "store-pricing-save-bar--dirty")}>
        <Button
          type="button"
          onClick={handleSave}
          disabled={saving || categories.length === 0 || !isDirty}
          className="store-pricing-save-btn"
        >
          {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
          Save Pricing
        </Button>
      </div>
    </div>
  );
}
