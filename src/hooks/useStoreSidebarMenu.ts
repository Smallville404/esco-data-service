import { useMemo } from "react";
import type { LucideIcon } from "lucide-react";
import { ExternalLink, Package, Settings, Store } from "lucide-react";
import { useStorefrontSetupStatus } from "@/components/storefront/StorefrontSetupReminder";
import { getStorefrontUrl } from "@/lib/storefrontUrl";

export interface StoreSidebarSubItem {
  title: string;
  url: string;
  icon: LucideIcon;
  external?: boolean;
}

export const STORE_NAV_PATHS = [
  "/my-storefront",
  "/my-storefront/products",
  "/my-market",
] as const;

export function isStoreNavPath(pathname: string) {
  return (
    pathname === "/my-storefront" ||
    pathname.startsWith("/my-storefront/") ||
    pathname === "/my-market"
  );
}

export function useStoreSidebarMenu() {
  const { isStorefrontSetup, storeName, storeUsername, isLoading } = useStorefrontSetupStatus();

  const submenu = useMemo((): StoreSidebarSubItem[] => {
    const items: StoreSidebarSubItem[] = [
      { title: "Store Settings", url: "/my-storefront", icon: Settings },
    ];

    if (isStorefrontSetup && storeUsername) {
      const label = storeName?.trim() || storeUsername;
      items.push({
        title: label.length > 22 ? `${label.slice(0, 22)}…` : label,
        url: getStorefrontUrl(storeUsername),
        icon: ExternalLink,
        external: true,
      });
    }

    items.push({
      title: "My Products",
      url: "/my-storefront/products",
      icon: Package,
    });

    return items;
  }, [isStorefrontSetup, storeName, storeUsername]);

  return {
    isLoading,
    isStorefrontSetup,
    storeName,
    storeUsername,
    storeMenu: {
      title: "Store",
      url: "/my-storefront",
      icon: Store,
      hasSubmenu: true,
      submenu,
    },
  };
}
