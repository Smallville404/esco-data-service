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
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "@/hooks/use-toast";
import {
  Shield,
  ShieldOff,
  UserPlus,
  Loader2,
  Crown,
  Users,
  Eye,
  EyeOff,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { PasswordStrengthIndicator } from "@/components/ui/password-strength-indicator";

interface SuperAdmin {
  id: string;
  email: string;
  full_name: string | null;
  phone_number: string | null;
  created_at: string;
  is_approved: boolean;
}

export default function SuperAdminManagement() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [createOpen, setCreateOpen] = useState(false);
  const [revokeTarget, setRevokeTarget] = useState<SuperAdmin | null>(null);

  // Create form
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");

  const resetForm = () => {
    setEmail("");
    setPassword("");
    setFullName("");
    setPhoneNumber("");
  };

  const { data: superAdmins, isLoading } = useQuery({
    queryKey: ["super-admins-list"],
    queryFn: async () => {
      // Get all super_admin user IDs from user_roles
      const { data: roles, error: rErr } = await supabase
        .from("user_roles")
        .select("user_id")
        .eq("role", "super_admin");
      if (rErr) throw rErr;

      const ids = roles.map((r) => r.user_id);
      if (!ids.length) return [] as SuperAdmin[];

      const { data: profiles, error: pErr } = await supabase
        .from("profiles")
        .select("id, email, full_name, phone_number, created_at, is_approved")
        .in("id", ids)
        .order("created_at", { ascending: true });
      if (pErr) throw pErr;

      return profiles as SuperAdmin[];
    },
  });

  // Create super admin via edge function
  const createMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke("create-super-admin", {
        body: { email, password, full_name: fullName, phone_number: phoneNumber },
      });
      if (error) throw new Error(error.message);
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: (data) => {
      toast({
        title: "Super Admin created",
        description: `${data.user.email} has been added as a super admin.`,
      });
      queryClient.invalidateQueries({ queryKey: ["super-admins-list"] });
      resetForm();
      setCreateOpen(false);
    },
    onError: (err: any) => {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    },
  });

  // Revoke: downgrade to admin role
  const revokeMutation = useMutation({
    mutationFn: async (targetId: string) => {
      // Update user_roles from super_admin to admin
      const { error } = await supabase
        .from("user_roles")
        .update({ role: "admin" })
        .eq("user_id", targetId)
        .eq("role", "super_admin");
      if (error) throw error;

      // Also update profile role
      const { error: pErr } = await supabase
        .from("profiles")
        .update({ role: "admin" })
        .eq("id", targetId);
      if (pErr) throw pErr;
    },
    onSuccess: () => {
      toast({ title: "Super Admin access revoked", description: "User has been downgraded to admin." });
      queryClient.invalidateQueries({ queryKey: ["super-admins-list"] });
      setRevokeTarget(null);
    },
    onError: (err: any) => {
      toast({ title: "Failed", description: err.message, variant: "destructive" });
    },
  });

  const columns: Column<SuperAdmin>[] = [
    {
      key: "user",
      header: "Super Admin",
      render: (sa) => (
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
            <Crown className="h-5 w-5 text-primary" />
          </div>
          <div>
            <p className="font-medium text-foreground">{sa.full_name || sa.email}</p>
            <p className="text-sm text-muted-foreground">{sa.email}</p>
            {sa.phone_number && (
              <p className="text-xs text-muted-foreground">{sa.phone_number}</p>
            )}
          </div>
        </div>
      ),
    },
    {
      key: "joined",
      header: "Created",
      render: (sa) => (
        <span className="text-muted-foreground">
          {new Date(sa.created_at).toLocaleDateString()}
        </span>
      ),
    },
    {
      key: "actions",
      header: "",
      className: "w-32",
      render: (sa) => {
        const isSelf = sa.id === user?.id;
        return (
          <Button
            variant="outline"
            size="sm"
            className="text-destructive hover:bg-destructive/10"
            onClick={() => setRevokeTarget(sa)}
            disabled={isSelf}
            title={isSelf ? "Cannot revoke your own access" : ""}
          >
            <ShieldOff className="h-4 w-4 mr-1" />
            Revoke
          </Button>
        );
      },
    },
  ];

  return (
    <div className="space-y-8 animate-fade-in">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Super Admin Management</h1>
          <p className="text-muted-foreground">Manage platform super administrators</p>
        </div>
        <Button onClick={() => setCreateOpen(true)}>
          <UserPlus className="h-4 w-4 mr-2" />
          Add Super Admin
        </Button>
      </div>

      {/* Summary */}
      <div className="glass rounded-xl p-6 max-w-sm">
        <div className="flex items-center gap-4">
          <div className="h-12 w-12 rounded-xl bg-primary/10 flex items-center justify-center">
            <Shield className="h-6 w-6 text-primary" />
          </div>
          <div>
            <p className="text-sm text-muted-foreground">Total Super Admins</p>
            <p className="text-2xl font-bold text-foreground">{superAdmins?.length ?? 0}</p>
          </div>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={superAdmins ?? []}
        keyExtractor={(sa) => sa.id}
        isLoading={isLoading}
        emptyMessage="No super admins found."
      />

      {/* Create Dialog */}
      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent className="sm:max-w-[500px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserPlus className="h-5 w-5 text-primary" />
              Create New Super Admin
            </DialogTitle>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!email.trim() || !password || password.length < 6) {
                toast({ title: "Email and password (min 6 chars) required", variant: "destructive" });
                return;
              }
              createMutation.mutate();
            }}
            className="space-y-4"
          >
            <div className="space-y-2">
              <Label>Email Address *</Label>
              <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="space-y-2">
              <Label>Password *</Label>
              <div className="relative">
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  minLength={6}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="absolute right-0 top-0 h-full px-3 hover:bg-transparent"
                  onClick={() => setShowPassword(!showPassword)}
                >
                  {showPassword ? <EyeOff className="h-4 w-4 text-muted-foreground" /> : <Eye className="h-4 w-4 text-muted-foreground" />}
                </Button>
              </div>
              <PasswordStrengthIndicator password={password} />
            </div>
            <div className="space-y-2">
              <Label>Full Name</Label>
              <Input value={fullName} onChange={(e) => setFullName(e.target.value)} />
            </div>
            <div className="space-y-2">
              <Label>Phone Number</Label>
              <Input value={phoneNumber} onChange={(e) => setPhoneNumber(e.target.value)} />
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setCreateOpen(false)} disabled={createMutation.isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? <><Loader2 className="h-4 w-4 animate-spin mr-2" /> Creating...</> : <><UserPlus className="h-4 w-4 mr-2" /> Create Super Admin</>}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Revoke Confirmation */}
      <AlertDialog open={!!revokeTarget} onOpenChange={(open) => !open && setRevokeTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke Super Admin Access?</AlertDialogTitle>
            <AlertDialogDescription>
              This will downgrade <strong>{revokeTarget?.full_name || revokeTarget?.email}</strong> from
              Super Admin to Admin. They will lose all super admin privileges.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => revokeTarget && revokeMutation.mutate(revokeTarget.id)}
              disabled={revokeMutation.isPending}
            >
              {revokeMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <ShieldOff className="h-4 w-4 mr-2" />}
              Revoke Access
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
