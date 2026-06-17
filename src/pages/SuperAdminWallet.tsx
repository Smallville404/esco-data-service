import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "@/hooks/use-toast";
import {
  Users,
  Wallet,
  MoreVertical,
  Plus,
  Minus,
  Loader2,
  Search,
  ArrowUpRight,
  ArrowDownLeft,
  FileSpreadsheet,
  TrendingUp,
  Building2,
  Smartphone,
  History,
  ShieldAlert,
  Shield,
  Clock,
  UserCheck,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import * as XLSX from "xlsx";

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url?: string | null;
  role: string;
  is_approved: boolean;
  created_at: string;
  parent_id: string | null;
}

interface WalletData {
  id: string;
  user_id: string;
  balance: number;
}

interface UserWithWallet extends Profile {
  wallet?: WalletData;
  parentName?: string;
}

export default function SuperAdminWallet() {
  const { role, user } = useAuth();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState<"all" | "super_admins" | "users">("all");
  const [selectedUser, setSelectedUser] = useState<UserWithWallet | null>(null);
  const [walletDialogOpen, setWalletDialogOpen] = useState(false);
  const [walletAction, setWalletAction] = useState<"fund" | "debit">("fund");
  const [walletAmount, setWalletAmount] = useState("");
  const [walletReason, setWalletReason] = useState("");
  const [walletNote, setWalletNote] = useState("");
  const [walletConfirmed, setWalletConfirmed] = useState(false);
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorVerifying, setTwoFactorVerifying] = useState(false);
  const [pendingAction, setPendingAction] = useState<null | (() => Promise<void>)>(null);
  const [isExporting, setIsExporting] = useState(false);
  
  // MoMo settings state
  const [momoDialogOpen, setMomoDialogOpen] = useState(false);
  const [momoNumber, setMomoNumber] = useState("");
  const [momoName, setMomoName] = useState("");

  const isSuperAdmin = role === "super_admin";

  const runWithTwoFactor = (action: () => Promise<void>) => {
    setPendingAction(() => action);
    setTwoFactorOpen(true);
  };

  const verifyTwoFactor = async () => {
    if (!twoFactorCode.trim()) return;
    setTwoFactorVerifying(true);
    try {
      const { data, error } = await supabase.functions.invoke("verify-2fa", {
        body: { code: twoFactorCode.trim() },
      });
      if (error || !data?.success) {
        throw new Error(data?.error || "Invalid code");
      }
      setTwoFactorOpen(false);
      setTwoFactorCode("");
      if (pendingAction) {
        await pendingAction();
        setPendingAction(null);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to verify 2FA";
      toast({ title: "2FA Verification Failed", description: message, variant: "destructive" });
    } finally {
      setTwoFactorVerifying(false);
    }
  };

  // Fetch all users (admins and agents only) with batching to bypass 1000 row limit
  const { data: allUsers, isLoading: loadingUsers } = useQuery({
    queryKey: ["wallet-users"],
    queryFn: async () => {
      const allProfiles: Profile[] = [];
      const batchSize = 1000;
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("profiles")
          .select("*")
          .in("role", ["super_admin", "admin"])
          .order("role", { ascending: true })
          .order("created_at", { ascending: false })
          .range(offset, offset + batchSize - 1);

        if (error) throw error;

        if (data && data.length > 0) {
          allProfiles.push(...(data as Profile[]));
          offset += batchSize;
          hasMore = data.length === batchSize;
        } else {
          hasMore = false;
        }
      }

      return allProfiles;
    },
    enabled: isSuperAdmin,
  });

  // Fetch all wallets with batching to bypass 1000 row limit
  const { data: allWallets } = useQuery({
    queryKey: ["all-wallets-super"],
    queryFn: async () => {
      const allWalletsData: WalletData[] = [];
      const batchSize = 1000;
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("wallets")
          .select("*")
          .range(offset, offset + batchSize - 1);

        if (error) throw error;

        if (data && data.length > 0) {
          allWalletsData.push(...(data as WalletData[]));
          offset += batchSize;
          hasMore = data.length === batchSize;
        } else {
          hasMore = false;
        }
      }

      return allWalletsData;
    },
    enabled: isSuperAdmin,
  });

  // Fetch MoMo settings
  const { data: momoSettings, refetch: refetchMomoSettings } = useQuery({
    queryKey: ["momo-settings"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("*")
        .eq("key", "manual_topup_momo")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: isSuperAdmin,
  });

  // Update MoMo settings mutation
  const momoMutation = useMutation({
    mutationFn: async ({ number, name }: { number: string; name: string }) => {
      const { error } = await supabase
        .from("platform_settings")
        .upsert({
          key: "manual_topup_momo",
          value: { number, name },
          description: "Mobile Money account details for manual wallet topups",
        }, { onConflict: "key" });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "MoMo settings updated" });
      setMomoDialogOpen(false);
      refetchMomoSettings();
    },
    onError: (error: Error) => {
      toast({ title: "Failed to update settings", description: error.message, variant: "destructive" });
    },
  });

  // Create admin name lookup
  const adminNameMap: Record<string, string> = {};
  (allUsers || []).forEach((u) => {
    if (u.role === "admin") {
      adminNameMap[u.id] = u.full_name || u.email.split("@")[0];
    }
  });

  // Combine profiles with wallets
  const usersWithWallets: UserWithWallet[] = (allUsers || []).map((user) => ({
    ...user,
    wallet: allWallets?.find((w) => w.user_id === user.id),
    parentName: user.parent_id ? adminNameMap[user.parent_id] : undefined,
  }));

  // Wallet mutation
  const walletMutation = useMutation({
    mutationFn: async ({ userId, amount, action }: { userId: string; amount: number; action: "fund" | "debit" }) => {
      const { error } = await supabase.rpc("super_admin_adjust_wallet", {
        _target_user_id: userId,
        _amount: amount,
        _action: action,
        _reason_code: walletReason,
        _note: walletNote,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({
        title: walletAction === "fund" ? "Wallet funded" : "Wallet debited",
      });
      setWalletDialogOpen(false);
      setWalletAmount("");
      setWalletReason("");
      setWalletNote("");
      setWalletConfirmed(false);
      setSelectedUser(null);
      queryClient.invalidateQueries({ queryKey: ["all-wallets-super"] });
    },
    onError: (error, variables) => {
      const message = (error as Error).message || "Wallet operation failed";
      if (message.includes("2FA verification required")) {
        runWithTwoFactor(() => walletMutation.mutateAsync(variables));
        return;
      }
      toast({
        title: "Wallet operation failed",
        description: message,
        variant: "destructive",
      });
    },
  });

  const handleWalletAction = () => {
    if (!selectedUser || !walletAmount) return;
    const amount = parseFloat(walletAmount);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: "Enter a valid amount", variant: "destructive" });
      return;
    }
    if (!walletReason.trim()) {
      toast({ title: "Select a reason code", variant: "destructive" });
      return;
    }
    if (!walletConfirmed) {
      toast({ title: "Confirm this wallet change before continuing", variant: "destructive" });
      return;
    }
    walletMutation.mutate({
      userId: selectedUser.id,
      amount,
      action: walletAction,
    });
  };

  // Export wallets to Excel
  const handleExportWallets = async () => {
    setIsExporting(true);
    try {
      const exportData = usersWithWallets.map((user) => ({
        "Name": user.full_name || user.email.split("@")[0],
        "Email": user.email,
        "Role": user.role,
        "Parent Admin": user.parentName || "N/A",
        "Balance (GH₵)": Number(user.wallet?.balance || 0),
        "Status": user.is_approved ? "Active" : "Pending",
        "Joined": new Date(user.created_at).toLocaleDateString(),
      }));

      const ws = XLSX.utils.json_to_sheet(exportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Wallet Balances");

      const fileName = `wallet_balances_${new Date().toISOString().split("T")[0]}.xlsx`;
      XLSX.writeFile(wb, fileName);

      toast({ title: "Export successful", description: `Downloaded ${fileName}` });
      
      await supabase.rpc("log_audit_event", {
        _user_id: user?.id,
        _action: "wallet_export_downloaded",
        _entity_type: "wallets",
        _entity_id: null,
        _new_data: { count: exportData.length },
      });
    } catch (error: any) {
      toast({
        title: "Export failed",
        description: error.message,
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  // Filter users
  const filteredUsers = usersWithWallets.filter(
    (u) =>
      u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.full_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const superAdmins = filteredUsers.filter((u) => u.role === "super_admin");
  const users = filteredUsers.filter((u) => u.role === "admin");

  // Calculate totals
  const totalSuperAdminBalance = superAdmins.reduce((sum, u) => sum + Number(u.wallet?.balance || 0), 0);
  const totalUserBalance = users.reduce((sum, u) => sum + Number(u.wallet?.balance || 0), 0);
  const totalBalance = totalSuperAdminBalance + totalUserBalance;

  const formatGhs = (amount: number) =>
    `GHS ${amount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

  const statCards = [
    {
      label: "Total Balance",
      value: formatGhs(totalBalance),
      meta: "Across all wallets",
      icon: Wallet,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "Total",
    },
    {
      label: "Admin Balances",
      value: formatGhs(totalSuperAdminBalance),
      meta: `${superAdmins.length} admin${superAdmins.length === 1 ? "" : "s"}`,
      icon: TrendingUp,
      cardClass: "border-emerald-200 from-emerald-50 to-white",
      accentClass: "bg-emerald-500",
      chip: "Staff",
    },
    {
      label: "User Balances",
      value: formatGhs(totalUserBalance),
      meta: `${users.length} merchant${users.length === 1 ? "" : "s"}`,
      icon: Users,
      cardClass: "border-sky-200 from-sky-50 to-white",
      accentClass: "bg-sky-500",
      chip: "Users",
    },
    {
      label: "Total Users",
      value: String(usersWithWallets.length),
      meta: "With wallet accounts",
      icon: Building2,
      cardClass: "border-violet-200 from-violet-50 to-white",
      accentClass: "bg-violet-500",
      chip: "All",
    },
  ];

  const tabItems = [
    {
      id: "all" as const,
      label: "All Users",
      description: "Admins & merchants",
      icon: Users,
      count: filteredUsers.length,
    },
    {
      id: "super_admins" as const,
      label: "Admins",
      description: "Platform owners",
      icon: Shield,
      count: superAdmins.length,
    },
    {
      id: "users" as const,
      label: "Users",
      description: "Merchant accounts",
      icon: Building2,
      count: users.length,
    },
  ];

  const tabUsers =
    activeTab === "super_admins"
      ? superAdmins
      : activeTab === "users"
        ? users.slice(0, 100)
        : filteredUsers.slice(0, 100);

  if (!isSuperAdmin) {
    return (
      <div className="orders-sneat-page super-admin-wallet-page flex min-h-[400px] items-center justify-center pb-20 md:pb-8">
        <div className="max-w-md rounded-xl border border-[#e6e9ef] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-extrabold text-[#233446]">Access Denied</h2>
          <p className="mt-2 text-sm text-[#697a8d]">Only Super Admins can access this page.</p>
        </div>
      </div>
    );
  }

  if (loadingUsers) {
    return (
      <div className="wallet-sneat-page wallet-topups-page user-management-page super-admin-wallet-page pb-20 md:pb-8">
        <div className="space-y-3">
          <Skeleton className="h-8 w-56" />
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

  const UserWalletCard = ({ userData, index = 0 }: { userData: UserWithWallet; index?: number }) => (
    <div
      className={cn("user-mgmt-card", !userData.is_approved && "is-pending")}
      style={{ animationDelay: `${Math.min(index, 10) * 0.05}s` }}
    >
      <div className="user-mgmt-card__glow" aria-hidden="true" />

      <div className="user-mgmt-card__header">
        <Avatar className="user-mgmt-avatar">
          <AvatarImage
            src={userData.avatar_url || undefined}
            alt={userData.full_name || userData.email}
          />
          <AvatarFallback
            className={cn(
              "text-sm font-extrabold text-white",
              userData.role === "super_admin"
                ? "bg-gradient-to-br from-[#f97316] to-[#ea580c]"
                : "bg-gradient-to-br from-[#f97316] to-[#fb923c]"
            )}
          >
            {(userData.full_name?.[0] || userData.email[0]).toUpperCase()}
          </AvatarFallback>
        </Avatar>

        <div className="user-mgmt-info min-w-0 flex-1">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <button
                type="button"
                onClick={() => navigate(`/user-transactions/${userData.id}`)}
                className="block w-full truncate text-left text-sm font-extrabold uppercase tracking-wide text-[#233446] transition-colors hover:text-[#f97316] sm:text-base"
              >
                {userData.full_name || userData.email.split("@")[0]}
              </button>
              <span className="truncate">{userData.email}</span>
            </div>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <button type="button" className="user-mgmt-menu-btn" aria-label="Wallet actions">
                  <MoreVertical className="h-5 w-5" />
                </button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <DropdownMenuItem onClick={() => navigate(`/user-transactions/${userData.id}`)}>
                  <History className="mr-2 h-4 w-4 text-blue-500" />
                  View History
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setSelectedUser(userData);
                    setWalletAction("fund");
                    setWalletDialogOpen(true);
                  }}
                >
                  <Plus className="mr-2 h-4 w-4 text-green-500" />
                  Fund Wallet
                </DropdownMenuItem>
                <DropdownMenuItem
                  onClick={() => {
                    setSelectedUser(userData);
                    setWalletAction("debit");
                    setWalletDialogOpen(true);
                  }}
                >
                  <Minus className="mr-2 h-4 w-4 text-destructive" />
                  Debit Wallet
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <div className="user-mgmt-badges">
            <span className="user-mgmt-role-badge">
              {userData.role === "super_admin" ? "Admin" : "User"}
            </span>
            <span className={cn("wallet-tx-badge", userData.is_approved ? "success" : "topup")}>
              {userData.is_approved ? (
                <>
                  <UserCheck className="h-3 w-3" />
                  Active
                </>
              ) : (
                <>
                  <Clock className="h-3 w-3" />
                  Pending
                </>
              )}
            </span>
          </div>
          {userData.parentName && (
            <span className="user-mgmt-joined">Parent admin: {userData.parentName}</span>
          )}
        </div>
      </div>

      <div className="user-mgmt-card__footer">
        <div className="user-mgmt-balance">
          <span>Balance</span>
          <strong>{formatGhs(Number(userData.wallet?.balance || 0))}</strong>
        </div>
        <div className="user-mgmt-card__quick-actions">
          <button
            type="button"
            className="user-mgmt-quick-btn"
            onClick={() => navigate(`/user-transactions/${userData.id}`)}
          >
            <History className="h-3.5 w-3.5" />
            History
          </button>
          <button
            type="button"
            className="user-mgmt-quick-btn"
            onClick={() => {
              setSelectedUser(userData);
              setWalletAction("fund");
              setWalletDialogOpen(true);
            }}
          >
            <Plus className="h-3.5 w-3.5" />
            Fund
          </button>
        </div>
      </div>
    </div>
  );

  const walletAmountValue = parseFloat(walletAmount || "0");
  const walletDelta = walletAction === "fund" ? walletAmountValue : -walletAmountValue;
  const currentBalance = Number(selectedUser?.wallet?.balance || 0);
  const projectedBalance = Number.isFinite(walletDelta) ? currentBalance + walletDelta : currentBalance;

  return (
    <div className="wallet-sneat-page wallet-topups-page user-management-page super-admin-wallet-page pb-20 md:pb-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="wallet-page-title min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f97316]/20 bg-[#f97316]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#f97316]">
            <Wallet className="h-3.5 w-3.5" />
            Wallet Admin
          </div>
          <p className="mt-2 text-sm text-[#697a8d]">View and manage all user wallet balances.</p>
        </div>
        <div className="user-mgmt-header-actions">
          <button
            type="button"
            className="inline-flex min-h-10 w-full items-center justify-center gap-2 rounded-lg border border-[#e6e9ef] bg-white px-4 text-sm font-extrabold text-[#566a7f] transition-colors hover:border-[#f97316] hover:text-[#f97316] sm:w-auto"
            onClick={() => {
              const currentMomo = momoSettings?.value as { number?: string; name?: string } | null;
              setMomoNumber(currentMomo?.number || "");
              setMomoName(currentMomo?.name || "");
              setMomoDialogOpen(true);
            }}
          >
            <Smartphone className="h-4 w-4" />
            MoMo Settings
          </button>
          <button
            type="button"
            className="user-mgmt-create-btn"
            onClick={handleExportWallets}
            disabled={isExporting}
          >
            {isExporting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <FileSpreadsheet className="h-4 w-4" />
            )}
            Export Balances
          </button>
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
                <span className="rounded-full bg-white/80 px-2 py-0.5 text-[10px] font-semibold text-[#697a8d]">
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

      <div className="sneat-line-tabs" role="tablist" aria-label="Wallet user groups">
        {tabItems.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={cn("sneat-line-tab", isActive && "is-active")}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon />
              {tab.label}
              <span className="sneat-line-tab-count">{tab.count}</span>
            </button>
          );
        })}
      </div>

      <div className="wallet-history-card">
        <div className="wallet-topups-toolbar">
          <div className="wallet-topups-search">
            <Search />
            <input
              type="search"
              placeholder="Search by name or email..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          {searchTerm.trim() && (
            <button type="button" className="wallet-topups-filter-btn" onClick={() => setSearchTerm("")}>
              Clear
            </button>
          )}
        </div>

        <div className="user-mgmt-list">
          {tabUsers.length === 0 ? (
            <div className="user-mgmt-empty">
              {activeTab === "super_admins" ? (
                <Shield className="h-12 w-12 text-[#697a8d]/30" />
              ) : (
                <Users className="h-12 w-12 text-[#697a8d]/30" />
              )}
              <p>
                {activeTab === "super_admins"
                  ? "No admins found"
                  : activeTab === "users"
                    ? "No users found"
                    : "No users match your search"}
              </p>
            </div>
          ) : (
            tabUsers.map((userData, index) => (
              <UserWalletCard key={userData.id} userData={userData} index={index} />
            ))
          )}
        </div>
      </div>

      {/* Wallet Dialog */}
      <Dialog open={walletDialogOpen} onOpenChange={setWalletDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {walletAction === "fund" ? (
                <ArrowDownLeft className="h-5 w-5 text-green-500" />
              ) : (
                <ArrowUpRight className="h-5 w-5 text-destructive" />
              )}
              {walletAction === "fund" ? "Fund Wallet" : "Debit Wallet"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-muted">
              <p className="text-sm text-muted-foreground">User</p>
              <p className="font-medium">{selectedUser?.full_name || selectedUser?.email}</p>
              <p className="text-sm text-muted-foreground mt-2">Current Balance</p>
              <p className="font-semibold text-lg">GH₵ {currentBalance.toLocaleString()}</p>
            </div>
            <div className="space-y-2">
              <Label>Amount (GH₵)</Label>
              <Input
                type="number"
                placeholder="0.00"
                value={walletAmount}
                onChange={(e) => setWalletAmount(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label>Reason</Label>
              <Select value={walletReason} onValueChange={setWalletReason}>
                <SelectTrigger>
                  <SelectValue placeholder="Select reason" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="deposit">Deposit</SelectItem>
                  <SelectItem value="refund">Refund</SelectItem>
                  <SelectItem value="bonus">Bonus</SelectItem>
                  <SelectItem value="correction">Correction</SelectItem>
                  <SelectItem value="fee">Fee</SelectItem>
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Note (optional)</Label>
              <Input
                placeholder="Add a note..."
                value={walletNote}
                onChange={(e) => setWalletNote(e.target.value)}
              />
            </div>
            <div className="p-4 rounded-lg bg-muted/50 border">
              <div className="flex justify-between items-center">
                <span className="text-sm text-muted-foreground">Projected Balance</span>
                <span className={cn(
                  "font-bold text-lg",
                  projectedBalance < 0 ? "text-destructive" : "text-green-500"
                )}>
                  GH₵ {projectedBalance.toLocaleString()}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Checkbox
                id="confirm-wallet"
                checked={walletConfirmed}
                onCheckedChange={(checked) => setWalletConfirmed(checked === true)}
              />
              <label htmlFor="confirm-wallet" className="text-sm">
                I confirm this wallet {walletAction} action
              </label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWalletDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={walletAction === "fund" ? "default" : "destructive"}
              onClick={handleWalletAction}
              disabled={walletMutation.isPending || !walletConfirmed}
            >
              {walletMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {walletAction === "fund" ? "Fund Wallet" : "Debit Wallet"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* 2FA Dialog */}
      <Dialog open={twoFactorOpen} onOpenChange={setTwoFactorOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Two-Factor Authentication</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Enter your 2FA code to proceed with this action.
            </p>
            <Input
              placeholder="Enter 6-digit code"
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value)}
              maxLength={6}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTwoFactorOpen(false)}>
              Cancel
            </Button>
            <Button onClick={verifyTwoFactor} disabled={twoFactorVerifying}>
              {twoFactorVerifying && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Verify
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* MoMo Settings Dialog */}
      <Dialog open={momoDialogOpen} onOpenChange={setMomoDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Smartphone className="h-5 w-5 text-primary" />
              Manual Topup MoMo Settings
            </DialogTitle>
            <CardDescription>
              Configure the MTN Mobile Money account for manual wallet topups
            </CardDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="momo-number">MoMo Number</Label>
              <Input
                id="momo-number"
                type="tel"
                placeholder="e.g. 0554303269"
                value={momoNumber}
                onChange={(e) => setMomoNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="momo-name">Account Name</Label>
              <Input
                id="momo-name"
                placeholder="e.g. John Doe"
                value={momoName}
                onChange={(e) => setMomoName(e.target.value)}
              />
            </div>
            <div className="bg-muted/50 rounded-lg p-3">
              <p className="text-xs text-muted-foreground">
                This account will be shown to users when they choose manual topup via Mobile Money.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMomoDialogOpen(false)}>
              Cancel
            </Button>
            <Button 
              onClick={() => momoMutation.mutate({ number: momoNumber, name: momoName })}
              disabled={!momoNumber || !momoName || momoMutation.isPending}
            >
              {momoMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Settings
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
