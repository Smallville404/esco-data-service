import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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
  UserCheck,
  UserX,
  Wallet,
  MoreVertical,
  Eye,
  Ban,
  Trash2,
  Mail,
  Plus,
  Minus,
  Loader2,
  Search,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownLeft,
  Shield,
  KeyRound,
  Download,
  FileSpreadsheet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import * as XLSX from "xlsx";

interface Profile {
  id: string;
  email: string;
  full_name: string | null;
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

interface AgentWithWallet extends Profile {
  wallet?: WalletData;
  parentName?: string;
}

// Excel export columns configuration
const EXPORT_COLUMNS = [
  { key: "id", label: "Order ID", default: true },
  { key: "created_at", label: "Date", default: true },
  { key: "user_email", label: "User Email", default: true },
  { key: "user_name", label: "User Name", default: true },
  { key: "phone_number", label: "Phone Number", default: true },
  { key: "type", label: "Type", default: true },
  { key: "amount", label: "Amount", default: true },
  { key: "status", label: "Status", default: true },
  { key: "reference", label: "Reference", default: false },
  { key: "plan_size", label: "Plan Size (GB)", default: false },
  { key: "network", label: "Network", default: false },
  { key: "commission", label: "Commission", default: false },
];

const NOTIFICATION_TEMPLATES = [
  {
    value: "custom",
    label: "Custom Message",
    subject: "",
    message: "",
  },
  {
    value: "maintenance",
    label: "Scheduled Maintenance",
    subject: "Scheduled Maintenance Notice",
    message: "We will perform scheduled maintenance on [DATE/TIME]. Expect brief downtime.",
  },
  {
    value: "policy",
    label: "Policy Update",
    subject: "Important Policy Update",
    message: "We’ve updated our policies. Please review the latest changes in your dashboard.",
  },
  {
    value: "security",
    label: "Security Notice",
    subject: "Security Notice",
    message: "We detected a sign-in from a new device. If this wasn’t you, reset your password immediately.",
  },
];

export default function SuperAdminTools() {
  const { role, user } = useAuth();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedUser, setSelectedUser] = useState<AgentWithWallet | null>(null);
  const [viewAgentsFor, setViewAgentsFor] = useState<string | null>(null);
  const [walletDialogOpen, setWalletDialogOpen] = useState(false);
  const [walletAction, setWalletAction] = useState<"fund" | "debit">("fund");
  const [walletAmount, setWalletAmount] = useState("");
  const [walletReason, setWalletReason] = useState("");
  const [walletNote, setWalletNote] = useState("");
  const [walletConfirmed, setWalletConfirmed] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [notifyDialogOpen, setNotifyDialogOpen] = useState(false);
  const [notifySubject, setNotifySubject] = useState("");
  const [notifyMessage, setNotifyMessage] = useState("");
  const [notifyTemplate, setNotifyTemplate] = useState("custom");
  const [sendingEmail, setSendingEmail] = useState(false);
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorVerifying, setTwoFactorVerifying] = useState(false);
  const [pendingAction, setPendingAction] = useState<null | (() => Promise<void>)>(null);
  
  // Super admin specific states
  const [promoteDialogOpen, setPromoteDialogOpen] = useState(false);
  const [resetPasswordDialogOpen, setResetPasswordDialogOpen] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [exportDialogOpen, setExportDialogOpen] = useState(false);
  const [selectedColumns, setSelectedColumns] = useState<string[]>(
    EXPORT_COLUMNS.filter((c) => c.default).map((c) => c.key)
  );
  const [exportType, setExportType] = useState<"orders" | "afa">("orders");
  const [isExporting, setIsExporting] = useState(false);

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

  // Fetch all users (for Super Admin)
  const { data: allUsers, isLoading: loadingUsers } = useQuery({
    queryKey: ["all-users-admin"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as Profile[];
    },
    enabled: isSuperAdmin,
  });

  // Fetch all wallets
  const { data: allWallets } = useQuery({
    queryKey: ["all-wallets"],
    queryFn: async () => {
      const { data, error } = await supabase.from("wallets").select("*");
      if (error) throw error;
      return data as WalletData[];
    },
    enabled: isSuperAdmin,
  });

  // Create a lookup map for admin names
  const adminNameMap: Record<string, string> = {};
  (allUsers || []).forEach((u) => {
    if (u.role === "admin" || u.role === "super_admin") {
      adminNameMap[u.id] = u.full_name || u.email.split("@")[0];
    }
  });

  // Combine profiles with wallets and parent names
  const usersWithWallets: AgentWithWallet[] = (allUsers || []).map((user) => ({
    ...user,
    wallet: allWallets?.find((w) => w.user_id === user.id),
    parentName: user.parent_id ? adminNameMap[user.parent_id] : undefined,
  }));

  // Promote to super admin mutation
  const promoteMutation = useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await supabase.rpc("super_admin_promote_user", {
        _target_user_id: userId,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "User promoted to Super Admin" });
      setPromoteDialogOpen(false);
      setSelectedUser(null);
      queryClient.invalidateQueries({ queryKey: ["all-users-admin"] });
    },
    onError: (error: any, userId) => {
      const message = error?.message || "Promotion failed";
      if (message.includes("2FA verification required")) {
        runWithTwoFactor(() => promoteMutation.mutateAsync(userId));
        return;
      }
      toast({
        title: "Promotion failed",
        description: message,
        variant: "destructive",
      });
    },
  });

  // Reset password mutation (sends reset email)
  const resetPasswordMutation = useMutation({
    mutationFn: async ({ userId, email }: { userId: string; email: string }) => {
      const adminRate = await supabase.rpc("check_action_rate_limit", {
        _user_id: user?.id,
        _action: "password_reset_admin",
        _max_count: 5,
        _window_seconds: 3600,
      });
      if (!adminRate.data) {
        throw new Error("Rate limit exceeded for password resets.");
      }

      const targetRate = await supabase.rpc("check_action_rate_limit", {
        _user_id: userId,
        _action: "password_reset_target",
        _max_count: 3,
        _window_seconds: 3600,
      });
      if (!targetRate.data) {
        throw new Error("Rate limit exceeded for this user.");
      }

      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/auth`,
      });
      if (error) throw error;

      const { error: markError } = await supabase.rpc("super_admin_mark_password_reset", {
        _target_user_id: userId,
      });
      if (markError) throw markError;
    },
    onSuccess: () => {
      toast({ title: "Password reset email sent" });
      setResetPasswordDialogOpen(false);
      setSelectedUser(null);
    },
    onError: (error: any) => {
      toast({
        title: "Failed to send reset email",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  // Approve/Revoke mutation
  const approveMutation = useMutation({
    mutationFn: async ({ id, is_approved }: { id: string; is_approved: boolean }) => {
      const { error } = await supabase.rpc("super_admin_set_user_status", {
        _target_user_id: id,
        _is_approved: is_approved,
      });
      if (error) throw error;
    },
    onSuccess: (_, { is_approved }) => {
      toast({
        title: is_approved ? "User approved" : "Approval revoked",
      });
      queryClient.invalidateQueries({ queryKey: ["all-users-admin"] });
    },
    onError: (error, variables) => {
      const message = (error as Error).message || "Error updating approval";
      if (message.includes("2FA verification required")) {
        runWithTwoFactor(() => approveMutation.mutateAsync(variables));
        return;
      }
      toast({
        title: "Error updating approval",
        description: message,
        variant: "destructive",
      });
    },
  });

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
      queryClient.invalidateQueries({ queryKey: ["all-wallets"] });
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

  // Export to Excel
  const handleExport = async () => {
    setIsExporting(true);
    try {
      // Fetch orders with user info
      const { data: transactions, error } = await supabase
        .from("transactions")
        .select(`
          *,
          profiles!transactions_user_id_fkey(full_name, email),
          data_plans(size_gb, networks(name))
        `)
        .eq("type", exportType === "orders" ? "purchase" : "purchase")
        .order("created_at", { ascending: false })
        .limit(1000);

      if (error) throw error;

      // Transform data based on selected columns
      const exportData = transactions.map((tx: any) => {
        const row: Record<string, any> = {};
        selectedColumns.forEach((col) => {
          switch (col) {
            case "id":
              row["Order ID"] = tx.id;
              break;
            case "created_at":
              row["Date"] = new Date(tx.created_at).toLocaleString();
              break;
            case "user_email":
              row["User Email"] = tx.profiles?.email || "";
              break;
            case "user_name":
              row["User Name"] = tx.profiles?.full_name || "";
              break;
            case "phone_number":
              row["Phone Number"] = tx.phone_number || "";
              break;
            case "type":
              row["Type"] = tx.type;
              break;
            case "amount":
              row["Amount"] = tx.amount;
              break;
            case "status":
              row["Status"] = tx.status;
              break;
            case "reference":
              row["Reference"] = tx.reference || "";
              break;
            case "plan_size":
              row["Plan Size (GB)"] = tx.data_plans?.size_gb || "";
              break;
            case "network":
              row["Network"] = tx.data_plans?.networks?.name || "";
              break;
            case "commission":
              row["Commission"] = tx.commission_earned_by_parent || 0;
              break;
          }
        });
        return row;
      });

      // Create workbook
      const ws = XLSX.utils.json_to_sheet(exportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Orders");

      // Download
      const fileName = `${exportType}_export_${new Date().toISOString().split("T")[0]}.xlsx`;
      XLSX.writeFile(wb, fileName);

      toast({ title: "Export successful", description: `Downloaded ${fileName}` });
      setExportDialogOpen(false);
      await supabase.rpc("log_audit_event", {
        _user_id: user?.id,
        _action: "export_downloaded",
        _entity_type: "transactions",
        _entity_id: null,
        _new_data: {
          export_type: exportType,
          columns: selectedColumns,
          count: transactions.length,
        },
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

  const toggleColumn = (key: string) => {
    setSelectedColumns((prev) =>
      prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]
    );
  };

  const filteredUsers = usersWithWallets.filter(
    (u) =>
      u.email.toLowerCase().includes(searchTerm.toLowerCase()) ||
      u.full_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const admins = filteredUsers.filter((u) => u.role === "admin");
  const agents = filteredUsers.filter((u) => u.role === "agent");
  const superAdmins = filteredUsers.filter((u) => u.role === "super_admin");

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="glass max-w-md">
          <CardContent className="pt-6 text-center">
            <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">Access Denied</h2>
            <p className="text-muted-foreground">
              Only Super Admins can access this page.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const UserCard = ({ userData, showParent = false }: { userData: AgentWithWallet; showParent?: boolean }) => (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between p-4 border-b border-border last:border-0 hover:bg-muted/30 transition-colors gap-3">
      <div className="flex items-center gap-4">
        <div className={cn(
          "h-12 w-12 rounded-full flex items-center justify-center text-white font-bold shrink-0",
          userData.role === "super_admin" ? "bg-gradient-to-br from-purple-500 to-pink-500" :
          userData.role === "admin" ? "bg-gradient-to-br from-primary to-primary/60" :
          "bg-gradient-to-br from-blue-500 to-blue-600"
        )}>
          {(userData.full_name?.[0] || userData.email[0]).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="font-medium text-foreground truncate">{userData.full_name || userData.email.split("@")[0]}</p>
          <p className="text-sm text-muted-foreground truncate">{userData.email}</p>
          <div className="flex flex-wrap items-center gap-2 mt-1">
            <Badge variant={
              userData.role === "super_admin" ? "default" :
              userData.role === "admin" ? "secondary" : "outline"
            }>
              {userData.role.replace("_", " ")}
            </Badge>
            <Badge variant={userData.is_approved ? "default" : "secondary"}>
              {userData.is_approved ? "Active" : "Pending"}
            </Badge>
            {showParent && userData.parentName && (
              <Badge variant="outline" className="bg-primary/5 text-primary border-primary/20">
                <Users className="h-3 w-3 mr-1" />
                {userData.parentName}
              </Badge>
            )}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-between sm:justify-end gap-3 sm:gap-4">
        <div className="text-left sm:text-right">
          <p className="text-xs sm:text-sm text-muted-foreground">Balance</p>
          <p className="font-semibold text-base sm:text-lg">GH₵ {Number(userData.wallet?.balance || 0).toLocaleString()}</p>
        </div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon">
              <MoreVertical className="h-5 w-5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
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
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onClick={() => {
                setSelectedUser(userData);
                setResetPasswordDialogOpen(true);
              }}
            >
              <KeyRound className="h-4 w-4 mr-2" />
              Reset Password
            </DropdownMenuItem>
            {userData.role !== "super_admin" && (
              <DropdownMenuItem
                onClick={() => {
                  setSelectedUser(userData);
                  setPromoteDialogOpen(true);
                }}
              >
                <Shield className="h-4 w-4 mr-2" />
                Promote to Super Admin
              </DropdownMenuItem>
            )}
            <DropdownMenuSeparator />
            {userData.is_approved ? (
              <DropdownMenuItem
                className="text-warning"
                onClick={() => approveMutation.mutate({ id: userData.id, is_approved: false })}
              >
                <Ban className="h-4 w-4 mr-2" />
                Suspend User
              </DropdownMenuItem>
            ) : (
              <DropdownMenuItem
                className="text-success"
                onClick={() => approveMutation.mutate({ id: userData.id, is_approved: true })}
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
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );

  const walletAmountValue = parseFloat(walletAmount || "0");
  const walletDelta = walletAction === "fund" ? walletAmountValue : -walletAmountValue;
  const currentBalance = Number(selectedUser?.wallet?.balance || 0);
  const projectedBalance = Number.isFinite(walletDelta) ? currentBalance + walletDelta : currentBalance;

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Super Admin Tools</h1>
          <p className="text-muted-foreground">
            Advanced user management and bulk operations
          </p>
        </div>
        <Button variant="glow" onClick={() => setExportDialogOpen(true)}>
          <FileSpreadsheet className="h-4 w-4 mr-2" />
          Export Orders
        </Button>
      </div>

      {/* Stats */}
      <div className="grid gap-4 grid-cols-2 sm:grid-cols-4">
        <Card className="glass">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
                <Shield className="h-5 w-5 text-purple-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{superAdmins.length}</p>
                <p className="text-xs text-muted-foreground">Super Admins</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Users className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{admins.length}</p>
                <p className="text-xs text-muted-foreground">Admins</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <Users className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{agents.length}</p>
                <p className="text-xs text-muted-foreground">Agents</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-warning/10 flex items-center justify-center">
                <UserX className="h-5 w-5 text-warning" />
              </div>
              <div>
                <p className="text-2xl font-bold">
                  {filteredUsers.filter((u) => !u.is_approved).length}
                </p>
                <p className="text-xs text-muted-foreground">Pending</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search users..."
          value={searchTerm}
          onChange={(e) => setSearchTerm(e.target.value)}
          className="pl-10"
        />
      </div>

      {/* Users Tabs */}
      <Tabs defaultValue="all" className="w-full">
        <TabsList>
          <TabsTrigger value="all">All Users ({filteredUsers.length})</TabsTrigger>
          <TabsTrigger value="admins">Admins ({admins.length})</TabsTrigger>
          <TabsTrigger value="agents">Agents ({agents.length})</TabsTrigger>
          <TabsTrigger value="pending">Pending ({filteredUsers.filter((u) => !u.is_approved).length})</TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="mt-4">
          <Card className="glass">
            <CardContent className="p-0">
              {loadingUsers ? (
                <div className="flex justify-center py-12">
                  <Loader2 className="h-8 w-8 animate-spin text-primary" />
                </div>
              ) : filteredUsers.length === 0 ? (
                <div className="text-center py-12">
                  <Users className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-muted-foreground">No users found</p>
                </div>
              ) : (
                filteredUsers.slice(0, 50).map((userData) => (
                  <UserCard key={userData.id} userData={userData} />
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="admins" className="mt-4">
          <Card className="glass">
            <CardContent className="p-0">
              {admins.map((userData) => (
                <UserCard key={userData.id} userData={userData} />
              ))}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="agents" className="mt-4">
          <Card className="glass">
            <CardHeader className="pb-2">
              <CardDescription>
                All agents with their parent admin tagged
              </CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {agents.length === 0 ? (
                <div className="text-center py-12">
                  <Users className="h-12 w-12 text-muted-foreground/30 mx-auto mb-3" />
                  <p className="text-muted-foreground">No agents found</p>
                </div>
              ) : (
                agents.slice(0, 100).map((userData) => (
                  <UserCard key={userData.id} userData={userData} showParent />
                ))
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="pending" className="mt-4">
          <Card className="glass">
            <CardContent className="p-0">
              {filteredUsers.filter((u) => !u.is_approved).map((userData) => (
                <UserCard key={userData.id} userData={userData} />
              ))}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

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
          <form onSubmit={(e) => { e.preventDefault(); handleWalletAction(); }}>
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-muted">
                <p className="text-sm text-muted-foreground">User</p>
                <p className="font-medium">{selectedUser?.full_name || selectedUser?.email}</p>
                <p className="text-sm text-muted-foreground mt-2">Current Balance</p>
                <p className="font-semibold text-lg">GH₵ {Number(selectedUser?.wallet?.balance || 0).toLocaleString()}</p>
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
                <Label>Reason Code</Label>
                <Select
                  value={walletReason}
                  onValueChange={setWalletReason}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select reason" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="manual_adjustment">Manual adjustment</SelectItem>
                    <SelectItem value="correction">Correction</SelectItem>
                    <SelectItem value="bonus">Bonus</SelectItem>
                    <SelectItem value="chargeback">Chargeback</SelectItem>
                    <SelectItem value="fraud_review">Fraud review</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Admin Note</Label>
                <textarea
                  value={walletNote}
                  onChange={(e) => setWalletNote(e.target.value.slice(0, 240))}
                  placeholder="Provide context for this adjustment (max 240 chars)"
                  className="w-full min-h-[90px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
                <p className="text-xs text-muted-foreground">{walletNote.length}/240</p>
              </div>
              <div className="rounded-lg border border-border bg-secondary/30 p-4 space-y-2 text-sm">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Delta</span>
                  <span className={walletDelta >= 0 ? "text-success font-semibold" : "text-destructive font-semibold"}>
                    {walletDelta >= 0 ? "+" : ""}GH₵ {walletDelta.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">Projected Balance</span>
                  <span className="font-semibold">GH₵ {projectedBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}</span>
                </div>
                <label className="flex items-center gap-2 text-xs text-muted-foreground pt-2">
                  <input
                    type="checkbox"
                    checked={walletConfirmed}
                    onChange={(e) => setWalletConfirmed(e.target.checked)}
                    className="h-4 w-4 rounded border-input"
                  />
                  I confirm this wallet adjustment is correct.
                </label>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setWalletDialogOpen(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                variant={walletAction === "fund" ? "default" : "destructive"}
                disabled={walletMutation.isPending}
              >
                {walletMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : walletAction === "fund" ? "Fund" : "Debit"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Promote Dialog */}
      <Dialog open={promoteDialogOpen} onOpenChange={setPromoteDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-purple-500" />
              Promote to Super Admin
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="text-muted-foreground">
              Are you sure you want to promote <strong>{selectedUser?.full_name || selectedUser?.email}</strong> to Super Admin?
            </p>
            <p className="text-sm text-destructive mt-2">
              This action grants full platform access and cannot be easily undone.
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPromoteDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => selectedUser && promoteMutation.mutate(selectedUser.id)}
              disabled={promoteMutation.isPending}
            >
              {promoteMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Promote"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Reset Password Dialog */}
      <Dialog open={resetPasswordDialogOpen} onOpenChange={setResetPasswordDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <KeyRound className="h-5 w-5 text-primary" />
              Reset User Password
            </DialogTitle>
          </DialogHeader>
          <div className="py-4">
            <p className="text-muted-foreground">
              Send a password reset email to <strong>{selectedUser?.email}</strong>?
            </p>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setResetPasswordDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              onClick={() => selectedUser && resetPasswordMutation.mutate({ userId: selectedUser.id, email: selectedUser.email })}
              disabled={resetPasswordMutation.isPending}
            >
              {resetPasswordMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send Reset Email"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Export Dialog */}
      <Dialog open={exportDialogOpen} onOpenChange={setExportDialogOpen}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileSpreadsheet className="h-5 w-5 text-primary" />
              Export Orders to Excel
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Export Type</Label>
              <Select value={exportType} onValueChange={(v) => setExportType(v as any)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="orders">Data Bundle Orders</SelectItem>
                  <SelectItem value="afa">AFA Orders</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-2">
              <Label>Select Columns</Label>
              <div className="grid grid-cols-2 gap-2 p-4 bg-muted rounded-lg max-h-60 overflow-y-auto">
                {EXPORT_COLUMNS.map((col) => (
                  <div key={col.key} className="flex items-center gap-2">
                    <Checkbox
                      id={col.key}
                      checked={selectedColumns.includes(col.key)}
                      onCheckedChange={() => toggleColumn(col.key)}
                    />
                    <label htmlFor={col.key} className="text-sm cursor-pointer">
                      {col.label}
                    </label>
                  </div>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setExportDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="glow"
              onClick={handleExport}
              disabled={isExporting || selectedColumns.length === 0}
            >
              {isExporting ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <Download className="h-4 w-4 mr-2" />
              )}
              Export
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Notify Dialog */}
      <Dialog open={notifyDialogOpen} onOpenChange={setNotifyDialogOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Mail className="h-5 w-5 text-primary" />
              Send Notification
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedUser || !notifySubject || !notifyMessage) return;
            if (notifySubject.length > 120 || notifyMessage.length > 1000) {
              toast({
                title: "Message too long",
                description: "Subject or message exceeds the allowed length.",
                variant: "destructive",
              });
              return;
            }
            setSendingEmail(true);
            try {
              const rateCheck = await supabase.rpc("check_action_rate_limit", {
                _user_id: user?.id,
                _action: "send_notification",
                _max_count: 20,
                _window_seconds: 3600,
              });
              if (!rateCheck.data) {
                throw new Error("Rate limit exceeded. Try again later.");
              }
              await supabase.functions.invoke("send-notification", {
                body: {
                  to: selectedUser.email,
                  subject: notifySubject,
                  message: notifyMessage,
                },
              });
              await supabase.rpc("log_audit_event", {
                _user_id: user?.id,
                _action: "notification_sent",
                _entity_type: "notification",
                _entity_id: null,
                _new_data: {
                  to: selectedUser.email,
                  subject: notifySubject,
                  template: notifyTemplate,
                },
              });
              toast({ title: "Email sent" });
              setNotifyDialogOpen(false);
              setNotifySubject("");
              setNotifyMessage("");
              setNotifyTemplate("custom");
            } catch (error: any) {
              toast({ title: "Failed to send", description: error.message, variant: "destructive" });
            } finally {
              setSendingEmail(false);
            }
          }}>
            <div className="space-y-4">
              <div className="p-4 rounded-lg bg-muted">
                <p className="text-sm text-muted-foreground">To</p>
                <p className="font-medium">{selectedUser?.email}</p>
              </div>
              <div className="space-y-2">
                <Label>Template</Label>
                <Select
                  value={notifyTemplate}
                  onValueChange={(value) => {
                    setNotifyTemplate(value);
                    const template = NOTIFICATION_TEMPLATES.find((t) => t.value === value);
                    if (template) {
                      setNotifySubject(template.subject);
                      setNotifyMessage(template.message);
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a template" />
                  </SelectTrigger>
                  <SelectContent>
                    {NOTIFICATION_TEMPLATES.map((template) => (
                      <SelectItem key={template.value} value={template.value}>
                        {template.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Subject</Label>
                <Input
                  placeholder="Enter subject..."
                  value={notifySubject}
                  onChange={(e) => setNotifySubject(e.target.value.slice(0, 120))}
                />
                <p className="text-xs text-muted-foreground">{notifySubject.length}/120</p>
              </div>
              <div className="space-y-2">
                <Label>Message</Label>
                <textarea
                  placeholder="Enter message..."
                  value={notifyMessage}
                  onChange={(e) => setNotifyMessage(e.target.value.slice(0, 1000))}
                  className="w-full min-h-[120px] rounded-md border border-input bg-background px-3 py-2 text-sm"
                />
                <p className="text-xs text-muted-foreground">{notifyMessage.length}/1000</p>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => {
                setNotifyDialogOpen(false);
                setNotifySubject("");
                setNotifyMessage("");
                setNotifyTemplate("custom");
              }}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={sendingEmail}
              >
                {sendingEmail ? <Loader2 className="h-4 w-4 animate-spin" /> : "Send"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={twoFactorOpen} onOpenChange={setTwoFactorOpen}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>Two-Factor Verification</DialogTitle>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); verifyTwoFactor(); }} className="space-y-3">
            <Label htmlFor="twoFactorCode">Enter 2FA code or backup code</Label>
            <Input
              id="twoFactorCode"
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value.replace(/\s/g, "").toUpperCase())}
              placeholder="000000 or BACKUP"
              className="text-center font-mono tracking-widest"
            />
            <div className="flex items-center gap-2">
              <Button type="submit" disabled={twoFactorVerifying || !twoFactorCode.trim()} className="flex-1">
                {twoFactorVerifying ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setTwoFactorOpen(false)}>
                Cancel
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
