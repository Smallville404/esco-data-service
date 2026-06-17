import { useMemo, useState } from "react";
import { useLocation, Link } from "react-router-dom";
import {
  LayoutDashboard,
  Network,
  DollarSign,
  Users,
  ShoppingCart,
  Wallet,
  History,
  TrendingUp,
  Package,
  UserCheck,
  LogOut,
  ChevronRight,
  ChevronDown,
  Plus,
  Database,
  FileCheck,
  PlayCircle,
  GraduationCap,
  Video,
  Store,
  FileText,
  Key,
  BarChart3,
  QrCode,
  Settings,
  Building2,
  Megaphone,
  ToggleLeft,
  AlertCircle,
  AlertTriangle,
  Server,
  MessageSquare,
  Smartphone,
  Activity,
  ArrowUpRight,
  Webhook,
  Clock,
  Sparkles,
  Crown,
  SearchCheck,
} from "lucide-react";
import logo from "@/assets/logo.png";
import { useAuth } from "@/contexts/AuthContext";
import { useBranding } from "@/contexts/BrandingContext";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { signOut } from "@/lib/auth";
import { cn } from "@/lib/utils";
import {
  Sidebar,
  SidebarContent,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarHeader,
  SidebarFooter,
  useSidebar,
} from "@/components/ui/sidebar";
import { useNavigate } from "react-router-dom";
import { toast } from "@/hooks/use-toast";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { getTierInfo } from "@/lib/constants";
import { useIsMobile } from "@/hooks/use-mobile";
import { Badge } from "@/components/ui/badge";
import { StorefrontSetupReminder } from "@/components/storefront/StorefrontSetupReminder";
import { isStoreNavPath, useStoreSidebarMenu } from "@/hooks/useStoreSidebarMenu";

interface NavItem {
  title: string;
  url: string;
  icon: React.ElementType;
  hasSubmenu?: boolean;
  submenu?: NavItem[];
  external?: boolean;
}

interface NavGroup {
  label?: string;
  items: NavItem[];
}

// Agent management items removed - single-role platform

const superAdminGroups: NavGroup[] = [
  {
    items: [
      { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
      { title: "Analytics", url: "/analytics", icon: BarChart3 },
      { title: "Check Profits", url: "/check-profits", icon: TrendingUp },
    ],
  },
  {
    label: "Management",
    items: [
      { title: "Global Pricing", url: "/global-pricing", icon: DollarSign },
      { title: "Pricing Settings", url: "/data-packages-pricing", icon: Database },
      { title: "Streaming Services", url: "/streaming-services-admin", icon: PlayCircle },
      { title: "User Management", url: "/user-management", icon: Users },
      { title: "Wallet Management", url: "/super-admin-wallet", icon: Wallet },
      { title: "Wallet Balances", url: "/wallet-balances", icon: DollarSign },
      { title: "Payout Monitoring", url: "/payout-monitoring", icon: ArrowUpRight },
      { title: "Wallet Topups", url: "/wallet-topups", icon: Plus },
      { title: "Manage Orders", url: "/orders", icon: ShoppingCart },
      { title: "Pending Storefront", url: "/pending-storefront-orders", icon: Clock },
      { title: "AFA Registrations", url: "/admin-afa-orders", icon: FileCheck },
    ],
  },
  {
    label: "Administration",
    items: [
      { title: "Platform Settings", url: "/super-admin-settings", icon: Settings },
      { title: "Super Admin Tools", url: "/super-admin-tools", icon: Building2 },
      { title: "API Dashboard", url: "/api-dashboard", icon: Key },
      { title: "Manage APIs", url: "/external-api-management", icon: Server },
      { title: "Moolre Cron Monitor", url: "/moolre-cron-monitor", icon: Activity },
      { title: "Webhook Logs", url: "/webhook-logs", icon: Webhook },
      { title: "Commission Reconciliation", url: "/commission-reconciliation", icon: AlertTriangle },
      { title: "Commission Tracking", url: "/commission-tracking", icon: TrendingUp },
      { title: "Commission Balances", url: "/commission-balances", icon: DollarSign },
      { title: "Super Admin Mgmt", url: "/super-admin-management", icon: Crown },
      { title: "Operation Gates", url: "/operation-gates", icon: ToggleLeft },
      { title: "Registration Codes", url: "/promotion-codes", icon: Key },
      { title: "Bulk SMS", url: "/bulk-sms", icon: MessageSquare },
      { title: "Tutorial Management", url: "/tutorial-management", icon: Video },
      { title: "AI Assistant", url: "/ai-assistant", icon: Sparkles },
      { title: "Phone Comparison", url: "/phone-comparison", icon: Smartphone },
      { title: "Audit Logs", url: "/audit-logs", icon: FileText },
      { title: "Account Settings", url: "/settings", icon: UserCheck },
    ],
  },
];

const userGroups: NavGroup[] = [
  {
    items: [
      { title: "Dashboard", url: "/dashboard", icon: LayoutDashboard },
      { title: "Check Profits", url: "/admin-check-profits", icon: TrendingUp },
      {
        title: "Products",
        url: "/products",
        icon: ShoppingCart,
        hasSubmenu: true,
        submenu: [
          { title: "Data Packages", url: "/purchase", icon: Database },
          { title: "AFA Registration", url: "/products/afa", icon: FileCheck },
          { title: "Results Checker", url: "/results-checker", icon: GraduationCap },
        ],
      },
      { title: "My Orders", url: "/history", icon: History },
    ],
  },
  {
    label: "Wallet",
    items: [
      { title: "Top Up", url: "/deposits", icon: Plus },
      { title: "Commissions", url: "/admin-commissions", icon: DollarSign },
    ],
  },
  {
    label: "Settings",
    items: [
      {
        title: "API Management",
        url: "/api-management",
        icon: Key,
        hasSubmenu: true,
        submenu: [
          { title: "Manage API Key", url: "/api-settings", icon: Key },
          { title: "API Documentation", url: "/admin-api-docs", icon: FileText },
        ],
      },
      { title: "Audit Logs", url: "/audit-logs", icon: FileText },
      { title: "Account Settings", url: "/settings", icon: UserCheck },
      { title: "AI Assistant", url: "/ai-assistant", icon: Sparkles },
      { title: "Install App", url: "/install-app", icon: Smartphone },
      { title: "Tutorials", url: "/tutorials", icon: Video },
    ],
  },
];

// Agent groups and items removed - single-role platform

export function AppSidebar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { role, profile } = useAuth();
  const { branding, isWhiteLabeled } = useBranding();
  const [openMenus, setOpenMenus] = useState<string[]>(["Products"]);
  const { setOpenMobile } = useSidebar();
  const isMobile = useIsMobile();
  // Close sidebar on mobile when navigating
  const handleNavClick = () => {
    if (isMobile) {
      setOpenMobile(false);
    }
  };

  const getNavGroups = (): NavGroup[] => {
    switch (role) {
      case "super_admin":
        return superAdminGroups;
      case "admin":
        return userGroups;
      default:
        return [];
    }
  };

  const navGroups = useMemo(() => {
    const groups = getNavGroups();
    if (role !== "admin") return groups;
    const walletIndex = groups.findIndex((g) => g.label === "Wallet");
    const insertAt = walletIndex >= 0 ? walletIndex + 1 : groups.length;
    const next = [...groups];
    next.splice(insertAt, 0, { label: "Store", items: [storeMenu] });
    return next;
  }, [role, storeMenu]);

  const handleSignOut = async () => {
    await signOut();
    navigate("/auth");
  };

  const getInitials = (name: string | null | undefined, email: string) => {
    if (name) {
      return name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2);
    }
    return email.slice(0, 2).toUpperCase();
  };

  const toggleMenu = (title: string) => {
    setOpenMenus((prev) => (prev.includes(title) ? prev.filter((t) => t !== title) : [...prev, title]));
  };

  const isMenuOpen = (title: string) => openMenus.includes(title);

  const isActive = (url: string) => location.pathname === url;
  const isSubmenuActive = (submenu?: NavItem[]) => submenu?.some((item) => location.pathname === item.url);

  const { platformName } = usePlatformDefaults();
  const displayName = branding?.businessName || platformName;
  const displayLogo = logo;

  return (
    <Sidebar className="border-r-0 bg-[hsl(var(--sidebar-background))] w-64">
      {/* Logo Header */}
      <SidebarHeader className="p-6 border-b border-[hsl(var(--sidebar-border))]">
        <Link to="/dashboard" className="flex items-center gap-3 group">
          {displayLogo ? (
            <div className="relative">
              <span className="absolute -inset-0.5 rounded-2xl bg-gradient-to-br from-[hsl(var(--gold))] to-transparent opacity-70 blur-sm group-hover:opacity-100 transition-opacity" />
              <img src={displayLogo} alt={displayName} className="relative h-11 w-11 rounded-2xl object-cover ring-1 ring-[hsl(var(--gold))]/40" />
            </div>
          ) : (
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl gradient-gold shadow-gold">
              {isWhiteLabeled ? (
                <Building2 className="h-5 w-5 text-[hsl(160_70%_8%)]" />
              ) : (
                <Network className="h-5 w-5 text-[hsl(160_70%_8%)]" />
              )}
            </div>
          )}
          <div className="flex flex-col leading-tight">
            <span className="text-[11px] uppercase tracking-[0.18em] text-[hsl(var(--gold))]/80 font-semibold">
              {role === "super_admin" ? "Control" : "Workspace"}
            </span>
            <span className="text-lg font-display font-bold text-[hsl(var(--sidebar-foreground))] truncate max-w-[140px]">
              {displayName}
            </span>
          </div>
        </Link>
      </SidebarHeader>

      {/* Navigation */}
      <SidebarContent className="px-4 py-4 overflow-y-auto">
        <div className="space-y-6">
          {navGroups.map((group, groupIndex) => (
            <div key={group.label || `group-${groupIndex}`}>
              {group.label && (
                <p className="px-4 mb-2 text-xs font-semibold uppercase tracking-wider text-[hsl(var(--sidebar-foreground))]/60">
                  {group.label}
                </p>
              )}
              <SidebarMenu className="space-y-1">
                {group.items.map((item) => {
                  if (item.hasSubmenu && item.submenu) {
                    const isOpen = isMenuOpen(item.title);
                    const hasActiveChild = isSubmenuActive(item.submenu);

                    return (
                      <Collapsible
                        key={item.title}
                        open={isOpen || hasActiveChild}
                        onOpenChange={() => toggleMenu(item.title)}
                      >
                        <SidebarMenuItem>
                          <CollapsibleTrigger asChild>
                            <button
                              className={cn(
                                "flex items-center justify-between w-full rounded-xl px-4 py-2.5 text-sm font-medium transition-all duration-200",
                                item.title === "Store" && isStoreNavPath(location.pathname)
                                  ? "bg-[hsl(var(--sidebar-primary))]/20 text-[hsl(var(--sidebar-primary))]"
                                  : hasActiveChild
                                    ? "bg-[hsl(var(--sidebar-primary))]/20 text-[hsl(var(--sidebar-primary))]"
                                    : "text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))]",
                              )}
                            >
                              <div className="flex items-center gap-3">
                                <item.icon className="h-5 w-5" />
                                <span>{item.title}</span>
                              </div>
                              {isOpen || hasActiveChild ? (
                                <ChevronDown className="h-4 w-4" />
                              ) : (
                                <ChevronRight className="h-4 w-4 opacity-50" />
                              )}
                            </button>
                          </CollapsibleTrigger>
                        </SidebarMenuItem>
                        <CollapsibleContent>
                          <div className="ml-4 mt-1 space-y-0.5">
                            {item.submenu.map((subItem) => {
                              const subActive = isStoreSubActive(location.pathname, subItem);
                              const subClassName = cn(
                                "relative flex items-center gap-3 rounded-r-lg px-3 py-2.5 text-sm transition-all duration-200 border-l-2 min-w-0",
                                subActive
                                  ? "border-l-[hsl(var(--sidebar-primary))] bg-[hsl(var(--sidebar-primary))]/10 text-[hsl(var(--sidebar-primary))]"
                                  : "border-l-[hsl(var(--sidebar-border))] text-[hsl(var(--sidebar-foreground))]/70 hover:text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))] hover:border-l-[hsl(var(--sidebar-foreground))]/30",
                              );
                              return (
                                <SidebarMenuItem key={`${subItem.title}-${subItem.url}`}>
                                  <SidebarMenuButton asChild>
                                    {subItem.external ? (
                                      <a
                                        href={subItem.url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        onClick={handleNavClick}
                                        className={subClassName}
                                        title="Open public storefront"
                                      >
                                        <span className="h-1.5 w-1.5 rounded-full bg-[hsl(var(--sidebar-foreground))]/40" />
                                        <span className="truncate">{subItem.title}</span>
                                      </a>
                                    ) : (
                                      <Link to={subItem.url} onClick={handleNavClick} className={subClassName}>
                                        <span
                                          className={cn(
                                            "h-1.5 w-1.5 rounded-full transition-colors shrink-0",
                                            subActive
                                              ? "bg-[hsl(var(--sidebar-primary))]"
                                              : "bg-[hsl(var(--sidebar-foreground))]/40"
                                          )}
                                        />
                                        <span className="truncate">{subItem.title}</span>
                                      </Link>
                                    )}
                                  </SidebarMenuButton>
                                </SidebarMenuItem>
                              );
                            })}
                          </div>
                        </CollapsibleContent>
                      </Collapsible>
                    );
                  }

                  return (
                    <SidebarMenuItem key={item.title}>
                      <SidebarMenuButton asChild>
                        <Link
                          to={item.url}
                          onClick={handleNavClick}
                          className={cn(
                            "flex items-center justify-between rounded-xl px-4 py-2.5 text-sm font-medium transition-all duration-200",
                            isActive(item.url)
                              ? "bg-[#f97316] text-white shadow-lg shadow-orange-500/20"
                              : "text-[hsl(var(--sidebar-foreground))] hover:bg-[hsl(var(--sidebar-accent))]",
                          )}
                        >
                          <div className="flex items-center gap-3">
                            <item.icon className="h-5 w-5" />
                            <span>{item.title}</span>
                          </div>
                          <div className="flex items-center gap-2">
                            {isActive(item.url) && (
                              <div className="h-2 w-2 rounded-full bg-[hsl(var(--sidebar-primary-foreground))]" />
                            )}
                          </div>
                        </Link>
                      </SidebarMenuButton>
                    </SidebarMenuItem>
                  );
                })}
              </SidebarMenu>
            </div>
          ))}
        </div>
      </SidebarContent>

      {/* User Profile Footer */}
      <SidebarFooter className="p-4 mt-auto">
        {/* Storefront Setup Reminder (Sidebar) */}
        <StorefrontSetupReminder variant="sidebar" />

        <div className="rounded-xl bg-[hsl(var(--sidebar-accent))] p-4 mb-4">
          <div className="flex items-center gap-3">
            {profile?.avatar_url ? (
              <img
                src={profile.avatar_url}
                alt={profile?.full_name || "User avatar"}
                className="h-12 w-12 rounded-full object-cover"
              />
            ) : (
              <div className="h-12 w-12 rounded-full bg-gradient-to-br from-orange-400 to-red-500 flex items-center justify-center text-white font-bold text-sm">
                {getInitials(profile?.full_name, profile?.email || "")}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-[hsl(var(--sidebar-foreground))] truncate">
                {profile?.full_name || profile?.email?.split("@")[0]}
              </p>
              <p className="text-xs text-[hsl(var(--sidebar-primary))] capitalize">
                {role === "super_admin"
                  ? "Super Admin"
                  : getTierInfo(profile?.pricing_tier || null, role === "admin").label}
              </p>
            </div>
          </div>
        </div>

        <button
          onClick={handleSignOut}
          className="flex items-center gap-3 px-4 py-2 text-sm font-medium text-destructive hover:text-destructive/80 transition-colors w-full"
        >
          <LogOut className="h-5 w-5" />
          <span>Logout</span>
        </button>
      </SidebarFooter>
    </Sidebar>
  );
}
