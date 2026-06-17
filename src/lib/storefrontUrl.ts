import { SITE_URL } from "@/lib/branding";

/** Public storefront domain (parked domain for customer-facing stores). */
export const STOREFRONT_URL = (
  import.meta.env.VITE_STOREFRONT_URL as string | undefined
)?.replace(/\/$/, "") || SITE_URL;

export const STOREFRONT_HOST = (() => {
  try {
    return new URL(STOREFRONT_URL).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
})();

const SITE_HOST = (() => {
  try {
    return new URL(SITE_URL).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
})();

export const USE_DEDICATED_STOREFRONT_DOMAIN = STOREFRONT_HOST !== "" && STOREFRONT_HOST !== SITE_HOST;

export function normalizeStoreUsername(username: string): string {
  return username.toLowerCase().trim();
}

export function isStorefrontHost(hostname?: string): boolean {
  if (!USE_DEDICATED_STOREFRONT_DOMAIN) return false;
  const host = (hostname ?? (typeof window !== "undefined" ? window.location.hostname : "")).replace(
    /^www\./,
    "",
  );
  return host === STOREFRONT_HOST;
}

/** Full public URL for sharing (QR codes, copy link, OG tags). */
export function getStorefrontUrl(username: string, subPath?: "shop"): string {
  const slug = normalizeStoreUsername(username);
  if (!slug) return STOREFRONT_URL;

  if (USE_DEDICATED_STOREFRONT_DOMAIN) {
    return subPath === "shop" ? `${STOREFRONT_URL}/${slug}/shop` : `${STOREFRONT_URL}/${slug}`;
  }

  return subPath === "shop" ? `${STOREFRONT_URL}/s/${slug}/shop` : `${STOREFRONT_URL}/s/${slug}`;
}

/** Relative in-app path for React Router links. */
export function getStorefrontPath(username: string, subPath?: "shop"): string {
  const slug = normalizeStoreUsername(username);
  if (!slug) return "/";

  if (isStorefrontHost()) {
    return subPath === "shop" ? `/${slug}/shop` : `/${slug}`;
  }

  return subPath === "shop" ? `/s/${slug}/shop` : `/s/${slug}`;
}

/** Prefix shown beside the username field in store settings. */
export function getStorefrontUrlDisplayPrefix(): string {
  if (USE_DEDICATED_STOREFRONT_DOMAIN) {
    try {
      return `${new URL(STOREFRONT_URL).host}/`;
    } catch {
      return `${STOREFRONT_URL}/`;
    }
  }
  return "/s/";
}

/** Main app URL (auth, dashboard) — always on SITE_URL when on storefront domain. */
export function getAppUrl(path: string): string {
  const clean = path.startsWith("/") ? path : `/${path}`;
  if (typeof window !== "undefined" && isStorefrontHost()) {
    return `${SITE_URL}${clean}`;
  }
  return clean;
}
