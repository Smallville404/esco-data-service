import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DataTable, Column } from "@/components/shared/DataTable";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { Users, Wallet, Loader2, PlusCircle, MinusCircle, ShieldCheck, UserPlus } from "lucide-react";
import { cn } from "@/lib/utils";
import { DialogFooter } from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { CreateAdminDialog } from "@/components/admin/CreateAdminDialog";

interface AdminWithWallet {
  id: string;
  email: string;
  full_name: string | null;
  is_approved: boolean;
  created_at: string;
  wallet_balance: number;
}

export default function AdminManagement() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [isWalletOpen, setIsWalletOpen] = useState(false);
  const [selectedAdmin, setSelectedAdmin] = useState<AdminWithWallet | null>(null);
  const [walletAmount, setWalletAmount] = useState("");
  const [walletType, setWalletType] = useState<"credit" | "debit">("credit");
  const [walletReason, setWalletReason] = useState("");
  const [walletNote, setWalletNote] = useState("");
  const [walletConfirmed, setWalletConfirmed] = useState(false);
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorVerifying, setTwoFactorVerifying] = useState(false);
  const [pendingAction, setPendingAction] = useState<null | (() => Promise<void>)>(null);
  const [createAdminOpen, setCreateAdminOpen] = useState(false);

  const { data: admins, isLoading } = useQuery({
    queryKey: ["all-admins-wallets"],
    queryFn: async () => {
      const { data: adminsData, error: adminsError } = await supabase
        .from("profiles")
        .select("*")
        .eq("role", "admin")
        .order("created_at", { ascending: false });
      if (adminsError) throw adminsError;

      const adminIds = adminsData.map((a) => a.id);
      if (adminIds.length === 0) return [] as AdminWithWallet[];

      const { data: walletsData, error: walletsError } = await supabase
        .from("wallets")
        .select("*")
        .in("user_id", adminIds);
      if (walletsError) throw walletsError;

      return adminsData.map((admin) => ({
        ...admin,
        wallet_balance:
          Number(walletsData?.find((w) => w.user_id === admin.id)?.balance) ?? 0,
      })) as AdminWithWallet[];
    },
  });

  const walletMutation = useMutation({
    mutationFn: async ({
      adminId,
      amount,
      type,
    }: {
      adminId: string;
      amount: number;
      type: "credit" | "debit";
    }) => {
      const { error } = await supabase.rpc("super_admin_adjust_wallet", {
        _target_user_id: adminId,
        _amount: amount,
        _action: type === "credit" ? "fund" : "debit",
        _reason_code: walletReason,
        _note: walletNote,
      });
      if (error) throw error;
    },
    onSuccess: (_, { type, amount }) => {
      toast({
        title: `Admin wallet ${type === "credit" ? "credited" : "debited"}`,
        description: `GH₵ ${amount.toLocaleString()} ${type === "credit" ? "added to" : "removed from"} admin's wallet`,
      });
      queryClient.invalidateQueries({ queryKey: ["all-admins-wallets"] });
      setIsWalletOpen(false);
      setWalletAmount("");
      setWalletReason("");
      setWalletNote("");
      setWalletConfirmed(false);
      setSelectedAdmin(null);
    },
    onError: (error, variables) => {
      const message = (error as Error).message || "Error updating wallet";
      if (message.includes("2FA verification required")) {
        runWithTwoFactor(() => walletMutation.mutateAsync(variables));
        return;
      }
      toast({
        title: "Error updating wallet",
        description: message,
        variant: "destructive",
      });
    },
  });

  const openWalletDialog = (admin: AdminWithWallet, type: "credit" | "debit") => {
    setSelectedAdmin(admin);
    setWalletType(type);
    setIsWalletOpen(true);
  };

  const handleWalletSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAdmin) return;

    const amount = parseFloat(walletAmount);
    if (isNaN(amount) || amount <= 0) {
      toast({
        title: "Invalid amount",
        description: "Please enter a valid positive amount",
        variant: "destructive",
      });
      return;
    }

    if (!walletReason.trim()) {
      toast({
        title: "Select a reason code",
        variant: "destructive",
      });
      return;
    }
    if (!walletConfirmed) {
      toast({
        title: "Confirm this wallet change before continuing",
        variant: "destructive",
      });
      return;
    }

    walletMutation.mutate({
      adminId: selectedAdmin.id,
      amount,
      type: walletType,
    });
  };

  const approvedAdmins = admins?.filter((a) => a.is_approved) ?? [];
  const totalBalance = admins?.reduce((acc, a) => acc + a.wallet_balance, 0) ?? 0;

  const walletAmountValue = parseFloat(walletAmount || "0");
  const walletDelta = walletType === "credit" ? walletAmountValue : -walletAmountValue;
  const projectedBalance = selectedAdmin
    ? selectedAdmin.wallet_balance + walletDelta
    : walletDelta;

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

  const columns: Column<AdminWithWallet>[] = [
    {
      key: "name",
      header: "Admin",
      render: (admin) => (
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
            <ShieldCheck className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="font-medium text-foreground">
              {admin.full_name || admin.email}
            </p>
            <p className="text-sm text-muted-foreground">{admin.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "status",
      header: "Status",
      render: (admin) => (
        <span
          className={cn(
            "inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium",
            admin.is_approved
              ? "bg-success/10 text-success"
              : "bg-warning/10 text-warning"
          )}
        >
          {admin.is_approved ? "Approved" : "Pending"}
        </span>
      ),
    },
    {
      key: "wallet",
      header: "Wallet Balance",
      render: (admin) => (
        <div className="flex items-center gap-2">
          <Wallet className="h-4 w-4 text-muted-foreground" />
          <span className="font-mono font-medium text-foreground">
            GH₵ {admin.wallet_balance.toLocaleString()}
          </span>
        </div>
      ),
    },
    {
      key: "joined",
      header: "Joined",
      render: (admin) => (
        <span className="text-muted-foreground">
          {new Date(admin.created_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "w-48",
      render: (admin) => (
        <div className="flex items-center gap-2">
          <Button
            variant="success"
            size="sm"
            onClick={() => openWalletDialog(admin, "credit")}
            disabled={!admin.is_approved}
          >
            <PlusCircle className="h-4 w-4 mr-1" />
            Fund
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:bg-destructive/10"
            onClick={() => openWalletDialog(admin, "debit")}
            disabled={!admin.is_approved}
          >
            <MinusCircle className="h-4 w-4 mr-1" />
            Debit
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Admin Management</h1>
          <p className="text-muted-foreground">
            Create and manage admin accounts
          </p>
        </div>
        <Button onClick={() => setCreateAdminOpen(true)}>
          <UserPlus className="h-4 w-4 mr-2" />
          Create Admin
        </Button>
      </div>

      {/* Summary */}
      <div className="grid gap-4 md:grid-cols-2">
        <div className="glass rounded-xl p-6">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Approved Admins</p>
              <p className="text-2xl font-bold text-foreground">
                {approvedAdmins.length}
              </p>
            </div>
          </div>
        </div>
        <div className="glass rounded-xl p-6">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-success/10 flex items-center justify-center">
              <Wallet className="h-6 w-6 text-success" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total Admin Balances</p>
              <p className="text-2xl font-bold text-foreground">
                GH₵ {totalBalance.toLocaleString()}
              </p>
            </div>
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={admins ?? []}
        keyExtractor={(admin) => admin.id}
        isLoading={isLoading}
        emptyMessage="No admins yet."
      />

      {/* Wallet Dialog */}
      <Dialog open={isWalletOpen} onOpenChange={setIsWalletOpen}>
        <DialogContent className="glass">
          <DialogHeader>
            <DialogTitle>
              {walletType === "credit" ? "Fund Admin Wallet" : "Debit Admin Wallet"}
            </DialogTitle>
          </DialogHeader>
          <form onSubmit={handleWalletSubmit} className="space-y-4">
            <div className="rounded-lg border border-border bg-secondary/30 p-4">
              <p className="text-sm text-muted-foreground">Admin</p>
              <p className="font-medium text-foreground">
                {selectedAdmin?.full_name || selectedAdmin?.email}
              </p>
              <p className="text-sm text-muted-foreground mt-2">Current Balance</p>
              <p className="font-mono font-medium text-foreground">
                GH₵ {selectedAdmin?.wallet_balance.toLocaleString()}
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="amount">
                Amount to {walletType === "credit" ? "Add" : "Remove"} (GH₵)
              </Label>
              <Input
                id="amount"
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={walletAmount}
                onChange={(e) => setWalletAmount(e.target.value)}
                className="bg-input"
                required
              />
            </div>

            <div className="space-y-2">
              <Label>Reason Code</Label>
              <Select value={walletReason} onValueChange={setWalletReason}>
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
                <span className="font-semibold">
                  GH₵ {projectedBalance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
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

            <Button
              type="submit"
              variant={walletType === "credit" ? "success" : "destructive"}
              className="w-full"
              disabled={walletMutation.isPending}
            >
              {walletMutation.isPending ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Processing...
                </>
              ) : walletType === "credit" ? (
                <>
                  <PlusCircle className="h-4 w-4" />
                  Fund Wallet
                </>
              ) : (
                <>
                  <MinusCircle className="h-4 w-4" />
                  Debit Wallet
                </>
              )}
            </Button>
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
            <DialogFooter>
              <Button type="submit" disabled={twoFactorVerifying || !twoFactorCode.trim()} className="flex-1">
                {twoFactorVerifying ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
              </Button>
              <Button type="button" variant="outline" onClick={() => setTwoFactorOpen(false)}>
                Cancel
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <CreateAdminDialog
        open={createAdminOpen}
        onOpenChange={setCreateAdminOpen}
      />
    </div>
  );
}
