import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Wallet,
  Search,
  Filter,
  Loader2,
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Users,
  Download,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ADMIN_PRICING_TIERS, AGENT_PRICING_TIERS } from "@/lib/constants";

interface UserWallet {
  user_id: string;
  balance: number;
  commission_balance: number;
  profile: {
    full_name: string | null;
    email: string;
    phone_number: string | null;
    role: string;
    pricing_tier: string | null;
    is_approved: boolean;
    business_name: string | null;
  };
}

const ITEMS_PER_PAGE = 25;

export default function WalletBalances() {
  const { role } = useAuth();
  const [minBalance, setMinBalance] = useState("");
  const [maxBalance, setMaxBalance] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [balanceType, setBalanceType] = useState<"balance" | "commission_balance">("balance");
  const [page, setPage] = useState(1);

  const isSuperAdmin = role === "super_admin";

  // Fetch all wallets with profiles using batching
  const { data: walletData, isLoading } = useQuery({
    queryKey: ["all-wallet-balances"],
    queryFn: async () => {
      const allWallets: any[] = [];
      const batchSize = 1000;
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("wallets")
          .select("user_id, balance, commission_balance")
          .order("balance", { ascending: false })
          .range(offset, offset + batchSize - 1);

        if (error) throw error;
        if (data && data.length > 0) {
          allWallets.push(...data);
          offset += batchSize;
          hasMore = data.length === batchSize;
        } else {
          hasMore = false;
        }
      }

      // Fetch all profiles in batches
      const userIds = allWallets.map((w) => w.user_id);
      const allProfiles: any[] = [];
      const profileBatchSize = 500;

      for (let i = 0; i < userIds.length; i += profileBatchSize) {
        const batchIds = userIds.slice(i, i + profileBatchSize);
        const { data, error } = await supabase
          .from("profiles")
          .select("id, full_name, email, phone_number, role, pricing_tier, is_approved, business_name")
          .in("id", batchIds);

        if (error) throw error;
        if (data) allProfiles.push(...data);
      }

      const profileMap = new Map(allProfiles.map((p) => [p.id, p]));

      return allWallets
        .map((w) => ({
          user_id: w.user_id,
          balance: Number(w.balance),
          commission_balance: Number(w.commission_balance || 0),
          profile: profileMap.get(w.user_id) || {
            full_name: null,
            email: "Unknown",
            phone_number: null,
            role: "unknown",
            pricing_tier: null,
            is_approved: false,
            business_name: null,
          },
        }))
        .filter((w) => w.profile.email !== "Unknown") as UserWallet[];
    },
    enabled: isSuperAdmin,
  });

  // Apply filters
  const filtered = (walletData || []).filter((w) => {
    const bal = balanceType === "balance" ? w.balance : w.commission_balance;
    const min = minBalance ? parseFloat(minBalance) : null;
    const max = maxBalance ? parseFloat(maxBalance) : null;

    if (min !== null && bal < min) return false;
    if (max !== null && bal > max) return false;
    if (roleFilter !== "all" && w.profile.role !== roleFilter) return false;

    if (searchTerm) {
      const s = searchTerm.toLowerCase();
      const matchesSearch =
        w.profile.full_name?.toLowerCase().includes(s) ||
        w.profile.email.toLowerCase().includes(s) ||
        w.profile.phone_number?.toLowerCase().includes(s) ||
        w.profile.business_name?.toLowerCase().includes(s);
      if (!matchesSearch) return false;
    }

    return true;
  });

  // Sort by selected balance type descending
  const sorted = [...filtered].sort((a, b) => {
    const aVal = balanceType === "balance" ? a.balance : a.commission_balance;
    const bVal = balanceType === "balance" ? b.balance : b.commission_balance;
    return bVal - aVal;
  });

  const totalPages = Math.ceil(sorted.length / ITEMS_PER_PAGE);
  const paginated = sorted.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);

  const totalBalance = filtered.reduce((sum, w) => sum + w.balance, 0);
  const totalCommission = filtered.reduce((sum, w) => sum + w.commission_balance, 0);

  const handleFilterChange = () => {
    setPage(1);
  };

  const getTierBadge = (tier: string | null, userRole: string) => {
    const tiers = userRole === "admin" ? ADMIN_PRICING_TIERS : AGENT_PRICING_TIERS;
    const tierConfig = tiers.find((t) => t.value === tier);
    if (!tierConfig) return <Badge variant="outline" className="text-xs">Default</Badge>;
    return <Badge className={cn("text-xs", tierConfig.color)}>{tierConfig.label}</Badge>;
  };

  const getRoleBadge = (r: string) => {
    const colors: Record<string, string> = {
      super_admin: "bg-amber-500/10 text-amber-600",
      admin: "bg-primary/10 text-primary",
      agent: "bg-blue-500/10 text-blue-600",
    };
    return <Badge className={cn("text-xs", colors[r] || "bg-muted text-muted-foreground")}>{r.replace("_", " ")}</Badge>;
  };

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="glass max-w-md">
          <CardContent className="pt-6 text-center">
            <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">Access Denied</h2>
            <p className="text-muted-foreground">Only Super Admins can access wallet balances.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Wallet Balances</h1>
        <p className="text-muted-foreground">View and filter all user wallet balances by amount range</p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-3 grid-cols-2 sm:grid-cols-4">
        <Card className="glass">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Filtered Users</p>
            <p className="text-2xl font-bold">{filtered.length}</p>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Balance</p>
            <p className="text-2xl font-bold">GH₵ {totalBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Commission</p>
            <p className="text-2xl font-bold">GH₵ {totalCommission.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Total Wallets</p>
            <p className="text-2xl font-bold">{walletData?.length || 0}</p>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="glass">
        <CardHeader className="pb-3">
          <CardTitle className="text-lg flex items-center gap-2">
            <Filter className="h-5 w-5" />
            Filters
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-5">
            <div className="space-y-1.5">
              <Label className="text-xs">Min Balance (GH₵)</Label>
              <Input
                type="number"
                placeholder="e.g. 1000"
                value={minBalance}
                onChange={(e) => { setMinBalance(e.target.value); handleFilterChange(); }}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Max Balance (GH₵)</Label>
              <Input
                type="number"
                placeholder="e.g. 2000"
                value={maxBalance}
                onChange={(e) => { setMaxBalance(e.target.value); handleFilterChange(); }}
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Balance Type</Label>
              <Select value={balanceType} onValueChange={(v) => { setBalanceType(v as any); handleFilterChange(); }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="balance">Wallet Balance</SelectItem>
                  <SelectItem value="commission_balance">Commission Balance</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Role</Label>
              <Select value={roleFilter} onValueChange={(v) => { setRoleFilter(v); handleFilterChange(); }}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  <SelectItem value="super_admin">Super Admin</SelectItem>
                  <SelectItem value="admin">Admin</SelectItem>
                  <SelectItem value="agent">Agent</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs">Search</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Name, email, phone..."
                  value={searchTerm}
                  onChange={(e) => { setSearchTerm(e.target.value); handleFilterChange(); }}
                  className="pl-10"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Results */}
      <Card className="glass">
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : sorted.length === 0 ? (
            <div className="text-center py-12">
              <Wallet className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
              <p className="text-muted-foreground">No wallets match your filters</p>
            </div>
          ) : (
            <>
              {/* Table header */}
              <div className="hidden sm:grid grid-cols-[1fr_auto_auto_auto_auto] gap-4 px-4 py-3 border-b border-border bg-muted/30 text-xs font-medium text-muted-foreground uppercase tracking-wider">
                <span>User</span>
                <span className="w-24 text-right">Balance</span>
                <span className="w-28 text-right">Commission</span>
                <span className="w-20 text-center">Role</span>
                <span className="w-24 text-center">Tier</span>
              </div>

              {paginated.map((w) => (
                <div
                  key={w.user_id}
                  className="flex flex-col sm:grid sm:grid-cols-[1fr_auto_auto_auto_auto] gap-2 sm:gap-4 sm:items-center px-4 py-3 border-b border-border last:border-0 hover:bg-muted/30 transition-colors"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{w.profile.full_name || w.profile.email.split("@")[0]}</p>
                    <p className="text-xs text-muted-foreground truncate">{w.profile.email}</p>
                    {w.profile.phone_number && (
                      <p className="text-xs text-muted-foreground">{w.profile.phone_number}</p>
                    )}
                  </div>
                  <div className="w-24 text-right">
                    <p className="font-semibold text-sm">GH₵ {w.balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                  </div>
                  <div className="w-28 text-right">
                    <p className="text-sm text-muted-foreground">GH₵ {w.commission_balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                  </div>
                  <div className="w-20 text-center">
                    {getRoleBadge(w.profile.role)}
                  </div>
                  <div className="w-24 text-center">
                    {getTierBadge(w.profile.pricing_tier, w.profile.role)}
                  </div>
                </div>
              ))}

              {/* Pagination */}
              {totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-3 p-4 border-t border-border">
                  <p className="text-sm text-muted-foreground">
                    Showing <span className="font-medium text-foreground">{(page - 1) * ITEMS_PER_PAGE + 1}</span> to{" "}
                    <span className="font-medium text-foreground">{Math.min(page * ITEMS_PER_PAGE, sorted.length)}</span> of{" "}
                    <span className="font-medium text-foreground">{sorted.length}</span>
                  </p>
                  <div className="flex items-center gap-2">
                    <Button variant="outline" size="sm" onClick={() => setPage(page - 1)} disabled={page === 1}>
                      <ChevronLeft className="h-4 w-4 mr-1" /> Previous
                    </Button>
                    <Button variant="outline" size="sm" onClick={() => setPage(page + 1)} disabled={page === totalPages}>
                      Next <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
