import { useState, useEffect, useMemo } from "react";
import { useLocation, Link, useNavigate } from "react-router-dom";
import {
  Home,
  LayoutDashboard,
  ShoppingBag,
  User,
  Receipt,
  Wallet,
  TrendingUp,
  Code2,
  Database,
  FileCheck,
  Settings,
  Store,
  LogOut,
  ChevronDown,
  History,
  Ticket,
  Server,
  FileText,
  Clock,
  ArrowDownToLine,
  Banknote,
  GraduationCap,
  Tag,
  LineChart,
  MessageSquare,
} from "lucide-react";
import { useChatUnreadCount } from "@/hooks/useChatUnreadCount";
import logo from "@/assets/logo.png";
import { APP_TAGLINE } from "@/lib/branding";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { useAuth } from "@/contexts/AuthContext";
import { useBranding } from "@/contexts/BrandingContext";
import { signOut } from "@/lib/auth";
import { cn, formatMerchantId } from "@/lib/utils";
import { toast } from "@/hooks/use-toast";
import { Badge } from "@/components/ui/badge";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { SidebarWalletCard } from "@/components/layout/SidebarWalletCard";
import {
  isStoreNavPath,
  useStoreSidebarMenu,
  type StoreSidebarSubItem,
} from "@/hooks/useStoreSidebarMenu";
import { useSidebarBadgeCounts } from "@/hooks/useSidebarBadgeCounts";

interface NavItem {
  title: string;
  url: string;
  icon: React.ElementType;
  hasSubmenu?: boolean;
  submenu?: (NavItem & { external?: boolean })[];
  badge?: string;
  badgeCount?: number;
  badgeColor?: string;
}

interface NavGroup {
  label?: string;
  items: NavItem[];
}

const BUY_OFFER_PATHS = ["/purchase", "/products/afa", "/results-checker", "/products/results"];

const isBuyOfferPath = (pathname: string) =>
  BUY_OFFER_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

const superAdminGroups: NavGroup[] = [
  {
    items: [
      { title: "Dashboard", url: "/dashboard", icon: Home },
      { title: "Messages", url: "/messages", icon: MessageSquare },
    ],
  },
  {
    label: "Management",
    items: [
      { title: "User Management", url: "/user-management", icon: User },
      { title: "Orders", url: "/orders", icon: Receipt },
      { title: "AFA Registrations", url: "/admin-afa-orders", icon: FileText },
      { title: "Storefront Payments", url: "/pending-storefront-orders", icon: Clock },
      { title: "Wallet", url: "/super-admin-wallet", icon: Wallet },
      { title: "Wallet Top-Ups", url: "/wallet-topups", icon: ArrowDownToLine },
      { title: "Payout Monitoring", url: "/payout-monitoring", icon: Banknote },
      { title: "Commissions", url: "/commission-tracking", icon: TrendingUp },
      { title: "Bulk Recovery", url: "/bulk-action-history", icon: History },
    ],
  },
  {
    label: "Products & Pricing",
    items: [
      { title: "Price Setting", url: "/pricing-console", icon: Tag },
      { title: "Check Profit", url: "/check-profits", icon: LineChart },
      { title: "Results Checker", url: "/results-checker", icon: GraduationCap },
      { title: "Registration Codes", url: "/promotion-codes", icon: Ticket },
    ],
  },
  {
    label: "System",
    items: [
      { title: "API Management", url: "/external-api-management", icon: Code2 },
      { title: "API Dashboard", url: "/api-dashboard", icon: Server },
      { title: "Profile Settings", url: "/settings", icon: User },
      { title: "Platform Settings", url: "/super-admin-settings", icon: Settings },
    ],
  },
];

const userGroups: NavGroup[] = [
  {
    items: [
      { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
      {
        title: "Buy Offers",
        url: "/products",
        icon: ShoppingBag,
        hasSubmenu: true,
        submenu: [
          { title: "Data Packages", url: "/purchase", icon: Database },
          { title: "AFA Registration", url: "/products/afa", icon: FileCheck },
          { title: "Results Checker", url: "/results-checker", icon: GraduationCap },
        ],
      },
      { title: "Order History", url: "/history", icon: Receipt },
      { title: "My Wallet", url: "/wallet", icon: Wallet },
      { title: "Commissions", url: "/admin-commissions", icon: TrendingUp },
      { title: "Messages", url: "/messages", icon: MessageSquare },
      { title: "API Management", url: "/api-docs", icon: Code2 },
      { title: "Profile Settings", url: "/settings", icon: Settings },
    ],
  },
];

interface DashUISidebarProps {
  onClose?: () => void;
}

function isStoreSubActive(pathname: string, subitem: StoreSidebarSubItem) {
  if (subitem.external) return false;
  if (subitem.url === "/my-storefront") return pathname === "/my-storefront";
  return pathname === subitem.url || pathname.startsWith(`${subitem.url}/`);
}

export function DashUISidebar({ onClose }: DashUISidebarProps) {
  const location = useLocation();
  const navigate = useNavigate();
  const { user, role, profile } = useAuth();
  const { branding } = useBranding();
  const { platformName } = usePlatformDefaults();
  const { storeMenu } = useStoreSidebarMenu();
  const { pendingOrders, pendingAfaOrders, pendingUsers } = useSidebarBadgeCounts();
  const chatUnreadCount = useChatUnreadCount();
  const [expandedItems, setExpandedItems] = useState<string[]>(() => {
    const initial: string[] = [];
    if (isBuyOfferPath(location.pathname)) initial.push("Buy Offers");
    if (isStoreNavPath(location.pathname)) initial.push("Store");
    return initial;
  });

  const navGroups = useMemo(() => {
    if (role === "super_admin") {
      return superAdminGroups.map((group) => ({
        ...group,
        items: group.items.map((item) => {
          if (item.url === "/messages") {
            return { ...item, badgeCount: chatUnreadCount };
          }
          if (item.url === "/user-management") {
            return { ...item, badgeCount: pendingUsers };
          }
          if (item.url === "/orders") {
            return { ...item, badgeCount: pendingOrders };
          }
          if (item.url === "/admin-afa-orders") {
            return { ...item, badgeCount: pendingAfaOrders };
          }
          return item;
        }),
      }));
    }
    return [
      {
        ...userGroups[0],
        items: [
          ...userGroups[0].items.slice(0, 3),
          storeMenu,
          ...userGroups[0].items.slice(3),
        ],
      },
    ];
  }, [role, storeMenu, pendingUsers, pendingOrders, pendingAfaOrders, chatUnreadCount]);

  useEffect(() => {
    if (isBuyOfferPath(location.pathname)) {
      setExpandedItems((prev) => (prev.includes("Buy Offers") ? prev : [...prev, "Buy Offers"]));
    }
    if (isStoreNavPath(location.pathname)) {
      setExpandedItems((prev) => (prev.includes("Store") ? prev : [...prev, "Store"]));
    }
  }, [location.pathname]);

  const toggleSubmenu = (title: string) => {
    setExpandedItems((prev) =>
      prev.includes(title) ? prev.filter((t) => t !== title) : [...prev, title]
    );
  };

  const isActive = (url: string) => {
    return location.pathname === url || location.pathname.startsWith(url + "/");
  };

  const handleLogout = async () => {
    try {
      await signOut();
      onClose?.();
      navigate("/auth");
      toast({ description: "Logged out successfully" });
    } catch {
      toast({
        variant: "destructive",
        description: "Failed to logout",
      });
    }
  };

  return (
    <div className="h-full flex flex-col bg-[#1f2937] text-slate-100 overflow-hidden">
      {/* Logo/Brand */}
      <div className="p-5 border-b border-slate-700/60">
        <Link to="/dashboard" className="flex items-center gap-3 hover:opacity-80 transition-opacity">
          <div className="w-10 h-10 shrink-0 rounded-lg overflow-hidden bg-black/30 flex items-center justify-center">
            <img src={logo} alt={platformName} className="w-full h-full object-contain" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-bold text-sm text-white truncate">
              {branding?.businessName || platformName}
            </span>
            <span className="text-xs text-slate-400">{APP_TAGLINE}</span>
          </div>
        </Link>
      </div>

      <div className="mx-4 mt-4 rounded-xl border border-slate-700 bg-slate-800/70 p-3 flex items-center gap-3">
        <div className="h-10 w-10 rounded-full bg-slate-700 overflow-hidden flex items-center justify-center text-xs font-semibold">
          {profile?.avatar_url ? <img src={profile.avatar_url} alt="Avatar" className="h-full w-full object-cover" /> : (profile?.full_name || "U").charAt(0)}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-white truncate">{profile?.full_name || "User"}</p>
          <p className="text-xs text-slate-400 truncate">User ID: {formatMerchantId(user?.id)}</p>
        </div>
      </div>

      {/* Navigation */}
      <nav className="flex-1 px-3 py-4 space-y-5 overflow-y-auto min-h-0">
        {navGroups.map((group, idx) => (
          <div key={idx}>
            {group.label && (
              <div className="px-3 py-2 mb-2">
                <p className="text-[11px] font-semibold text-slate-400 uppercase tracking-wider">
                  {group.label}
                </p>
              </div>
            )}
            <ul className="space-y-1">
              {group.items.map((item) => (
                <li key={item.url}>
                  {item.hasSubmenu ? (
                    <Collapsible
                      open={expandedItems.includes(item.title)}
                      onOpenChange={() => toggleSubmenu(item.title)}
                    >
                      <CollapsibleTrigger asChild>
                        <button
                          className={cn(
                            "w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors",
                            item.title === "Buy Offers" && isBuyOfferPath(location.pathname)
                              ? "bg-[#f97316] text-white shadow-lg shadow-orange-500/20"
                              : item.title === "Store" && isStoreNavPath(location.pathname)
                                ? "bg-[#f97316] text-white shadow-lg shadow-orange-500/20"
                                : isActive(item.url)
                                  ? "bg-[#f97316] text-white shadow-lg shadow-orange-500/20"
                                  : "text-slate-100 hover:bg-slate-800"
                          )}
                        >
                          <item.icon className="w-5 h-5 flex-shrink-0" />
                          <span className="flex-1 text-left">{item.title}</span>
                          <ChevronDown
                            className={cn(
                              "w-4 h-4 transition-transform",
                              expandedItems.includes(item.title) && "rotate-180"
                            )}
                          />
                        </button>
                      </CollapsibleTrigger>
                      <CollapsibleContent className="mt-1 ml-3 pl-3 border-l border-slate-700/60 space-y-1">
                        {item.submenu?.map((subitem) => {
                          const subActive = isStoreSubActive(location.pathname, subitem);
                          const className = cn(
                            "flex items-center gap-3 px-3 py-2 rounded-lg text-sm transition-colors min-w-0",
                            subActive
                              ? "bg-[#f97316]/20 text-[#fdba74] font-medium"
                              : "text-slate-300 hover:text-white hover:bg-slate-800/70"
                          );
                          if (subitem.external) {
                            return (
                              <a
                                key={subitem.url}
                                href={subitem.url}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={onClose}
                                className={className}
                                title="Open public storefront"
                              >
                                <subitem.icon className="w-4 h-4 shrink-0" />
                                <span className="truncate">{subitem.title}</span>
                              </a>
                            );
                          }
                          return (
                            <Link
                              key={subitem.url}
                              to={subitem.url}
                              onClick={onClose}
                              className={className}
                            >
                              <subitem.icon className="w-4 h-4 shrink-0" />
                              <span className="truncate">{subitem.title}</span>
                            </Link>
                          );
                        })}
                      </CollapsibleContent>
                    </Collapsible>
                  ) : (
                    <Link
                      to={item.url}
                      onClick={onClose}
                      className={cn(
                        "flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors",
                        isActive(item.url)
                          ? "bg-[#f97316] text-white font-medium shadow-lg shadow-orange-500/20"
                          : "text-slate-100 hover:bg-slate-800"
                      )}
                    >
                      <item.icon className="w-5 h-5 flex-shrink-0" />
                      <span className="flex-1">{item.title}</span>
                      {"badgeCount" in item && item.badgeCount != null && item.badgeCount > 0 ? (
                        <span className="min-w-[1.25rem] h-5 px-1.5 flex items-center justify-center rounded-full bg-amber-500 text-[11px] font-semibold text-white tabular-nums">
                          {item.badgeCount > 99 ? "99+" : item.badgeCount}
                        </span>
                      ) : "badge" in item && item.badge ? (
                        <Badge className="text-xs" variant="secondary">
                          {item.badge}
                        </Badge>
                      ) : null}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="mt-auto shrink-0 border-t border-slate-700/60 p-3 space-y-2">
        <SidebarWalletCard onNavigate={onClose} />
        <button
          type="button"
          onClick={() => void handleLogout()}
          className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-semibold text-red-200 bg-red-500/10 border border-red-500/25 hover:bg-red-500/20 hover:text-red-100 transition-colors"
        >
          <LogOut className="w-5 h-5 shrink-0" />
          <span>Logout</span>
        </button>
      </div>
    </div>
  );
}
