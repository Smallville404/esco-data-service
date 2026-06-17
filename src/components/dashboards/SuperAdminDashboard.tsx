import { useMemo } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { LiveAnnouncementBar } from "./LiveAnnouncementBar";
import { DashboardHeroCard } from "./DashboardHeroCard";
import { OrderMonitorWidget } from "./OrderMonitorWidget";
import { SystemHealthWidget } from "./SystemHealthWidget";
import { Button } from "@/components/ui/button";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  Users,
  Receipt,
  Clock3,
  TrendingUp,
  Network,
  Shield,
  ArrowRight,
  UserCheck,
  Tag,
} from "lucide-react";
import { cn } from "@/lib/utils";

function formatGhs(amount: number) {
  return `GHS ${Number(amount || 0).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function greetingForHour() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

export function SuperAdminDashboard() {
  const { profile } = useAuth();
  const isMobile = useIsMobile();
  const {
    platformName,
    platformLiveAnnouncement,
  } = usePlatformDefaults();

  const { data: networks } = useQuery({
    queryKey: ["sa-networks"],
    queryFn: async () => {
      const { data, error } = await supabase.from("networks").select("id, name, is_active").order("name");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: profiles } = useQuery({
    queryKey: ["sa-profiles"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, role, is_approved");
      if (error) throw error;
      return data ?? [];
    },
  });

  const { data: txStats } = useQuery({
    queryKey: ["sa-tx-stats"],
    queryFn: async () => {
      const today = new Date();
      today.setHours(0, 0, 0, 0);
      const [pendingTx, todayRows] = await Promise.all([
        supabase
          .from("transactions")
          .select("id", { count: "exact", head: true })
          .eq("type", "purchase")
          .in("status", ["pending", "processing"]),
        supabase
          .from("transactions")
          .select("amount")
          .eq("status", "completed")
          .gte("created_at", today.toISOString()),
      ]);
      const todayList = todayRows.data ?? [];
      return {
        todayVolume: todayList.reduce((a, t) => a + Number(t.amount), 0),
        pendingOrders: pendingTx.count ?? 0,
      };
    },
  });

  const { data: storefrontPending = 0 } = useQuery({
    queryKey: ["sa-storefront-pending-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("storefront_orders")
        .select("id", { count: "exact", head: true })
        .eq("payment_status", "pending");
      if (error) throw error;
      return count ?? 0;
    },
  });

  const platformUsers = useMemo(
    () => profiles?.filter((p) => p.role === "admin") ?? [],
    [profiles],
  );

  const pendingUserCount = useMemo(
    () => platformUsers.filter((p) => p.is_approved == null).length,
    [platformUsers],
  );

  const activeNetworks = networks?.filter((n) => n.is_active).length ?? 0;
  const networkTotal = networks?.length ?? 0;
  const pendingOrders = txStats?.pendingOrders ?? 0;

  const firstName = profile?.full_name?.split(" ")[0] || "Admin";

  const announcementTitle =
    platformLiveAnnouncement.title.trim().length > 0
      ? platformLiveAnnouncement.title.trim()
      : "System Announcement";
  const announcementMessage = platformLiveAnnouncement.message.trim();
  const showAnnouncementBar =
    platformLiveAnnouncement.enabled && announcementMessage.length > 0;

  const statCards = [
    {
      title: "Platform Users",
      value: String(platformUsers.length),
      chip: "Active",
      icon: Users,
      tone: "from-sky-50 to-white border-sky-100 dark:from-card dark:to-card dark:border-sky-800/40",
      action: { label: "Manage Users", to: "/user-management" },
      accent: "bg-sky-500",
      chipClass: "bg-sky-100/90 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
      actionClass:
        "border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-500 hover:border-sky-500 hover:text-white hover:shadow-[0_4px_14px_rgba(14,165,233,0.35)] dark:border-sky-500/45 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500 dark:hover:border-sky-400 dark:hover:text-white",
      iconArrowClass: "group-hover:translate-x-0.5",
      disabled: false,
    },
    {
      title: "Today's Volume",
      value: formatGhs(txStats?.todayVolume ?? 0),
      chip: "Today",
      icon: TrendingUp,
      tone: "from-emerald-50 to-white border-emerald-100 dark:from-card dark:to-card dark:border-emerald-800/40",
      action: { label: "View Orders", to: "/orders" },
      accent: "bg-emerald-500",
      chipClass: "bg-emerald-100/90 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
      actionClass:
        "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-500 hover:border-emerald-500 hover:text-white hover:shadow-[0_4px_14px_rgba(16,185,129,0.35)] dark:border-emerald-500/45 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500 dark:hover:border-emerald-400 dark:hover:text-white",
      iconArrowClass: "group-hover:translate-x-0.5",
      disabled: false,
    },
    {
      title: "Store Payments",
      value: String(storefrontPending),
      chip: "MoMo",
      icon: Clock3,
      tone: "from-amber-50 to-white border-amber-100 dark:from-card dark:to-card dark:border-amber-800/40",
      action: {
        label: storefrontPending > 0 ? "Review pending" : "All clear",
        to: "/pending-storefront-orders",
      },
      accent: "bg-amber-500",
      chipClass: "bg-amber-100/90 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
      actionClass:
        storefrontPending > 0
          ? "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-500 hover:border-amber-500 hover:text-white hover:shadow-[0_4px_14px_rgba(245,158,11,0.35)]"
          : "border-border bg-muted/50 text-muted-foreground cursor-default pointer-events-none dark:bg-muted/30",
      iconArrowClass: storefrontPending > 0 ? "group-hover:translate-x-0.5" : "",
      disabled: storefrontPending === 0,
    },
    {
      title: "Pending Users",
      value: pendingUserCount,
      chip: "Queue",
      icon: UserCheck,
      tone: "from-rose-50 to-white border-rose-100 dark:from-card dark:to-card dark:border-rose-800/40",
      action: {
        label: pendingUserCount > 0 ? "Approve users" : "No pending users",
        to: "/user-management",
      },
      accent: "bg-rose-500",
      chipClass: "bg-rose-100/90 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
      actionClass:
        pendingUserCount > 0
          ? "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-500 hover:border-rose-500 hover:text-white hover:shadow-[0_4px_14px_rgba(244,63,94,0.35)]"
          : "border-border bg-muted/50 text-muted-foreground cursor-default pointer-events-none dark:bg-muted/30",
      iconArrowClass: pendingUserCount > 0 ? "group-hover:translate-x-0.5" : "",
      disabled: pendingUserCount === 0,
    },
  ];

  return (
    <div className="admin-dashboard-page space-y-5 animate-fade-in pb-20 md:pb-0">
      <DashboardHeroCard>
          <div className="dashboard-hero-badge dashboard-hero-badge--wide">
            <span className="dashboard-hero-badge-icon">
              <Shield className="h-5 w-5" />
            </span>
            <span className="dashboard-hero-badge-label">Super Admin</span>
          </div>
          <h1 className="dashboard-hero-title">
            {greetingForHour()}, {firstName}!
          </h1>
          <p className="dashboard-hero-subtitle">
            Oversee {platformName}: approve new users, monitor bundle orders and storefront payments, and keep
            pricing and networks running smoothly.
          </p>
          <div className="dashboard-hero-actions">
            <Button asChild variant="ghost" className="dashboard-hero-btn-primary">
              <Link to="/user-management">
                <Users className="h-4 w-4 mr-2" />
                User Management
              </Link>
            </Button>
            <Button asChild variant="ghost" className="dashboard-hero-btn-outline">
              <Link to="/orders">View Orders</Link>
            </Button>
            <Button asChild variant="ghost" className="dashboard-hero-link">
              <Link to="/super-admin-settings">
                Platform Settings
                <ArrowRight className="h-4 w-4 ml-1" />
              </Link>
            </Button>
          </div>
      </DashboardHeroCard>

      {showAnnouncementBar ? (
        <LiveAnnouncementBar
          title={announcementTitle}
          message={announcementMessage}
          settingsHref="/super-admin-settings?section=live-announcement"
        />
      ) : (
        <div className="rounded-2xl border border-dashed border-[#ea580c]/25 bg-[#fff7ed]/80 px-4 py-3 text-sm text-stone-600 dark:border-[#ea580c]/30 dark:bg-[#ea580c]/5 dark:text-muted-foreground">
          No live announcement is active.{" "}
          <Link
            to="/super-admin-settings?section=live-announcement"
            className="font-semibold text-[#c2410c] hover:underline dark:text-[#fb923c]"
          >
            Configure it in Platform Settings → Live announcement
          </Link>
          .
        </div>
      )}

      <div
        className={cn(
          "grid gap-3 md:gap-4",
          isMobile ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4",
        )}
      >
        {statCards.map((item) => (
          <div
            key={item.title}
            className={cn(
              "rounded-2xl border bg-gradient-to-br p-3.5 md:p-5 shadow-sm relative overflow-hidden",
              item.tone,
            )}
          >
            <div className={cn("absolute top-0 left-0 right-0 h-1", item.accent)} />
            <div className="flex items-center justify-between">
              <div
                className={cn(
                  "h-9 w-9 md:h-10 md:w-10 rounded-xl flex items-center justify-center text-white",
                  item.accent,
                )}
              >
                <item.icon className="h-4 w-4" />
              </div>
              <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full", item.chipClass)}>
                {item.chip}
              </span>
            </div>
            <p className="mt-3 text-xs font-medium text-slate-500 dark:text-muted-foreground">{item.title}</p>
            <h3 className="text-xl leading-none font-bold text-slate-800 dark:text-foreground mt-1.5">
              {item.value}
            </h3>
            {item.disabled ? (
              <div
                className={cn(
                  "mt-4 rounded-xl px-3 md:px-4 py-2.5 inline-flex items-center justify-between w-full text-xs font-semibold border",
                  item.actionClass,
                )}
              >
                <span>{item.action.label}</span>
              </div>
            ) : (
              <Link
                to={item.action.to}
                className={cn(
                  "group mt-4 rounded-xl px-3 md:px-4 py-2.5 inline-flex items-center justify-between w-full text-xs font-semibold border transition-all duration-200 active:scale-[0.98]",
                  item.actionClass,
                )}
              >
                <span>{item.action.label}</span>
                <ArrowRight
                  className={cn("h-4 w-4 shrink-0 transition-transform duration-200", item.iconArrowClass)}
                />
              </Link>
            )}
          </div>
        ))}
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <OrderMonitorWidget />
        <SystemHealthWidget />
      </div>

      <div className="rounded-xl border border-border bg-card shadow-sm p-5">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-base font-semibold text-slate-800 dark:text-foreground">Network status</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              {activeNetworks} of {networkTotal} networks selling
            </p>
          </div>
          <Link
            to="/pricing-console"
            className="text-sm font-medium text-[#696cff] dark:text-primary hover:underline inline-flex items-center gap-1"
          >
            Price setting
            <Tag className="h-3.5 w-3.5" />
          </Link>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {networks?.map((network) => (
            <div
              key={network.id}
              className={cn(
                "flex items-center justify-between rounded-xl border p-3",
                network.is_active
                  ? "border-border bg-muted/20"
                  : "border-rose-200 bg-rose-50/50 dark:border-rose-500/25 dark:bg-rose-500/5",
              )}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="h-9 w-9 rounded-lg bg-[#696cff]/10 flex items-center justify-center shrink-0">
                  <Network className="h-4 w-4 text-[#696cff]" />
                </div>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">{network.name}</p>
                  <p className="text-xs text-muted-foreground">
                    {network.is_active ? "Active" : "Out of stock"}
                  </p>
                </div>
              </div>
            </div>
          ))}
          {!networks?.length && (
            <p className="text-sm text-muted-foreground col-span-full text-center py-4">No networks configured.</p>
          )}
        </div>
      </div>
    </div>
  );
}
