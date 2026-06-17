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
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import {
  Users,
  Wallet,
  Loader2,
  PlusCircle,
  MinusCircle,
  Search,
  DollarSign,
} from "lucide-react";
import { cn } from "@/lib/utils";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface UserWithCommission {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
  phone_number: string | null;
  commission_balance: number;
}

export default function CommissionBalanceManagement() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [selectedUser, setSelectedUser] = useState<UserWithCommission | null>(null);
  const [actionType, setActionType] = useState<"credit" | "debit">("credit");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const { data: users, isLoading } = useQuery({
    queryKey: ["commission-balances"],
    queryFn: async () => {
      // Batch fetch all profiles to bypass 1000-row limit
      const allProfiles: any[] = [];
      const batchSize = 1000;
      let from = 0;
      while (true) {
        const { data, error } = await supabase
          .from("profiles")
          .select("id, email, full_name, role, phone_number")
          .order("created_at", { ascending: false })
          .range(from, from + batchSize - 1);
        if (error) throw error;
        if (!data || data.length === 0) break;
        allProfiles.push(...data);
        if (data.length < batchSize) break;
        from += batchSize;
      }
      const profiles = allProfiles;

      const ids = profiles.map((p) => p.id);
      if (!ids.length) return [] as UserWithCommission[];

      // Batch fetch wallets (handle > 1000 users)
      const allWallets: { user_id: string; commission_balance: number }[] = [];
      for (let i = 0; i < ids.length; i += 500) {
        const batch = ids.slice(i, i + 500);
        const { data: w } = await supabase
          .from("wallets")
          .select("user_id, commission_balance")
          .in("user_id", batch);
        if (w) allWallets.push(...w);
      }

      return profiles.map((p) => ({
        ...p,
        commission_balance:
          Number(allWallets.find((w) => w.user_id === p.id)?.commission_balance) || 0,
      })) as UserWithCommission[];
    },
  });

  const adjustMutation = useMutation({
    mutationFn: async () => {
      if (!selectedUser) throw new Error("No user selected");
      const amt = parseFloat(amount);
      if (isNaN(amt) || amt <= 0) throw new Error("Invalid amount");

      const { data, error } = await supabase.rpc("super_admin_adjust_commission", {
        _target_user_id: selectedUser.id,
        _amount: amt,
        _action: actionType,
        _reason_code: reason || "manual_adjustment",
        _note: note,
      });
      if (error) throw error;
      const result = data as any;
      if (!result?.success) throw new Error(result?.error || "Failed");

      // Send SMS notification if user has phone
      if (selectedUser.phone_number) {
        const smsMsg = actionType === "credit"
          ? `Your commission balance has been credited with GHS ${amt.toFixed(2)}. New balance: GHS ${result.balance_after?.toFixed(2)}. Reason: ${reason || "manual adjustment"}`
          : `Your commission balance has been debited by GHS ${amt.toFixed(2)}. New balance: GHS ${result.balance_after?.toFixed(2)}. Reason: ${reason || "manual adjustment"}`;

        await supabase.functions.invoke("send-sms", {
          body: { phone: selectedUser.phone_number, message: smsMsg },
        }).catch((e) => console.error("SMS failed:", e));
      }

      return result;
    },
    onSuccess: (result) => {
      toast({
        title: `Commission ${actionType === "credit" ? "credited" : "debited"}`,
        description: `New balance: GH₵ ${Number(result.balance_after).toLocaleString(undefined, { minimumFractionDigits: 2 })}`,
      });
      queryClient.invalidateQueries({ queryKey: ["commission-balances"] });
      closeDialog();
    },
    onError: (err: any) => {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    },
  });

  const openDialog = (u: UserWithCommission, type: "credit" | "debit") => {
    setSelectedUser(u);
    setActionType(type);
    setIsDialogOpen(true);
  };

  const closeDialog = () => {
    setIsDialogOpen(false);
    setSelectedUser(null);
    setAmount("");
    setReason("");
    setNote("");
    setConfirmed(false);
  };

  const filtered = (users ?? []).filter((u) => {
    if (!search) return true;
    const s = search.toLowerCase();
    return (
      u.email.toLowerCase().includes(s) ||
      u.full_name?.toLowerCase().includes(s) ||
      u.phone_number?.includes(s)
    );
  });

  const totalCommission = (users ?? []).reduce((s, u) => s + u.commission_balance, 0);
  const usersWithCommission = (users ?? []).filter((u) => u.commission_balance > 0).length;

  const amtVal = parseFloat(amount || "0");
  const delta = actionType === "credit" ? amtVal : -amtVal;
  const projected = selectedUser ? selectedUser.commission_balance + delta : 0;

  const columns: Column<UserWithCommission>[] = [
    {
      key: "user",
      header: "User",
      render: (u) => (
        <div>
          <p className="font-medium text-foreground">{u.full_name || u.email}</p>
          <p className="text-xs text-muted-foreground">{u.email}</p>
          {u.phone_number && (
            <p className="text-xs text-muted-foreground">{u.phone_number}</p>
          )}
        </div>
      ),
    },
    {
      key: "role",
      header: "Role",
      render: (u) => (
        <span className={cn(
          "inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium capitalize",
          u.role === "super_admin" ? "bg-primary/10 text-primary" :
          u.role === "admin" ? "bg-blue-500/10 text-blue-600" :
          "bg-muted text-muted-foreground"
        )}>
          {u.role.replace("_", " ")}
        </span>
      ),
    },
    {
      key: "commission",
      header: "Commission Balance",
      render: (u) => (
        <span className={cn("font-mono font-medium", u.commission_balance > 0 ? "text-success" : "text-muted-foreground")}>
          GH₵ {u.commission_balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "w-48",
      render: (u) => (
        <div className="flex items-center gap-2">
          <Button variant="success" size="sm" onClick={() => openDialog(u, "credit")}>
            <PlusCircle className="h-4 w-4 mr-1" /> Credit
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:bg-destructive/10"
            onClick={() => openDialog(u, "debit")}
            disabled={u.commission_balance <= 0}
          >
            <MinusCircle className="h-4 w-4 mr-1" /> Debit
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-8 animate-fade-in">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Commission Balance Management</h1>
        <p className="text-muted-foreground">View and adjust commission balances for all users</p>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <div className="glass rounded-xl p-6">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-success/10 flex items-center justify-center">
              <DollarSign className="h-6 w-6 text-success" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total System Commission</p>
              <p className="text-2xl font-bold text-foreground">
                GH₵ {totalCommission.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </p>
            </div>
          </div>
        </div>
        <div className="glass rounded-xl p-6">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
              <Users className="h-6 w-6 text-primary" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Users with Commission</p>
              <p className="text-2xl font-bold text-foreground">{usersWithCommission}</p>
            </div>
          </div>
        </div>
        <div className="glass rounded-xl p-6">
          <div className="flex items-center gap-4">
            <div className="h-12 w-12 rounded-xl bg-blue-500/10 flex items-center justify-center">
              <Wallet className="h-6 w-6 text-blue-500" />
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total Users</p>
              <p className="text-2xl font-bold text-foreground">{users?.length ?? 0}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Search */}
      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search by name, email, or phone..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-10"
        />
      </div>

      <DataTable
        columns={columns}
        data={filtered}
        keyExtractor={(u) => u.id}
        isLoading={isLoading}
        emptyMessage="No users found."
      />

      {/* Adjust Dialog */}
      <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
        <DialogContent className="glass">
          <DialogHeader>
            <DialogTitle>
              {actionType === "credit" ? "Credit" : "Debit"} Commission Balance
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!confirmed) {
                toast({ title: "Please confirm the adjustment", variant: "destructive" });
                return;
              }
              adjustMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="rounded-lg border border-border bg-secondary/30 p-4">
              <p className="text-sm text-muted-foreground">User</p>
              <p className="font-medium text-foreground">
                {selectedUser?.full_name || selectedUser?.email}
              </p>
              <p className="text-sm text-muted-foreground mt-2">Current Commission Balance</p>
              <p className="font-mono font-medium text-foreground">
                GH₵ {selectedUser?.commission_balance.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </p>
            </div>

            <div className="space-y-2">
              <Label>Amount (GH₵)</Label>
              <Input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label>Reason</Label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger>
                  <SelectValue placeholder="Select reason" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="manual_adjustment">Manual adjustment</SelectItem>
                  <SelectItem value="correction">Correction</SelectItem>
                  <SelectItem value="bonus">Bonus</SelectItem>
                  <SelectItem value="chargeback">Chargeback</SelectItem>
                  <SelectItem value="reconciliation">Reconciliation</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label>Note</Label>
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value.slice(0, 240))}
                placeholder="Context for this adjustment (max 240 chars)"
                className="w-full min-h-[80px] rounded-md border border-input bg-background px-3 py-2 text-sm"
              />
              <p className="text-xs text-muted-foreground">{note.length}/240</p>
            </div>

            <div className="rounded-lg border border-border bg-secondary/30 p-4 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Delta</span>
                <span className={delta >= 0 ? "text-success font-semibold" : "text-destructive font-semibold"}>
                  {delta >= 0 ? "+" : ""}GH₵ {delta.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">Projected Balance</span>
                <span className="font-semibold">
                  GH₵ {projected.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                </span>
              </div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground pt-2">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  className="h-4 w-4 rounded border-input"
                />
                I confirm this commission adjustment is correct.
              </label>
            </div>

            <Button
              type="submit"
              variant={actionType === "credit" ? "success" : "destructive"}
              className="w-full"
              disabled={adjustMutation.isPending}
            >
              {adjustMutation.isPending ? (
                <><Loader2 className="h-4 w-4 animate-spin" /> Processing...</>
              ) : actionType === "credit" ? (
                <><PlusCircle className="h-4 w-4" /> Credit Commission</>
              ) : (
                <><MinusCircle className="h-4 w-4" /> Debit Commission</>
              )}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
