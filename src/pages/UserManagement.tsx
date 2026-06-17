import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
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
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/hooks/use-toast";
import { showErrorToast } from "@/lib/appToast";
import {
  Users,
  UserCheck,
  UserX,
  Wallet,
  MoreVertical,
  Eye,
  Ban,
  Trash2,
  Mail,
  Pencil,
  Receipt,
  History as HistoryIcon,
  KeyRound,
  Plus,
  Minus,
  Loader2,
  Search,
  AlertTriangle,
  ArrowUpRight,
  ChevronLeft,
  ChevronRight,
  ArrowDownLeft,
  Tag,
  Shield,
  Clock,
  Filter,
  Sparkles,
} from "lucide-react";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { sendWalletCreditSms, sendWalletDebitSms, sendUserApprovalSms, sendTierUpgradeSms } from "@/lib/sms";
import { sendWalletCreditEmail } from "@/lib/email";
import { PasswordStrengthIndicator } from "@/components/ui/password-strength-indicator";
import { ROLE_OPTIONS } from "@/lib/constants";
import { useAdminPricingTiers } from "@/hooks/useAdminPricingTiers";
import { CreateAdminDialog } from "@/components/admin/CreateAdminDialog";

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url?: string | null;
  phone_number?: string | null;
  business_name?: string | null;
  role: string;
  is_approved: boolean;
  created_at: string;
  parent_id: string | null;
  pricing_tier?: string | null;
}

interface WalletData {
  id: string;
  user_id: string;
  balance: number;
}

interface UserWithWallet extends Profile {
  wallet?: WalletData;
}

export default function UserManagement() {
  const { role, user } = useAuth();
  const { tiers: pricingTiers } = useAdminPricingTiers(role === "super_admin");
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [tierFilter, setTierFilter] = useState<string>("all");
  const [selectedUser, setSelectedUser] = useState<UserWithWallet | null>(null);
  const [walletDialogOpen, setWalletDialogOpen] = useState(false);
  const [walletAction, setWalletAction] = useState<"fund" | "debit">("fund");
  const [walletAmount, setWalletAmount] = useState("");
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [permanentDeleteDialogOpen, setPermanentDeleteDialogOpen] = useState(false);
  const [notifyDialogOpen, setNotifyDialogOpen] = useState(false);
  const [notifySubject, setNotifySubject] = useState("");
  const [notifyMessage, setNotifyMessage] = useState("");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [tierDialogOpen, setTierDialogOpen] = useState(false);
  const [selectedTier, setSelectedTier] = useState<string>("customer");
  const [roleDialogOpen, setRoleDialogOpen] = useState(false);
  const [selectedRole, setSelectedRole] = useState<string>("admin");
  const [passwordResetDialogOpen, setPasswordResetDialogOpen] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [createUserOpen, setCreateUserOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<"users" | "super_admins" | "pending">("users");

  // Pagination state
  const [adminPage, setAdminPage] = useState(1);
  const ITEMS_PER_PAGE = 25;

  const isSuperAdmin = role === "super_admin";

  // Fetch all admins (for Super Admin) with batching to bypass 1000 row limit
  const { data: admins, isLoading: loadingAdmins } = useQuery({
    queryKey: ["all-admins"],
    queryFn: async () => {
      const allAdmins: Profile[] = [];
      const batchSize = 1000;
      let offset = 0;
      let hasMore = true;

      while (hasMore) {
        const { data, error } = await supabase
          .from("profiles")
          .select("*")
          .eq("role", "admin")
          .order("created_at", { ascending: false })
          .range(offset, offset + batchSize - 1);

        if (error) throw error;

        if (data && data.length > 0) {
          allAdmins.push(...(data as Profile[]));
          offset += batchSize;
          hasMore = data.length === batchSize;
        } else {
          hasMore = false;
        }
      }

      return allAdmins;
    },
    enabled: isSuperAdmin,
  });

  // Fetch all super admins
  const { data: superAdmins, isLoading: loadingSuperAdmins } = useQuery({
    queryKey: ["all-super-admins"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .eq("role", "super_admin")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return (data || []) as Profile[];
    },
    enabled: isSuperAdmin,
  });

  // Fetch super-admin wallets
  const { data: superAdminWallets } = useQuery({
    queryKey: ["super-admin-wallets", superAdmins?.length],
    queryFn: async () => {
      const ids = superAdmins?.map((a) => a.id) || [];
      if (ids.length === 0) return [] as WalletData[];
      const { data, error } = await supabase.from("wallets").select("*").in("user_id", ids);
      if (error) throw error;
      return (data || []) as WalletData[];
    },
    enabled: !!superAdmins && superAdmins.length > 0,
  });

  const superAdminsWithWallets: UserWithWallet[] = (superAdmins || []).map((sa) => ({
    ...sa,
    wallet: superAdminWallets?.find((w) => w.user_id === sa.id),
  }));

  // Fetch admin wallets with batching to bypass 1000 row limit
  const { data: adminWallets } = useQuery({
    queryKey: ["admin-wallets", admins?.length],
    queryFn: async () => {
      const adminIds = admins?.map((a) => a.id) || [];
      if (adminIds.length === 0) return [];
      
      const allWallets: WalletData[] = [];
      const batchSize = 500; // Use smaller batch for IN queries
      
      // Batch the admin IDs and fetch wallets in chunks
      for (let i = 0; i < adminIds.length; i += batchSize) {
        const batchIds = adminIds.slice(i, i + batchSize);
        const { data, error } = await supabase
          .from("wallets")
          .select("*")
          .in("user_id", batchIds);
        
        if (error) throw error;
        if (data) {
          allWallets.push(...(data as WalletData[]));
        }
      }
      
      return allWallets;
    },
    enabled: !!admins && admins.length > 0,
  });

  // Fetch agent counts per admin with batching
  // Combine profiles with wallets
  const adminsWithWallets: UserWithWallet[] = (admins || []).map((admin) => ({
    ...admin,
    wallet: adminWallets?.find((w) => w.user_id === admin.id),
  }));

  // Approve/Revoke mutation
  const approveMutation = useMutation({
    mutationFn: async ({ id, is_approved, userData }: { id: string; is_approved: boolean; userData?: UserWithWallet }) => {
      const { error } = await supabase
        .from("profiles")
        .update({ is_approved })
        .eq("id", id);
      if (error) throw error;
      return { is_approved, userData };
    },
    onSuccess: async ({ is_approved, userData }) => {
      toast({
        title: is_approved ? "User approved" : "Approval revoked",
        description: is_approved
          ? "The user can now access the platform."
          : "The user's access has been revoked.",
      });
      
      // Send SMS notification on approval
      if (is_approved && userData?.phone_number) {
        try {
          await sendUserApprovalSms(
            userData.phone_number,
            userData.full_name || userData.email.split("@")[0],
            userData.role
          );
        } catch (err) {
          console.error("Failed to send approval SMS:", err);
        }
      }
      
      queryClient.invalidateQueries({ queryKey: ["all-admins"] });
      queryClient.invalidateQueries({ queryKey: ["agents-for-admin"] });
      queryClient.invalidateQueries({ queryKey: ["all-agents-super"] });
    },
    onError: (error) => {
      toast({
        title: "Error updating approval",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Approve All mutation
  const approveAllMutation = useMutation({
    mutationFn: async () => {
      const pendingAdmins = admins?.filter(a => !a.is_approved) || [];
      const allPending = [...pendingAdmins];
      const allPendingIds = allPending.map(u => u.id);
      
      if (allPendingIds.length === 0) {
        throw new Error("No pending users to approve");
      }

      const { error } = await supabase
        .from("profiles")
        .update({ is_approved: true })
        .in("id", allPendingIds);
      
      if (error) throw error;
      return allPending;
    },
    onSuccess: async (approvedUsers) => {
      toast({
        title: "All users approved",
        description: `${approvedUsers.length} user(s) have been approved and can now access the platform.`,
      });
      
      // Send SMS notifications to all approved users with phone numbers
      const usersWithPhone = approvedUsers.filter(u => u.phone_number);
      for (const userData of usersWithPhone) {
        try {
          await sendUserApprovalSms(
            userData.phone_number!,
            userData.full_name || userData.email.split("@")[0],
            userData.role
          );
        } catch (err) {
          console.error(`Failed to send approval SMS to ${userData.email}:`, err);
        }
      }
      
      queryClient.invalidateQueries({ queryKey: ["all-admins"] });
      queryClient.invalidateQueries({ queryKey: ["agents-for-admin"] });
      queryClient.invalidateQueries({ queryKey: ["all-agents-super"] });
    },
    onError: (error) => {
      toast({
        title: "Error approving users",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Wallet mutation
  const walletMutation = useMutation({
    mutationFn: async ({ userId, amount, action }: { userId: string; amount: number; action: "fund" | "debit" }) => {
      // Get current balance
      const { data: wallet, error: walletError } = await supabase
        .from("wallets")
        .select("balance")
        .eq("user_id", userId)
        .single();
      
      if (walletError) throw walletError;

      const currentBalance = Number(wallet.balance);
      const newBalance = action === "fund" 
        ? currentBalance + amount 
        : currentBalance - amount;

      if (newBalance < 0) {
        throw new Error("Insufficient balance for debit");
      }

      // Update wallet
      const { error: updateError } = await supabase
        .from("wallets")
        .update({ balance: newBalance })
        .eq("user_id", userId);

      if (updateError) throw updateError;

      // Create transaction record
      const { error: txError } = await supabase
        .from("transactions")
        .insert({
          user_id: userId,
          amount,
          type: action === "fund" ? "credit" : "debit",
          status: "completed",
          reference: `${action.toUpperCase()}_BY_SUPER_ADMIN_${Date.now()}`,
        });

      if (txError) throw txError;

      return { newBalance };
    },
    onSuccess: (result, { action, amount }) => {
      const userName = selectedUser?.full_name || "User";
      const newBalance = result?.newBalance ?? 0;
      
      toast({
        title: action === "fund" ? "Wallet funded" : "Wallet debited",
        description: `Successfully ${action === "fund" ? "added" : "removed"} GH₵ ${amount.toLocaleString()} ${action === "fund" ? "to" : "from"} wallet`,
      });

      // Send SMS notification if user has phone number
      if (selectedUser?.phone_number) {
        if (action === "fund") {
          sendWalletCreditSms(selectedUser.phone_number, userName, amount, newBalance);
        } else {
          sendWalletDebitSms(selectedUser.phone_number, userName, amount, newBalance);
        }
      }
      
      // Send email notification for credits
      if (selectedUser?.email && action === "fund") {
        sendWalletCreditEmail(
          selectedUser.email,
          userName,
          amount,
          newBalance,
          "Transfer from Super Admin",
          "Rexamart"
        );
      }

      setWalletDialogOpen(false);
      setWalletAmount("");
      setSelectedUser(null);
      queryClient.invalidateQueries({ queryKey: ["admin-wallets"] });
      queryClient.invalidateQueries({ queryKey: ["agent-wallets"] });
    },
    onError: (error) => {
      toast({
        title: "Wallet operation failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Delete user mutation (soft delete - just revoke access)
  const deleteMutation = useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await supabase
        .from("profiles")
        .update({ is_approved: false })
        .eq("id", userId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({
        title: "User access revoked",
        description: "The user has been banned from the platform.",
      });
      setDeleteDialogOpen(false);
      setSelectedUser(null);
      queryClient.invalidateQueries({ queryKey: ["all-admins"] });
      queryClient.invalidateQueries({ queryKey: ["agents-for-admin"] });
    },
    onError: (error) => {
      toast({
        title: "Error revoking access",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Permanent delete user mutation
  const permanentDeleteMutation = useMutation({
    mutationFn: async (userId: string) => {
      const { data, error } = await supabase.functions.invoke("delete-user", {
        body: { userId },
      });
      if (error) throw error;
      if (!data.success) throw new Error(data.error || "Failed to delete user");
      return data;
    },
    onSuccess: () => {
      toast({
        title: "User permanently deleted",
        description: "The user and all their data have been removed from the platform.",
      });
      setPermanentDeleteDialogOpen(false);
      setDeleteConfirmText("");
      setSelectedUser(null);
      queryClient.invalidateQueries({ queryKey: ["all-admins"] });
      queryClient.invalidateQueries({ queryKey: ["agents-for-admin"] });
    },
    onError: (error) => {
      toast({
        title: "Error deleting user",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Tier assignment mutation
  const tierMutation = useMutation({
    mutationFn: async ({ userId, tier }: { userId: string; tier: string }) => {
      const { error } = await supabase
        .from("profiles")
        .update({ pricing_tier: tier })
        .eq("id", userId);
      if (error) throw error;
      return { tier };
    },
    onSuccess: ({ tier }) => {
      const newTierLabel = pricingTiers.find((t) => t.value === tier)?.label || tier;
      const oldTierLabel =
        pricingTiers.find((t) => t.value === selectedUser?.pricing_tier)?.label ||
        selectedUser?.pricing_tier ||
        "Default";
      
      toast({ title: "Pricing tier updated", description: `Set to ${newTierLabel}` });
      
      // Send SMS notification for tier upgrade
      if (selectedUser?.phone_number) {
        sendTierUpgradeSms(
          selectedUser.phone_number,
          selectedUser.full_name || selectedUser.email.split("@")[0],
          oldTierLabel,
          newTierLabel
        );
      }
      
      setTierDialogOpen(false);
      setSelectedUser(null);
      queryClient.invalidateQueries({ queryKey: ["all-admins"] });
      queryClient.invalidateQueries({ queryKey: ["agents-for-admin"] });
      queryClient.invalidateQueries({ queryKey: ["all-agents-super"] });
    },
    onError: (error) => {
      toast({ title: "Error updating tier", description: error.message, variant: "destructive" });
    },
  });

  // Role promotion mutation
  const roleMutation = useMutation({
    mutationFn: async ({ userId, newRole }: { userId: string; newRole: "admin" | "agent" | "super_admin" }) => {
      // Update profile role
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ role: newRole })
        .eq("id", userId);
      if (profileError) throw profileError;

      // Update user_roles table
      const { error: roleError } = await supabase
        .from("user_roles")
        .update({ role: newRole })
        .eq("user_id", userId);
      if (roleError) throw roleError;
    },
    onSuccess: () => {
      toast({ title: "Role updated successfully" });
      setRoleDialogOpen(false);
      setSelectedUser(null);
      queryClient.invalidateQueries({ queryKey: ["all-admins"] });
      queryClient.invalidateQueries({ queryKey: ["agents-for-admin"] });
    },
    onError: (error) => {
      toast({ title: "Error updating role", description: error.message, variant: "destructive" });
    },
  });

  const passwordResetMutation = useMutation({
    mutationFn: async (email: string) => {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth?mode=reset`,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Reset email sent" });
      setPasswordResetDialogOpen(false);
      setSelectedUser(null);
    },
    onError: (error) => {
      toast({ title: "Failed to send reset email", description: error.message, variant: "destructive" });
    },
  });

  const setPasswordMutation = useMutation({
    mutationFn: async ({ userId, password }: { userId: string; password: string }) => {
      const { data, error } = await supabase.functions.invoke("set-user-password", {
        body: { userId, newPassword: password },
      });
      if (error) throw error;
      if (!data.success) throw new Error(data.error || "Failed to set password");
      return data;
    },
    onSuccess: () => {
      toast({ title: "Password updated", description: "The user's password has been changed successfully." });
      setPasswordResetDialogOpen(false);
      setNewPassword("");
      setConfirmPassword("");
      setSelectedUser(null);
    },
    onError: (error) => {
      toast({ title: "Failed to set password", description: error.message, variant: "destructive" });
    },
  });

  const handleWalletAction = () => {
    if (!selectedUser || !walletAmount) return;
    const amount = parseFloat(walletAmount);
    if (isNaN(amount) || amount <= 0) {
      toast({ title: "Enter a valid amount", variant: "destructive" });
      return;
    }
    walletMutation.mutate({
      userId: selectedUser.id,
      amount,
      action: walletAction,
    });
  };

  const handleTierAssign = () => {
    if (!selectedUser) return;
    tierMutation.mutate({ userId: selectedUser.id, tier: selectedTier });
  };

  const handleRoleChange = () => {
    if (!selectedUser) return;
    roleMutation.mutate({ userId: selectedUser.id, newRole: selectedRole as "admin" | "super_admin" });
  };

  const getTierBadge = (tier: string | null) => {
    const tierConfig =
      pricingTiers.find((t) => t.value === tier) ||
      pricingTiers.find((t) => t.value === "customer") ||
      pricingTiers[pricingTiers.length - 1];
    return <Badge className={cn("font-medium", tierConfig.color)}>{tierConfig.label}</Badge>;
  };

  const searchLower = searchTerm.toLowerCase();

  const matchesSearch = (u: UserWithWallet) =>
    u.email.toLowerCase().includes(searchLower) ||
    u.full_name?.toLowerCase().includes(searchLower) ||
    u.phone_number?.toLowerCase().includes(searchLower) ||
    u.business_name?.toLowerCase().includes(searchLower);

  const matchesTier = (u: UserWithWallet) =>
    tierFilter === "all" || (u.pricing_tier || "customer") === tierFilter;

  const filteredAdmins = adminsWithWallets.filter(
    (admin) => matchesSearch(admin) && matchesTier(admin) && (roleFilter === "all" || roleFilter === "admin")
  );

  const totalAdminPages = Math.ceil(filteredAdmins.length / ITEMS_PER_PAGE);
  const paginatedAdmins = filteredAdmins.slice((adminPage - 1) * ITEMS_PER_PAGE, adminPage * ITEMS_PER_PAGE);

  const pendingCount = admins?.filter((a) => !a.is_approved).length || 0;
  const approvedCount = admins?.filter((a) => a.is_approved).length || 0;
  const totalWalletBalance = adminsWithWallets.reduce(
    (sum, user) => sum + Number(user.wallet?.balance || 0),
    0
  );

  const statCards = [
    {
      label: "Total Users",
      value: String(admins?.length || 0),
      icon: Users,
      cardClass: "border-[#f97316]/20 from-[#fff7ed] to-white",
      accentClass: "bg-[#f97316]",
    },
    {
      label: "Pending Approval",
      value: String(pendingCount),
      icon: UserX,
      cardClass: "border-amber-200 from-amber-50 to-white",
      accentClass: "bg-amber-500",
    },
    {
      label: "Active Users",
      value: String(approvedCount),
      icon: UserCheck,
      cardClass: "border-emerald-200 from-emerald-50 to-white",
      accentClass: "bg-emerald-500",
    },
    {
      label: "Total Balance",
      value: `GHS ${totalWalletBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      icon: Wallet,
      cardClass: "border-slate-200 from-slate-50 to-white",
      accentClass: "bg-slate-500",
    },
  ];

  const tabItems = [
    {
      id: "users" as const,
      label: "All Users",
      description: "Merchants & admins",
      icon: Users,
      count: admins?.length || 0,
    },
    {
      id: "super_admins" as const,
      label: "Admins",
      description: "Platform staff",
      icon: Shield,
      count: superAdmins?.length || 0,
    },
    {
      id: "pending" as const,
      label: "Pending",
      description: "Awaiting approval",
      icon: Clock,
      count: pendingCount,
    },
  ];

  const isTabLoading =
    activeTab === "super_admins" ? loadingSuperAdmins : loadingAdmins;

  const tabUsers = useMemo(() => {
    if (activeTab === "super_admins") {
      return superAdminsWithWallets.filter(matchesSearch);
    }
    if (activeTab === "pending") {
      return filteredAdmins.filter((user) => !user.is_approved);
    }
    return paginatedAdmins;
  }, [activeTab, superAdminsWithWallets, filteredAdmins, paginatedAdmins, searchTerm, tierFilter, roleFilter]);

  // Reset page when search changes
  const resetPages = () => {
    setAdminPage(1);
  };

  const handleSearchChange = (value: string) => {
    setSearchTerm(value);
    resetPages();
  };

  // Pagination component
  const PaginationControls = ({ 
    currentPage, 
    totalPages, 
    totalItems,
    onPageChange 
  }: { 
    currentPage: number; 
    totalPages: number;
    totalItems: number;
    onPageChange: (page: number) => void;
  }) => {
    if (totalPages <= 1) return null;
    
    const startItem = (currentPage - 1) * ITEMS_PER_PAGE + 1;
    const endItem = Math.min(currentPage * ITEMS_PER_PAGE, totalItems);
    
    return (
      <div className="user-mgmt-pagination col-span-full">
        <p>
          Showing <strong>{startItem}</strong> to <strong>{endItem}</strong> of{" "}
          <strong>{totalItems}</strong> users
        </p>
        <div className="user-mgmt-pagination-actions">
          <button
            type="button"
            className="user-mgmt-page-btn"
            onClick={() => onPageChange(currentPage - 1)}
            disabled={currentPage === 1}
          >
            <ChevronLeft className="h-4 w-4" />
            Previous
          </button>
          <div className="user-mgmt-page-numbers">
            {Array.from({ length: Math.min(totalPages, 5) }, (_, i) => {
              let pageNum: number;
              if (totalPages <= 5) {
                pageNum = i + 1;
              } else if (currentPage <= 3) {
                pageNum = i + 1;
              } else if (currentPage >= totalPages - 2) {
                pageNum = totalPages - 4 + i;
              } else {
                pageNum = currentPage - 2 + i;
              }
              return (
                <button
                  key={pageNum}
                  type="button"
                  className={cn("user-mgmt-page-num", currentPage === pageNum && "is-active")}
                  onClick={() => onPageChange(pageNum)}
                >
                  {pageNum}
                </button>
              );
            })}
          </div>
          <button
            type="button"
            className="user-mgmt-page-btn"
            onClick={() => onPageChange(currentPage + 1)}
            disabled={currentPage === totalPages}
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    );
  };

  if (!isSuperAdmin) {
    return (
      <div className="wallet-sneat-page user-management-page flex min-h-[400px] items-center justify-center">
        <div className="wallet-history-card max-w-md p-8 text-center">
          <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-red-500" />
          <h2 className="text-xl font-extrabold text-[#233446]">Access Denied</h2>
          <p className="mt-2 text-sm text-[#697a8d]">Only Super Admins can access user management.</p>
        </div>
      </div>
    );
  }

  const getStatusBadge = (isApproved: boolean) =>
    isApproved ? (
      <span className="wallet-tx-badge success">
        <UserCheck className="h-3 w-3" />
        Active
      </span>
    ) : (
      <span className="wallet-tx-badge topup">
        <Clock className="h-3 w-3" />
        Pending
      </span>
    );

  const UserCard = ({ userData, index = 0 }: { userData: UserWithWallet; index?: number }) => {
    const balance = Number(userData.wallet?.balance || 0);
    return (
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
            <AvatarFallback className="bg-gradient-to-br from-[#f97316] to-[#ea580c] text-sm font-extrabold text-white">
              {(userData.full_name?.[0] || userData.email[0]).toUpperCase()}
            </AvatarFallback>
          </Avatar>

          <div className="user-mgmt-info min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <strong className="truncate">{userData.full_name || userData.email.split("@")[0]}</strong>
                <span className="truncate">{userData.email}</span>
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className="user-mgmt-menu-btn" aria-label="User actions">
                    <MoreVertical className="h-5 w-5" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-48">
                  <DropdownMenuItem onClick={() => navigate(`/user-management/${userData.id}/profile`)}>
                    <Pencil className="h-4 w-4 mr-2" />
                    Edit Profile
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate(`/user-management/${userData.id}/orders`)}>
                    <Receipt className="h-4 w-4 mr-2" />
                    View Orders
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => navigate(`/user-management/${userData.id}/wallet`)}>
                    <HistoryIcon className="h-4 w-4 mr-2" />
                    Wallet History
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedUser(userData);
                      setPasswordResetDialogOpen(true);
                    }}
                  >
                    <KeyRound className="h-4 w-4 mr-2" />
                    Reset Password
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedUser(userData);
                      setWalletAction("fund");
                      setWalletDialogOpen(true);
                    }}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Fund Wallet
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedUser(userData);
                      setWalletAction("debit");
                      setWalletDialogOpen(true);
                    }}
                  >
                    <Minus className="h-4 w-4 mr-2" />
                    Debit Wallet
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedUser(userData);
                      const defaultTier =
                        pricingTiers.find((t) => t.value === "customer") || pricingTiers[pricingTiers.length - 1];
                      setSelectedTier(userData.pricing_tier || defaultTier.value);
                      setTierDialogOpen(true);
                    }}
                  >
                    <Tag className="h-4 w-4 mr-2" />
                    Assign Tier
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedUser(userData);
                      setSelectedRole(userData.role || "admin");
                      setRoleDialogOpen(true);
                    }}
                  >
                    <Shield className="h-4 w-4 mr-2" />
                    Change Role
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  {userData.is_approved ? (
                    <DropdownMenuItem
                      className="text-warning"
                      onClick={() => approveMutation.mutate({ id: userData.id, is_approved: false, userData })}
                    >
                      <Ban className="h-4 w-4 mr-2" />
                      Suspend User
                    </DropdownMenuItem>
                  ) : (
                    <DropdownMenuItem
                      className="text-success"
                      onClick={() => approveMutation.mutate({ id: userData.id, is_approved: true, userData })}
                    >
                      <UserCheck className="h-4 w-4 mr-2" />
                      Approve User
                    </DropdownMenuItem>
                  )}
                  <DropdownMenuItem
                    onClick={() => {
                      setSelectedUser(userData);
                      setNotifyDialogOpen(true);
                    }}
                  >
                    <Mail className="h-4 w-4 mr-2" />
                    Send Notification
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-warning"
                    onClick={() => {
                      setSelectedUser(userData);
                      setDeleteDialogOpen(true);
                    }}
                  >
                    <Ban className="h-4 w-4 mr-2" />
                    Ban User
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="text-destructive"
                    onClick={() => {
                      setSelectedUser(userData);
                      setDeleteConfirmText("");
                      setPermanentDeleteDialogOpen(true);
                    }}
                  >
                    <Trash2 className="h-4 w-4 mr-2" />
                    Delete User
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>

            <div className="user-mgmt-badges">
              <span className="user-mgmt-role-badge">
                {userData.role === "admin" ? "User" : userData.role.replace("_", " ")}
              </span>
              {getStatusBadge(userData.is_approved)}
              {getTierBadge(userData.pricing_tier)}
            </div>
            <span className="user-mgmt-joined">
              Joined {new Date(userData.created_at).toLocaleDateString()}
            </span>
          </div>
        </div>

        <div className="user-mgmt-card__footer">
          <div className="user-mgmt-balance">
            <span>Balance</span>
            <strong>
              GHS {balance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
            </strong>
          </div>
          <div className="user-mgmt-card__quick-actions">
            <button
              type="button"
              className="user-mgmt-quick-btn"
              onClick={() => navigate(`/user-management/${userData.id}/wallet`)}
            >
              <Wallet className="h-3.5 w-3.5" />
              Wallet
            </button>
            {!userData.is_approved && (
              <button
                type="button"
                className="user-mgmt-quick-btn user-mgmt-quick-btn--approve"
                onClick={() => approveMutation.mutate({ id: userData.id, is_approved: true, userData })}
              >
                <UserCheck className="h-3.5 w-3.5" />
                Approve
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="wallet-sneat-page wallet-topups-page user-management-page pb-20 md:pb-8">
      <section className="user-mgmt-hero">
        <div className="user-mgmt-hero__backdrop" aria-hidden="true">
          <div className="user-mgmt-hero__gradient" />
          <span className="user-mgmt-hero__glow user-mgmt-hero__glow--a" />
          <span className="user-mgmt-hero__glow user-mgmt-hero__glow--b" />
        </div>
        <div className="user-mgmt-hero__content">
          <div className="user-mgmt-hero__main">
            <div className="user-mgmt-hero__badge">
              <Sparkles className="h-3.5 w-3.5" />
              Admin control
            </div>
            <h1>User Management</h1>
            <p>Approve accounts, assign tiers, and manage wallets across your platform.</p>
            <div className="user-mgmt-hero__actions">
              {pendingCount > 0 && (
                <span className="user-mgmt-hero__pending-pill">
                  <Clock className="h-3.5 w-3.5" />
                  {pendingCount} pending
                </span>
              )}
              {pendingCount > 0 && (
                <button
                  type="button"
                  className="user-mgmt-hero__approve-btn"
                  onClick={() => approveAllMutation.mutate()}
                  disabled={approveAllMutation.isPending}
                >
                  {approveAllMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <UserCheck className="h-4 w-4" />
                  )}
                  Approve all
                </button>
              )}
              {isSuperAdmin && (
                <button
                  type="button"
                  className="user-mgmt-hero__create-btn"
                  onClick={() => setCreateUserOpen(true)}
                >
                  <Plus className="h-4 w-4" />
                  Create user
                </button>
              )}
            </div>
          </div>
          <div className="user-mgmt-hero__stats">
            <div>
              <span>Total users</span>
              <strong>{admins?.length || 0}</strong>
            </div>
            <div>
              <span>Active</span>
              <strong className="text-[#bbf7d0]">{approvedCount}</strong>
            </div>
            <div>
              <span>Total balance</span>
              <strong>
                GHS {totalWalletBalance.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </strong>
            </div>
          </div>
        </div>
      </section>

      <CreateAdminDialog open={createUserOpen} onOpenChange={setCreateUserOpen} />

      <div className="wallet-topups-stat-grid user-mgmt-stat-grid">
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
              </div>
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
            </div>
          );
        })}
      </div>

      <div className="user-mgmt-panel">
        <div className="sneat-line-tabs user-mgmt-tabs" role="tablist" aria-label="User groups">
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
                onClick={() => {
                  setActiveTab(tab.id);
                  resetPages();
                }}
              >
                <Icon />
                <span className="user-mgmt-tab-label">
                  <span>{tab.label}</span>
                  <small>{tab.description}</small>
                </span>
                <span
                  className={cn(
                    "sneat-line-tab-count",
                    tab.id === "pending" && tab.count > 0 && !isActive && "is-pending",
                  )}
                >
                  {tab.count}
                </span>
              </button>
            );
          })}
        </div>

        <div className="user-mgmt-panel__body">
        {activeTab === "pending" && pendingCount > 0 && (
          <div className="wallet-topups-alert user-mgmt-pending-alert">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <strong>{pendingCount} user{pendingCount === 1 ? "" : "s"} awaiting approval</strong>
              Review each account and approve or suspend from the actions menu.
            </div>
          </div>
        )}

        <div className="wallet-topups-toolbar user-mgmt-toolbar">
          <div className="wallet-topups-search">
            <Search />
            <input
              type="search"
              placeholder="Search by name, email, phone..."
              value={searchTerm}
              onChange={(e) => handleSearchChange(e.target.value)}
            />
          </div>
          <div className="wallet-topups-filter-row">
            {activeTab === "users" && (
              <Select value={tierFilter} onValueChange={(v) => { setTierFilter(v); resetPages(); }}>
                <SelectTrigger className="wallet-topups-filter-btn h-11 w-full min-w-[140px] border-[#e6e9ef] font-bold sm:w-[160px]">
                  <Filter className="h-4 w-4" />
                  <SelectValue placeholder="All Tiers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Tiers</SelectItem>
                  {pricingTiers.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        <div className="user-mgmt-list">
          {isTabLoading ? (
            <div className="user-mgmt-empty">
              <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
            </div>
          ) : tabUsers.length === 0 ? (
            <div className="user-mgmt-empty">
              {activeTab === "super_admins" ? (
                <Shield className="h-12 w-12 text-[#697a8d]/30" />
              ) : activeTab === "pending" ? (
                <UserCheck className="h-12 w-12 text-[#697a8d]/30" />
              ) : (
                <Users className="h-12 w-12 text-[#697a8d]/30" />
              )}
              <p>
                {activeTab === "super_admins"
                  ? "No super admins found"
                  : activeTab === "pending"
                    ? "No pending approvals"
                    : "No users found"}
              </p>
            </div>
          ) : (
            <>
              {tabUsers.map((userData, index) => (
                <UserCard key={userData.id} userData={userData} index={index} />
              ))}
              {activeTab === "users" && (
                <PaginationControls
                  currentPage={adminPage}
                  totalPages={totalAdminPages}
                  totalItems={filteredAdmins.length}
                  onPageChange={setAdminPage}
                />
              )}
            </>
          )}
        </div>
        </div>
      </div>

      {/* Wallet Dialog */}
      <Dialog open={walletDialogOpen} onOpenChange={setWalletDialogOpen}>
        <DialogContent className="glass max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              {walletAction === "fund" ? (
                <ArrowDownLeft className="h-5 w-5 text-success" />
              ) : (
                <ArrowUpRight className="h-5 w-5 text-destructive" />
              )}
              {walletAction === "fund" ? "Fund Wallet" : "Debit Wallet"}
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-muted/50">
              <p className="text-sm text-muted-foreground">User</p>
              <p className="font-medium">{selectedUser?.full_name || selectedUser?.email}</p>
              <p className="text-sm text-muted-foreground mt-2">Current Balance</p>
              <p className="font-semibold text-lg">GH₵ {Number(selectedUser?.wallet?.balance || 0).toLocaleString()}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="amount">Amount (GH₵)</Label>
              <Input
                id="amount"
                type="number"
                placeholder="0.00"
                value={walletAmount}
                onChange={(e) => setWalletAmount(e.target.value)}
                className="text-lg h-12"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setWalletDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant={walletAction === "fund" ? "default" : "destructive"}
              onClick={handleWalletAction}
              disabled={walletMutation.isPending}
            >
              {walletMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : walletAction === "fund" ? (
                "Fund Wallet"
              ) : (
                "Debit Wallet"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete/Ban Dialog */}
      <Dialog open={deleteDialogOpen} onOpenChange={setDeleteDialogOpen}>
        <DialogContent className="glass max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Ban className="h-5 w-5" />
              Ban User
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="text-muted-foreground">
              Are you sure you want to ban <strong>{selectedUser?.full_name || selectedUser?.email}</strong>? 
              They will lose access to the platform.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => selectedUser && deleteMutation.mutate(selectedUser.id)}
              disabled={deleteMutation.isPending}
            >
              {deleteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Ban User"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Permanent Delete Dialog */}
      <Dialog open={permanentDeleteDialogOpen} onOpenChange={(open) => {
        setPermanentDeleteDialogOpen(open);
        if (!open) setDeleteConfirmText("");
      }}>
        <DialogContent className="glass max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-destructive">
              <Trash2 className="h-5 w-5" />
              Permanently Delete User
            </DialogTitle>
          </DialogHeader>
          <div className="py-4 space-y-4">
            <div className="p-4 rounded-lg bg-destructive/10 border border-destructive/20">
              <div className="flex items-start gap-3">
                <AlertTriangle className="h-5 w-5 text-destructive shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-medium text-destructive">This action cannot be undone!</p>
                  <p className="text-sm text-muted-foreground">
                    This will permanently delete <strong>{selectedUser?.full_name || selectedUser?.email}</strong> and all their associated data including:
                  </p>
                  <ul className="text-sm text-muted-foreground list-disc ml-4 mt-2 space-y-1">
                    <li>User profile and credentials</li>
                    <li>Wallet and balance</li>
                    <li>All transaction history</li>
                    <li>Notifications and settings</li>
                  </ul>
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor="confirm-delete">Type "DELETE" to confirm</Label>
              <Input
                id="confirm-delete"
                placeholder="Type DELETE"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                className="uppercase"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setPermanentDeleteDialogOpen(false);
              setDeleteConfirmText("");
            }}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              onClick={() => selectedUser && permanentDeleteMutation.mutate(selectedUser.id)}
              disabled={permanentDeleteMutation.isPending || deleteConfirmText.toUpperCase() !== "DELETE"}
            >
              {permanentDeleteMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Trash2 className="h-4 w-4 mr-2" />
              )}
              Delete Permanently
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Notify Dialog */}
      <Dialog open={notifyDialogOpen} onOpenChange={setNotifyDialogOpen}>
        <DialogContent className="glass max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5 text-primary" />
              Send Email Notification
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-muted/50">
              <p className="text-sm text-muted-foreground">To</p>
              <p className="font-medium">{selectedUser?.full_name || selectedUser?.email}</p>
              <p className="text-sm text-muted-foreground">{selectedUser?.email}</p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="subject">Subject</Label>
              <Input
                id="subject"
                placeholder="Enter email subject..."
                value={notifySubject}
                onChange={(e) => setNotifySubject(e.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="message">Message</Label>
              <textarea
                id="message"
                placeholder="Enter your message..."
                value={notifyMessage}
                onChange={(e) => setNotifyMessage(e.target.value)}
                className="w-full min-h-[120px] rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setNotifyDialogOpen(false);
              setNotifySubject("");
              setNotifyMessage("");
            }}>
              Cancel
            </Button>
            <Button
              onClick={async () => {
                if (!selectedUser || !notifySubject || !notifyMessage) {
                  toast({ title: "Please fill all fields", variant: "destructive" });
                  return;
                }
                setSendingEmail(true);
                try {
                  const { data, error } = await supabase.functions.invoke("send-notification", {
                    body: {
                      to: selectedUser.email,
                      subject: notifySubject,
                      message: notifyMessage,
                      userName: selectedUser.full_name,
                    },
                  });
                  if (error) throw error;
                  if (!data.success) throw new Error(data.error || "Failed to send email");
                  toast({ title: "Email sent successfully", description: `Notification sent to ${selectedUser.email}` });
                  setNotifyDialogOpen(false);
                  setNotifySubject("");
                  setNotifyMessage("");
                } catch (error: any) {
                  console.error("Email error:", error);
                  toast({ title: "Failed to send email", description: error.message, variant: "destructive" });
                } finally {
                  setSendingEmail(false);
                }
              }}
              disabled={sendingEmail || !notifySubject || !notifyMessage}
            >
              {sendingEmail ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Mail className="h-4 w-4 mr-2" />}
              Send Email
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Password Reset Dialog */}
      <Dialog open={passwordResetDialogOpen} onOpenChange={(open) => {
        setPasswordResetDialogOpen(open);
        if (!open) {
          setNewPassword("");
          setConfirmPassword("");
        }
      }}>
        <DialogContent className="glass max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-primary" />
              Reset Password
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg bg-muted/50 p-4">
              <p className="text-sm text-muted-foreground">User</p>
              <p className="font-medium">{selectedUser?.full_name || selectedUser?.email}</p>
              <p className="text-xs text-muted-foreground">{selectedUser?.email}</p>
            </div>

            <Tabs defaultValue="set-password" className="w-full">
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="set-password">Set New Password</TabsTrigger>
                <TabsTrigger value="send-email">Send Reset Email</TabsTrigger>
              </TabsList>
              
              <TabsContent value="set-password" className="space-y-4 mt-4">
                <div className="space-y-2">
                  <Label htmlFor="new-password">New Password</Label>
                  <Input
                    id="new-password"
                    type="password"
                    placeholder="Enter new password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                  />
                  <PasswordStrengthIndicator password={newPassword} showRequirements />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="confirm-password">Confirm Password</Label>
                  <Input
                    id="confirm-password"
                    type="password"
                    placeholder="Confirm new password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                  />
                </div>
                {newPassword && confirmPassword && newPassword !== confirmPassword && (
                  <p className="text-sm text-destructive">Passwords do not match</p>
                )}
                <Button
                  className="w-full"
                  onClick={() => selectedUser && setPasswordMutation.mutate({ 
                    userId: selectedUser.id, 
                    password: newPassword 
                  })}
                  disabled={
                    setPasswordMutation.isPending || 
                    !newPassword || 
                    !confirmPassword || 
                    newPassword !== confirmPassword ||
                    newPassword.length < 8 ||
                    !/[A-Z]/.test(newPassword) ||
                    !/[a-z]/.test(newPassword) ||
                    !/[0-9]/.test(newPassword)
                  }
                >
                  {setPasswordMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <KeyRound className="h-4 w-4 mr-2" />
                  )}
                  Set New Password
                </Button>
                <p className="text-xs text-muted-foreground text-center">
                  This will force the user to log out and use the new password.
                </p>
              </TabsContent>

              <TabsContent value="send-email" className="space-y-4 mt-4">
                <p className="text-sm text-muted-foreground">
                  This will send a password reset link to the user's email address. 
                  They will be able to set their own new password.
                </p>
                <Button
                  className="w-full"
                  variant="outline"
                  onClick={() => selectedUser && passwordResetMutation.mutate(selectedUser.email)}
                  disabled={passwordResetMutation.isPending}
                >
                  {passwordResetMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <Mail className="h-4 w-4 mr-2" />
                  )}
                  Send Reset Email
                </Button>
              </TabsContent>
            </Tabs>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => {
              setPasswordResetDialogOpen(false);
              setNewPassword("");
              setConfirmPassword("");
            }}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Tier Assignment Dialog */}
      <Dialog open={tierDialogOpen} onOpenChange={setTierDialogOpen}>
        <DialogContent className="glass max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tag className="h-5 w-5 text-primary" />
              Assign Pricing Tier
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-muted/50">
              <p className="text-sm text-muted-foreground">User</p>
              <p className="font-medium">{selectedUser?.full_name || selectedUser?.email}</p>
            </div>
            <div className="space-y-2">
              <Label>Pricing Tier</Label>
              <Select value={selectedTier} onValueChange={setSelectedTier}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {pricingTiers.map((t) => (
                    <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Pricing tiers determine the cost of data plans for this user.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setTierDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleTierAssign} disabled={tierMutation.isPending}>
              {tierMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update Tier"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Role Change Dialog */}
      <Dialog open={roleDialogOpen} onOpenChange={setRoleDialogOpen}>
        <DialogContent className="glass max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              Change User Role
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 rounded-lg bg-muted/50">
              <p className="text-sm text-muted-foreground">User</p>
              <p className="font-medium">{selectedUser?.full_name || selectedUser?.email}</p>
              <p className="text-xs text-muted-foreground mt-1">Current role: {selectedUser?.role}</p>
            </div>
            <div className="space-y-2">
              <Label>New Role</Label>
              <Select value={selectedRole} onValueChange={setSelectedRole}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {ROLE_OPTIONS.map((r) => (
                    <SelectItem key={r.value} value={r.value}>
                      <div className="flex items-center gap-2">
                        <Badge className={cn("font-medium", r.color)}>{r.label}</Badge>
                      </div>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                ⚠️ Changing roles will affect the user's permissions and access level.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setRoleDialogOpen(false)}>Cancel</Button>
            <Button onClick={handleRoleChange} disabled={roleMutation.isPending}>
              {roleMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Update Role"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

    </div>
  );
}
