import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { userMatchesUpdateAudience } from "@/lib/platformUserUpdate";
import { isAfaWalletTransaction } from "@/lib/orderHistory";
import mtnIcon from "@/assets/networks/mtn.svg";
import telecelIcon from "@/assets/networks/telecel.svg";
import atIcon from "@/assets/networks/at.svg";
import {
  Wallet,
  TrendingUp,
  CalendarDays,
  Clock3,
  ArrowRight,
  ShoppingBag,
  Plus,
  Share2,
  Code2,
  Info,
  GraduationCap,
} from "lucide-react";
import { TierBadgeLottie } from "@/components/ui/TierBadgeLottie";
import { LiveAnnouncementBar } from "./LiveAnnouncementBar";
import { DashboardHeroCard } from "./DashboardHeroCard";
import { SalesByNetworkChart, type NetworkSale } from "./SalesByNetworkChart";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { getTierInfo } from "@/lib/constants";
import { countPendingPurchaseOrders } from "@/lib/orderHistory";
import { Link } from "react-router-dom";
import { useIsMobile } from "@/hooks/use-mobile";

export function AdminDashboard() {
  const { user, profile } = useAuth();
  const isMobile = useIsMobile();

  const { data: myWallet } = useQuery({
    queryKey: ["agent-dashboard-wallet", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("wallets")
        .select("*")
        .eq("user_id", user?.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const { data: transactions } = useQuery({
    queryKey: ["agent-dashboard-transactions", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select("*, data_plans(networks(name))")
        .eq("user_id", user?.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  const { platformLiveAnnouncement } = usePlatformDefaults();

  const currency = (amount: number) =>
    `GHS ${Number(amount || 0).toLocaleString("en-US", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;

  const completedOrders = useMemo(
    () =>
      transactions?.filter(
        (tx) => tx.type === "purchase" && tx.status !== "refunded" && tx.status !== "failed" && !tx.refunded_at
      ) ?? [],
    [transactions]
  );

  const totalSales = useMemo(
    () => completedOrders.reduce((acc, tx) => acc + Number(tx.amount), 0),
    [completedOrders]
  );

  const todaySales = useMemo(() => {
    const today = new Date().toDateString();
    return completedOrders
      .filter((tx) => new Date(tx.created_at).toDateString() === today)
      .reduce((acc, tx) => acc + Number(tx.amount), 0);
  }, [completedOrders]);

  const pendingOrders = useMemo(
    () => countPendingPurchaseOrders(transactions),
    [transactions],
  );

  const networkSales = useMemo(() => {
    const groups = [
      { key: "mtn", label: "MTN", amount: 0, barColor: "#FFCC00", icon: mtnIcon, iconBg: "bg-[#FFCC00]" },
      { key: "telecel", label: "Telecel", amount: 0, barColor: "#E60000", icon: telecelIcon, iconBg: "bg-[#E60000]" },
      { key: "ishare", label: "Ishare", amount: 0, barColor: "#ED1C24", icon: atIcon, iconBg: "bg-[#ED1C24]" },
      { key: "bigtime", label: "Bigtime", amount: 0, barColor: "#6366F1", icon: atIcon, iconBg: "bg-indigo-500" },
      { key: "afa", label: "AFA", amount: 0, barColor: "#F59E0B", icon: mtnIcon, iconBg: "bg-amber-500" },
      {
        key: "checkers",
        label: "Checkers",
        amount: 0,
        barColor: "#696cff",
        iconBg: "bg-[#696cff]",
        useLucideIcon: "graduation" as const,
      },
    ];

    const addAmount = (key: string, amount: number) => {
      const group = groups.find((g) => g.key === key);
      if (group) group.amount += amount;
    };

    completedOrders.forEach((tx: any) => {
      const amount = Number(tx.amount) || 0;
      const ref = (tx.reference || "").toLowerCase();
      const desc = (tx.description || "").toLowerCase();
      const source = (tx.source || "").toLowerCase();
      const combined = `${ref} ${desc} ${source}`;

      if (isAfaWalletTransaction(tx) || combined.includes("afa registration") || combined.includes("afa reg")) {
        addAmount("afa", amount);
        return;
      }

      if (source === "result_checker" || combined.includes("result checker")) {
        addAmount("checkers", amount);
        return;
      }

      const networkName = (tx.data_plans?.networks?.name || "").toLowerCase();
      const label = `${networkName} ${desc} ${ref}`.toLowerCase();

      if (label.includes("mtn")) addAmount("mtn", amount);
      else if (label.includes("telecel") || label.includes("vodafone")) addAmount("telecel", amount);
      else if (label.includes("ishare") || label.includes("instant")) addAmount("ishare", amount);
      else if (label.includes("bigtime")) addAmount("bigtime", amount);
      else if (label.includes("airteltigo") || label.includes("at ")) addAmount("ishare", amount);
      else addAmount("bigtime", amount);
    });

    return groups;
  }, [completedOrders]);

  const greeting = (() => {
    const hour = new Date().getHours();
    if (hour < 12) return "Good morning";
    if (hour < 17) return "Good afternoon";
    return "Good evening";
  })();

  const tierInfo = getTierInfo(profile?.pricing_tier ?? null, profile?.role === "admin");

  const announcementTitle =
    platformLiveAnnouncement.title.trim().length > 0
      ? platformLiveAnnouncement.title.trim()
      : "System Announcement";
  const announcementMessage = platformLiveAnnouncement.message.trim();
  const showAnnouncementBar =
    platformLiveAnnouncement.enabled &&
    announcementMessage.length > 0 &&
    userMatchesUpdateAudience(
      platformLiveAnnouncement.audience,
      profile?.role,
      profile?.is_approved
    );
  const statCards = [
    {
      title: "Wallet Balance",
      value: currency(Number(myWallet?.balance ?? 0)),
      chip: "Active",
      icon: Wallet,
      tone: "from-sky-50 to-white border-sky-100 dark:from-card dark:to-card dark:border-sky-800/40",
      action: { label: "Topup Wallet", to: "/wallet" },
      accent: "bg-sky-500",
      chipClass: "bg-sky-100/90 text-sky-700 dark:bg-sky-500/20 dark:text-sky-300",
      actionClass:
        "border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-500 hover:border-sky-500 hover:text-white hover:shadow-[0_4px_14px_rgba(14,165,233,0.35)] dark:border-sky-500/45 dark:bg-sky-500/15 dark:text-sky-200 dark:hover:bg-sky-500 dark:hover:border-sky-400 dark:hover:text-white dark:hover:shadow-[0_4px_18px_rgba(14,165,233,0.45)]",
      iconArrowClass: "group-hover:translate-x-0.5",
    },
    {
      title: "Commission Balance",
      value: currency(Number(myWallet?.commission_balance ?? 0)),
      chip: "All time",
      icon: TrendingUp,
      tone: "from-emerald-50 to-white border-emerald-100 dark:from-card dark:to-card dark:border-emerald-800/40",
      action: { label: "View More", to: "/admin-commissions" },
      accent: "bg-emerald-500",
      chipClass: "bg-emerald-100/90 text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300",
      actionClass:
        "border-emerald-200 bg-emerald-50 text-emerald-800 hover:bg-emerald-500 hover:border-emerald-500 hover:text-white hover:shadow-[0_4px_14px_rgba(16,185,129,0.35)] dark:border-emerald-500/45 dark:bg-emerald-500/15 dark:text-emerald-200 dark:hover:bg-emerald-500 dark:hover:border-emerald-400 dark:hover:text-white dark:hover:shadow-[0_4px_18px_rgba(16,185,129,0.45)]",
      iconArrowClass: "group-hover:translate-x-0.5",
    },
    {
      title: "Today's Sales",
      value: currency(todaySales),
      chip: "Today",
      icon: CalendarDays,
      tone: "from-amber-50 to-white border-amber-100 dark:from-card dark:to-card dark:border-amber-800/40",
      action: { label: "View Orders", to: "/history" },
      accent: "bg-amber-500",
      chipClass: "bg-amber-100/90 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
      actionClass:
        "border-amber-200 bg-amber-50 text-amber-900 hover:bg-amber-500 hover:border-amber-500 hover:text-white hover:shadow-[0_4px_14px_rgba(245,158,11,0.35)] dark:border-amber-500/45 dark:bg-amber-500/15 dark:text-amber-200 dark:hover:bg-amber-500 dark:hover:border-amber-400 dark:hover:text-white dark:hover:shadow-[0_4px_18px_rgba(245,158,11,0.45)]",
      iconArrowClass: "group-hover:translate-x-0.5",
    },
    {
      title: "Pending Orders",
      value: pendingOrders,
      chip: "Queue",
      icon: Clock3,
      tone: "from-rose-50 to-white border-rose-100 dark:from-card dark:to-card dark:border-rose-800/40",
      action: { label: pendingOrders > 0 ? "Check pending orders" : "No pending orders", to: "/history" },
      accent: "bg-rose-500",
      chipClass: "bg-rose-100/90 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300",
      actionClass:
        pendingOrders > 0
          ? "border-rose-200 bg-rose-50 text-rose-800 hover:bg-rose-500 hover:border-rose-500 hover:text-white hover:shadow-[0_4px_14px_rgba(244,63,94,0.35)] dark:border-rose-500/45 dark:bg-rose-500/15 dark:text-rose-200 dark:hover:bg-rose-500 dark:hover:border-rose-400 dark:hover:text-white dark:hover:shadow-[0_4px_18px_rgba(244,63,94,0.45)]"
          : "border-border bg-muted/50 text-muted-foreground cursor-default pointer-events-none dark:bg-muted/30",
      iconArrowClass: pendingOrders > 0 ? "group-hover:translate-x-0.5" : "",
    },
  ];

  return (
    <div className="admin-dashboard-page space-y-5 animate-fade-in pb-20 md:pb-0">
      <DashboardHeroCard>
          <div className="dashboard-hero-badge dashboard-hero-badge--tier">
            <span className="dashboard-hero-badge-icon">
              <TierBadgeLottie size="md" />
            </span>
            <span className="dashboard-hero-badge-label">{tierInfo.label}</span>
          </div>
          <h1 className="dashboard-hero-title">
            {greeting}, {profile?.full_name?.split(" ")[0] || "Cyber"}!
          </h1>
          <p className="dashboard-hero-subtitle">
            Keep sales moving with faster wallet access, cleaner order tracking, and the tools you use most.
          </p>
          <div className="dashboard-hero-actions">
            <Button asChild variant="ghost" className="dashboard-hero-btn-primary">
              <Link to="/wallet">
                <Wallet className="h-4 w-4 mr-2" />
                Top Up Wallet
              </Link>
            </Button>
            <Button asChild variant="ghost" className="dashboard-hero-btn-outline">
              <Link to="/purchase">Buy Data</Link>
            </Button>
            <Button asChild variant="ghost" className="dashboard-hero-link">
              <Link to="/my-storefront">
                Manage Storefront
                <ArrowRight className="h-4 w-4 ml-1" />
              </Link>
            </Button>
          </div>
      </DashboardHeroCard>

      {showAnnouncementBar && (
        <LiveAnnouncementBar title={announcementTitle} message={announcementMessage} />
      )}

      <div className={cn("grid gap-3 md:gap-4", isMobile ? "grid-cols-2" : "grid-cols-1 sm:grid-cols-2 xl:grid-cols-4")}>
        {statCards.map((item) => (
          <div
            key={item.title}
            className={cn(
              "rounded-2xl border bg-gradient-to-br p-3.5 md:p-5 shadow-sm relative overflow-hidden",
              item.tone
            )}
          >
            <div className={cn("absolute top-0 left-0 right-0 h-1", item.accent)} />
            <div className="flex items-center justify-between">
              <div className={cn("h-9 w-9 md:h-10 md:w-10 rounded-xl flex items-center justify-center text-white", item.accent)}>
                <item.icon className="h-4 w-4" />
              </div>
              <span
                className={cn(
                  "text-xs font-semibold px-2 py-0.5 rounded-full",
                  item.chipClass,
                )}
              >
                {item.chip}
              </span>
            </div>
            <p className="mt-3 text-xs font-medium text-slate-500 dark:text-muted-foreground">{item.title}</p>
            <h3 className="text-xl leading-none font-bold text-slate-800 dark:text-foreground mt-1.5">{item.value}</h3>
            {item.title === "Pending Orders" && pendingOrders === 0 ? (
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

      <SalesByNetworkChart
        networks={networkSales as NetworkSale[]}
        totalSales={totalSales}
        formatAmount={currency}
      />

      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        <div className="xl:col-span-2 rounded-xl border border-border bg-card shadow-sm">
          <div className="flex items-center justify-between px-5 py-4 border-b border-border">
            <h2 className="text-base md:text-lg font-semibold text-slate-800 dark:text-foreground">Recent Orders</h2>
            <Link to="/history" className="text-sm text-indigo-600 dark:text-primary hover:text-indigo-500 dark:hover:text-primary/80">
              View All
            </Link>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px]">
              <thead>
                <tr className="bg-slate-50 dark:bg-muted text-left">
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-muted-foreground">
                    Order ID
                  </th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-muted-foreground">
                    Product
                  </th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-muted-foreground">
                    Amount
                  </th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-muted-foreground">
                    Status
                  </th>
                  <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-muted-foreground">
                    Date
                  </th>
                </tr>
              </thead>
              <tbody>
                {transactions?.slice(0, 6).map((tx) => (
                  <tr key={tx.id} className="border-t border-border">
                    <td className="px-5 py-3 text-sm text-slate-700 dark:text-foreground">
                      #{String(tx.id).slice(0, 8).toUpperCase()}
                    </td>
                    <td className="px-5 py-3 text-sm text-slate-700 dark:text-foreground capitalize">
                      {tx.type.replace("_", " ")}
                    </td>
                    <td className="px-5 py-3 text-sm text-slate-700 dark:text-foreground">
                      {currency(Number(tx.amount))}
                    </td>
                    <td className="px-5 py-3 text-sm">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold",
                          tx.status === "completed"
                            ? "bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-400"
                            : tx.status === "pending"
                              ? "bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400"
                              : "bg-rose-50 dark:bg-rose-950/40 text-rose-700 dark:text-rose-400"
                        )}
                      >
                        {tx.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-sm text-slate-500 dark:text-muted-foreground">
                      {new Date(tx.created_at).toLocaleDateString()}
                    </td>
                  </tr>
                ))}
                {(!transactions || transactions.length === 0) && (
                  <tr>
                    <td className="px-5 py-8 text-sm text-slate-500 dark:text-muted-foreground text-center" colSpan={5}>
                      No orders yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-border bg-card shadow-sm">
            <div className="px-5 py-4 border-b border-border">
              <h2 className="text-base font-semibold text-slate-800 dark:text-foreground">Quick Actions</h2>
            </div>
            <div className="p-5 space-y-2.5">
              <Button asChild className="w-full justify-start bg-indigo-600 hover:bg-indigo-500 rounded-lg">
                <Link to="/purchase">
                  <ShoppingBag className="h-4 w-4 mr-2" />
                  Buy Data Packages
                </Link>
              </Button>
              <Button asChild variant="outline" className="w-full justify-start rounded-lg">
                <Link to="/results-checker">
                  <GraduationCap className="h-4 w-4 mr-2" />
                  Results Checker
                </Link>
              </Button>
              <Button asChild variant="outline" className="w-full justify-start rounded-lg">
                <Link to="/wallet">
                  <Plus className="h-4 w-4 mr-2" />
                  Topup Wallet
                </Link>
              </Button>
              <Button asChild variant="outline" className="w-full justify-start rounded-lg">
                <Link to="/my-storefront">
                  <Share2 className="h-4 w-4 mr-2" />
                  Share Storefront
                </Link>
              </Button>
              <Button asChild variant="outline" className="w-full justify-start rounded-lg">
                <Link to="/api-docs">
                  <Code2 className="h-4 w-4 mr-2" />
                  API Docs
                </Link>
              </Button>
            </div>
          </div>

          <div className="rounded-xl border border-blue-100 dark:border-blue-800/40 bg-blue-50 dark:bg-blue-950/30 shadow-sm">
            <div className="p-5 flex gap-3">
              <div className="h-9 w-9 rounded-lg bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center">
                <Info className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-800 dark:text-foreground">Low Balance Alert</p>
                <p className="text-xs text-slate-600 dark:text-muted-foreground mt-1">
                  Your wallet balance is running low. Consider adding funds.
                </p>
                <Link
                  to="/wallet"
                  className="inline-flex items-center text-xs text-indigo-600 dark:text-primary mt-2"
                >
                  Add Funds Now
                  <ArrowRight className="h-3 w-3 ml-1" />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
