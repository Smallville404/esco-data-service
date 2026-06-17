import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DollarSign,
  Users,
  Wallet,
  History,
  Search,
  ChevronRight,
  TrendingUp,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { useState, useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { cn } from "@/lib/utils";

interface UserCommissionSummary {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  role: string;
  pricing_tier: string | null;
  availableCommission: number;
  totalCommission: number;
  withdrawnCommission: number;
  transactionCount: number;
}

const formatGhs = (amount: number) =>
  `GHS ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function CommissionTracking() {
  const navigate = useNavigate();
  const [search, setSearch] = useState("");

  const { data: userSummaries = [], isLoading, isFetching, refetch } = useQuery({
    queryKey: ["commission-tracking-summaries"],
    queryFn: async () => {
      const batchSize = 1000;
      let allProfiles: any[] = [];
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, email, full_name, avatar_url, role, pricing_tier")
          .neq("role", "super_admin")
          .order("full_name", { ascending: true })
          .range(offset, offset + batchSize - 1);

        if (error) throw error;
        allProfiles = allProfiles.concat(data || []);
        hasMore = (data?.length || 0) === batchSize;
        offset += batchSize;
      }

      const userIds = allProfiles.map((p) => p.id);

      const walletMap = new Map<string, number>();
      for (let i = 0; i < userIds.length; i += 1000) {
        const chunk = userIds.slice(i, i + 1000);
        const { data: wallets } = await supabase
          .from("wallets")
          .select("user_id, commission_balance")
          .in("user_id", chunk);
        (wallets || []).forEach((w: any) => walletMap.set(w.user_id, Number(w.commission_balance || 0)));
      }

      const summariesRes = await supabase.rpc("get_commission_summaries");
      if (summariesRes.error) throw summariesRes.error;

      const summaryMap = new Map(
        (summariesRes.data || []).map((s: any) => [s.user_id, s])
      );

      return allProfiles.map((user): UserCommissionSummary => {
        const s = summaryMap.get(user.id);
        const totalCommission = Number(s?.total_storefront_commission || 0);
        const availableCommission = walletMap.get(user.id) || 0;
        const withdrawnCommission = Math.max(0, totalCommission - availableCommission);
        return {
          ...user,
          availableCommission,
          totalCommission,
          withdrawnCommission,
          transactionCount: Number(s?.storefront_tx_count || 0),
        };
      }).sort((a, b) => b.totalCommission - a.totalCommission);
    },
    staleTime: 30_000,
  });

  const filteredUsers = useMemo(() => {
    return userSummaries.filter((user) => {
      if (!search) return true;
      return (
        user.full_name?.toLowerCase().includes(search.toLowerCase()) ||
        user.email.toLowerCase().includes(search.toLowerCase())
      );
    });
  }, [userSummaries, search]);

  const totals = useMemo(
    () => ({
      totalUsers: userSummaries.length,
      totalCommission: userSummaries.reduce((sum, u) => sum + u.totalCommission, 0),
      availableCommission: userSummaries.reduce((sum, u) => sum + u.availableCommission, 0),
      withdrawnCommission: userSummaries.reduce((sum, u) => sum + u.withdrawnCommission, 0),
    }),
    [userSummaries]
  );

  const statCards = [
    {
      label: "Total Users",
      value: String(totals.totalUsers),
      meta: "Active accounts",
      icon: Users,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "All",
    },
    {
      label: "Available Commissions",
      value: formatGhs(totals.availableCommission),
      meta: "Ready to withdraw",
      icon: Wallet,
      cardClass: "border-emerald-200 from-emerald-50 to-white",
      accentClass: "bg-emerald-500",
      chip: "Balance",
    },
    {
      label: "Withdrawn Commissions",
      value: formatGhs(totals.withdrawnCommission),
      meta: "Already paid out",
      icon: History,
      cardClass: "border-amber-200 from-amber-50 to-white",
      accentClass: "bg-amber-500",
      chip: "Paid",
    },
    {
      label: "All-Time Commissions",
      value: formatGhs(totals.totalCommission),
      meta: "Lifetime earnings",
      icon: DollarSign,
      cardClass: "border-sky-200 from-sky-50 to-white",
      accentClass: "bg-sky-500",
      chip: "Total",
    },
  ];

  const getInitials = (user: UserCommissionSummary) => {
    if (user.full_name) {
      return user.full_name
        .split(" ")
        .map((n) => n[0])
        .join("")
        .toUpperCase()
        .slice(0, 2);
    }
    return user.email.charAt(0).toUpperCase();
  };

  const handleUserClick = (userId: string) => {
    navigate(`/commission-tracking/${userId}`);
  };

  if (isLoading) {
    return (
      <div className="orders-sneat-page wallet-topups-page commission-tracking-page pb-20 md:pb-8">
        <div className="space-y-3">
          <Skeleton className="h-8 w-48" />
          <Skeleton className="h-4 w-72" />
        </div>
        <div className="wallet-topups-stat-grid mt-6">
          {[...Array(4)].map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="mt-6 h-96 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="orders-sneat-page wallet-topups-page commission-tracking-page pb-20 md:pb-8">
      <div className="orders-heading">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f97316]/20 bg-[#f97316]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#f97316]">
            <TrendingUp className="h-3.5 w-3.5" />
            Storefront Commissions
          </div>
          <p className="text-sm text-[#697a8d] mt-2">
            Monitor storefront commission earnings across all users.
          </p>
        </div>
        <div className="orders-heading-actions flex-wrap w-full sm:w-auto">
          <Button
            variant="outline"
            className="h-10 flex-1 sm:flex-none rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={cn("h-4 w-4 mr-2", isFetching && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="wallet-topups-stat-grid">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className={cn("wallet-topups-stat-card bg-gradient-to-br", stat.cardClass)}
            >
              <div className={cn("stat-accent", stat.accentClass)} />
              <div className="flex items-center justify-between gap-3">
                <div className={cn("stat-icon", stat.accentClass)}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/80 text-[#697a8d]">
                  {stat.chip}
                </span>
              </div>
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
              <p>{stat.meta}</p>
            </div>
          );
        })}
      </div>

      <div className="wallet-history-card">
        <div className="flex flex-col gap-1 border-b border-[#e6e9ef] px-4 py-4 sm:px-6">
          <h3 className="text-base font-extrabold text-[#233446]">User Commissions</h3>
          <p className="text-sm text-[#697a8d]">
            Showing {filteredUsers.length} of {userSummaries.length} users
          </p>
        </div>

        <div className="wallet-topups-toolbar">
          <div className="wallet-topups-search">
            <Search />
            <input
              type="search"
              placeholder="Search by name or email..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {search.trim() && (
            <button type="button" className="wallet-topups-filter-btn" onClick={() => setSearch("")}>
              Clear
            </button>
          )}
        </div>

        <div className="commission-tracking-list">
          {filteredUsers.length === 0 ? (
            <div className="commission-tracking-empty">
              <Users className="h-12 w-12 text-[#697a8d]/30" />
              <p>No users found matching your criteria</p>
            </div>
          ) : (
            filteredUsers.map((user) => (
              <button
                key={user.id}
                type="button"
                className="commission-tracking-row"
                onClick={() => handleUserClick(user.id)}
              >
                <div className="commission-tracking-user">
                  <Avatar className="h-11 w-11 shrink-0 border-2 border-[#f97316]/15">
                    <AvatarImage src={user.avatar_url || undefined} alt={user.full_name || "User"} />
                    <AvatarFallback className="bg-gradient-to-br from-[#f97316] to-[#4f8cff] text-sm font-extrabold text-white">
                      {getInitials(user)}
                    </AvatarFallback>
                  </Avatar>
                  <div className="min-w-0 text-left">
                    <div className="flex flex-wrap items-center gap-2">
                      <strong className="truncate text-sm font-extrabold text-[#233446] sm:text-base">
                        {user.full_name || user.email}
                      </strong>
                      {user.pricing_tier && (
                        <Badge
                          variant="outline"
                          className="h-5 rounded-md border-[#d9dee3] px-1.5 text-[10px] capitalize text-[#697a8d]"
                        >
                          {user.pricing_tier}
                        </Badge>
                      )}
                    </div>
                    <span className="mt-0.5 block truncate text-xs text-[#697a8d]">{user.email}</span>
                    <span className="mt-1 inline-flex rounded-md bg-[#f5f5f9] px-2 py-0.5 text-[10px] font-bold capitalize text-[#697a8d]">
                      {user.role.replace("_", " ")}
                      {user.transactionCount > 0 ? ` · ${user.transactionCount} orders` : ""}
                    </span>
                  </div>
                </div>

                <div className="commission-tracking-metrics">
                  <div className="commission-tracking-metric">
                    <span>Available</span>
                    <strong className="is-available">{formatGhs(user.availableCommission)}</strong>
                  </div>
                  <div className="commission-tracking-metric">
                    <span>Withdrawn</span>
                    <strong className="is-withdrawn">{formatGhs(user.withdrawnCommission)}</strong>
                  </div>
                  <div className="commission-tracking-metric">
                    <span>All-Time</span>
                    <strong className="is-total">{formatGhs(user.totalCommission)}</strong>
                  </div>
                  <ChevronRight className="hidden h-5 w-5 shrink-0 text-[#697a8d] sm:block" />
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
