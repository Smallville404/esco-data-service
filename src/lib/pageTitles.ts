/** Topbar / header titles for DashUI layout routes (longest-prefix wins for nested paths). */

const EXACT_TITLES: Record<string, string> = {
  "/dashboard": "Dashboard",

  // Merchant
  "/purchase": "Data Packages",
  "/products/afa": "AFA Registration",
  "/afa-registration": "AFA Registration",
  "/products/results": "Results Checker",
  "/results-checker": "Results Checker",
  "/products/streaming": "Streaming Services",
  "/streaming-services": "Streaming Services",
  "/history": "Order History",
  "/my-storefront": "Store Settings",
  "/my-storefront/products": "My Products",
  "/my-storefront/stock": "Stock Management",
  "/my-storefront/analytics": "Store Analytics",
  "/my-storefront/qrcode": "Store QR Code",
  "/wallet": "My Wallet",
  "/deposits": "Top Up Wallet",
  "/admin-commissions": "Commissions",
  "/admin-check-profits": "Check Profits",
  "/my-market": "My Products",
  "/storefront-payments": "Payment Monitor",
  "/stock": "Stock",
  "/api-docs": "API Management",
  "/api-management": "API Management",
  "/api-settings": "API Settings",
  "/api-key": "API Key",
  "/admin-api-docs": "API Documentation",
  "/settings": "Profile Settings",
  "/audit-logs": "Audit Logs",
  "/support": "Support",
  "/install-app": "Install App",
  "/tutorials": "Tutorials",
  "/ai-assistant": "AI Assistant",

  // Super admin — management
  "/messages": "Messages",
  "/user-management": "User Management",
  "/orders": "Orders",
  "/order-history": "Order History",
  "/admin-afa-orders": "AFA Registrations",
  "/pending-storefront-orders": "Storefront Payments",
  "/super-admin-wallet": "Wallet",
  "/wallet-topups": "Wallet Top-Ups",
  "/payout-monitoring": "Payout Monitoring",
  "/commission-tracking": "Commissions",
  "/bulk-action-history": "Bulk Recovery",
  "/wallet-balances": "Wallet Balances",
  "/admin-wallets": "Admin Management",

  // Super admin — products & pricing
  "/pricing-console": "Price Setting",
  "/global-pricing": "Global Pricing",
  "/pricing": "Global Pricing",
  "/check-profits": "Check Profit",
  "/promotion-codes": "Registration Codes",
  "/data-packages-pricing": "Data Packages Pricing",
  "/streaming-services-admin": "Streaming Services",

  // Super admin — system
  "/external-api-management": "API Management",
  "/api-dashboard": "API Dashboard",
  "/super-admin-settings": "Platform Settings",
  "/analytics": "Analytics",
  "/super-admin-tools": "Super Admin Tools",
  "/reconciliation": "Reconciliation",
  "/operation-gates": "Operation Gates",
  "/bulk-sms": "Bulk SMS",
  "/moolre-cron-monitor": "Moolre Cron Monitor",
  "/tutorial-management": "Tutorial Management",
  "/webhook-logs": "Webhook Logs",
  "/commission-reconciliation": "Commission Reconciliation",
  "/phone-comparison": "Phone Comparison",
  "/commission-balances": "Commission Balances",
  "/super-admin-management": "Super Admin Management",
};

/** Prefix routes (checked longest-first). */
const PREFIX_TITLES: [string, string][] = [
  ["/user-management/", "User"],
  ["/commission-tracking/", "Commission Detail"],
  ["/user-transactions/", "User Transactions"],
];

function humanizeSegment(segment: string): string {
  return segment
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function getPageTitleFromPath(pathname: string): string {
  const path = pathname.replace(/\/$/, "") || "/";

  if (EXACT_TITLES[path]) {
    return EXACT_TITLES[path];
  }

  const sortedPrefixes = [...PREFIX_TITLES].sort((a, b) => b[0].length - a[0].length);
  for (const [prefix, title] of sortedPrefixes) {
    if (path.startsWith(prefix)) {
      return title;
    }
  }

  const segments = path.split("/").filter(Boolean);
  const last = segments[segments.length - 1];
  if (!last) return "Dashboard";

  // Skip UUID-like last segments for dynamic routes
  if (/^[0-9a-f-]{20,}$/i.test(last) && segments.length > 1) {
    return humanizeSegment(segments[segments.length - 2]);
  }

  return humanizeSegment(last);
}
