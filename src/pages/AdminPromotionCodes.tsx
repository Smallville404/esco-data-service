import { useMemo, useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "@/hooks/use-toast";
import { parseSettingBoolean, savePlatformSetting } from "@/lib/platformSettings";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import {
  Key,
  Plus,
  Copy,
  Trash2,
  Loader2,
  Users,
  Calendar,
  Check,
  AlertTriangle,
  RefreshCw,
  Ticket,
  Search,
  XCircle,
} from "lucide-react";

type PromoCode = {
  id: string;
  code: string;
  uses_count: number;
  max_uses: number;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
};

export default function AdminPromotionCodes() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [newCode, setNewCode] = useState("");
  const [maxUses, setMaxUses] = useState("10");
  const [expiresIn, setExpiresIn] = useState("30");
  const [copiedCode, setCopiedCode] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  const isSuperAdmin = role === "super_admin";

  const { data: codes, isLoading, refetch, isFetching } = useQuery({
    queryKey: ["admin-promotion-codes"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_promotion_codes")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as PromoCode[];
    },
    enabled: isSuperAdmin,
  });

  const { data: registrationSetting, isLoading: settingLoading } = useQuery({
    queryKey: ["platform-settings", "registration_code_required"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("*")
        .eq("key", "registration_code_required")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: isSuperAdmin,
  });

  const registrationRequired = parseSettingBoolean(registrationSetting?.value, true);

  const toggleRegistrationRequiredMutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      await savePlatformSetting(
        "registration_code_required",
        enabled,
        "When enabled, new users must enter a valid registration code before signing up",
      );
      return enabled;
    },
    onMutate: async (enabled) => {
      await queryClient.cancelQueries({
        queryKey: ["platform-settings", "registration_code_required"],
      });
      const previous = queryClient.getQueryData<{ key: string; value: unknown }>([
        "platform-settings",
        "registration_code_required",
      ]);
      queryClient.setQueryData(["platform-settings", "registration_code_required"], {
        key: "registration_code_required",
        value: enabled,
      });
      return { previous };
    },
    onSuccess: (enabled) => {
      toast({
        title: enabled ? "Registration code required" : "Open registration enabled",
        description: enabled
          ? "New users must enter a valid code before signing up."
          : "Users can sign up with phone number only — no code needed.",
      });
      queryClient.invalidateQueries({
        queryKey: ["platform-settings", "registration_code_required"],
      });
      queryClient.invalidateQueries({ queryKey: ["platform-defaults"] });
    },
    onError: (error: Error, _enabled, context) => {
      if (context?.previous !== undefined) {
        queryClient.setQueryData(
          ["platform-settings", "registration_code_required"],
          context.previous,
        );
      }
      toast({
        title: "Could not save setting",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const expiresAt = expiresIn
        ? new Date(Date.now() + parseInt(expiresIn) * 24 * 60 * 60 * 1000).toISOString()
        : null;

      const { error } = await supabase.from("admin_promotion_codes").insert({
        code: newCode.toUpperCase().replace(/[^A-Z0-9]/g, ""),
        created_by: user?.id,
        max_uses: parseInt(maxUses) || 1,
        expires_at: expiresAt,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Registration code created" });
      setCreateDialogOpen(false);
      setNewCode("");
      setMaxUses("10");
      setExpiresIn("30");
      queryClient.invalidateQueries({ queryKey: ["admin-promotion-codes"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error creating code",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const toggleMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      const { error } = await supabase
        .from("admin_promotion_codes")
        .update({ is_active: isActive })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-promotion-codes"] });
    },
  });

  const reactivateMutation = useMutation({
    mutationFn: async ({ id, days }: { id: string; days: number }) => {
      const newExpiry = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const { error } = await supabase
        .from("admin_promotion_codes")
        .update({ expires_at: newExpiry, is_active: true })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Code reactivated", description: "Expiry extended by 30 days." });
      queryClient.invalidateQueries({ queryKey: ["admin-promotion-codes"] });
    },
    onError: (error: Error) => {
      toast({ title: "Error reactivating code", description: error.message, variant: "destructive" });
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("admin_promotion_codes").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Code deleted" });
      queryClient.invalidateQueries({ queryKey: ["admin-promotion-codes"] });
    },
    onError: (error: Error) => {
      toast({
        title: "Error deleting code",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const stats = useMemo(() => {
    const list = codes || [];
    const active = list.filter((c) => c.is_active && !isCodeExpired(c)).length;
    const totalUses = list.reduce((sum, c) => sum + (c.uses_count || 0), 0);
    const expired = list.filter((c) => isCodeExpired(c)).length;
    return {
      total: list.length,
      active,
      totalUses,
      expired,
    };
  }, [codes]);

  const filteredCodes = useMemo(() => {
    if (!codes) return [];
    if (!search.trim()) return codes;
    const q = search.toLowerCase();
    return codes.filter((c) => c.code.toLowerCase().includes(q));
  }, [codes, search]);

  const copyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(code);
    setTimeout(() => setCopiedCode(null), 2000);
    toast({ title: "Code copied!" });
  };

  const generateRandomCode = () => {
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
    let result = "";
    for (let i = 0; i < 8; i++) {
      result += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setNewCode(result);
  };

  const getStatusBadge = (code: PromoCode) => {
    const expired = isCodeExpired(code);
    const maxedOut = code.uses_count >= code.max_uses;

    if (expired) {
      return (
        <span className="orders-status-badge orders-badge--failed">
          <XCircle className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
          Expired
        </span>
      );
    }
    if (maxedOut) {
      return (
        <span className="orders-status-badge orders-badge--muted">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
          Maxed out
        </span>
      );
    }
    if (code.is_active) {
      return (
        <span className="orders-status-badge orders-badge--completed">
          <Check className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
          Active
        </span>
      );
    }
    return (
      <span className="orders-status-badge orders-badge--pending">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
        Inactive
      </span>
    );
  };

  if (!isSuperAdmin) {
    return (
      <div className="wallet-sneat-page flex min-h-[400px] items-center justify-center pb-20 md:pb-8">
        <div className="wallet-history-card max-w-md p-8 text-center">
          <XCircle className="mx-auto mb-4 h-12 w-12 text-red-500" />
          <h2 className="text-xl font-extrabold text-[#233446]">Access Denied</h2>
          <p className="mt-2 text-sm text-[#697a8d]">Only Super Admins can manage registration codes.</p>
        </div>
      </div>
    );
  }

  const statCards = [
    {
      label: "Total Codes",
      value: String(stats.total),
      meta: `${stats.active} currently active`,
      icon: Key,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "All",
    },
    {
      label: "Active Codes",
      value: String(stats.active),
      meta: "Ready to share",
      icon: Check,
      cardClass: "border-emerald-200 from-emerald-50 to-white",
      accentClass: "bg-emerald-500",
      chip: "Live",
    },
    {
      label: "Total Uses",
      value: String(stats.totalUses),
      meta: "Successful sign-ups",
      icon: Users,
      cardClass: "border-sky-200 from-sky-50 to-white",
      accentClass: "bg-sky-500",
      chip: "Uses",
    },
    {
      label: "Expired",
      value: String(stats.expired),
      meta: stats.expired > 0 ? "Needs reactivation" : "All codes valid",
      icon: Calendar,
      cardClass: "border-rose-200 from-rose-50 to-white",
      accentClass: "bg-rose-500",
      chip: "Alert",
    },
  ];

  return (
    <div className="orders-sneat-page wallet-topups-page registration-codes-page pb-20 md:pb-8">
      <div className="orders-heading">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f97316]/20 bg-[#f97316]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#f97316]">
            <Ticket className="h-3.5 w-3.5" />
            Registration Codes
          </div>
          <p className="text-sm text-[#697a8d] mt-2">
            Manage registration codes and control whether new users need a code to sign up.
          </p>
        </div>
        <div className="orders-heading-actions flex-wrap w-full sm:w-auto">
          <Button
            className="h-10 flex-1 sm:flex-none rounded-lg bg-[#f97316] hover:bg-[#ea580c] text-white"
            onClick={() => setCreateDialogOpen(true)}
          >
            <Plus className="h-4 w-4 mr-2" />
            Create Code
          </Button>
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
            <div key={stat.label} className={cn("wallet-topups-stat-card bg-gradient-to-br", stat.cardClass)}>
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
              <p className="mt-1 text-xs font-medium text-[#697a8d]">{stat.meta}</p>
            </div>
          );
        })}
      </div>

      <div className="registration-signup-policy-card mb-4">
        <div className="registration-signup-policy-card__backdrop" aria-hidden="true">
          <div className="registration-signup-policy-card__gradient" />
        </div>
        <div className="registration-signup-policy-card__body">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <div className="registration-signup-policy-card__icon">
                <Key className="h-5 w-5" />
              </div>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="text-base font-bold text-white">Require code at sign-up</h3>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide",
                      registrationRequired
                        ? "bg-[#ffedd5] text-[#9a3412]"
                        : "bg-white/15 text-orange-100",
                    )}
                  >
                    {registrationRequired ? "Required" : "Open"}
                  </span>
                </div>
                <p className="mt-1.5 text-sm leading-relaxed text-orange-100/85">
                  {registrationRequired
                    ? "New users must enter a valid registration code before creating an account."
                    : "Open registration — users can sign up with phone number only, no code needed."}
                </p>
              </div>
            </div>
            {settingLoading ? (
              <Loader2 className="h-5 w-5 shrink-0 animate-spin text-[#fdba74]" />
            ) : (
              <div className="flex shrink-0 items-center gap-3 rounded-xl border border-white/15 bg-black/15 px-3 py-2 backdrop-blur-sm">
                <span className="text-xs font-semibold text-orange-100">
                  {registrationRequired ? "Code required" : "No code needed"}
                </span>
                <Switch
                  checked={registrationRequired}
                  onCheckedChange={(checked) => toggleRegistrationRequiredMutation.mutate(checked)}
                  disabled={toggleRegistrationRequiredMutation.isPending}
                  className="registration-signup-policy-switch"
                />
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="wallet-history-card">
        <div className="flex flex-col gap-1 border-b border-[#e6e9ef] px-4 py-4 sm:px-6">
          <h3 className="text-base font-extrabold text-[#233446]">All Registration Codes</h3>
          <p className="text-sm text-[#697a8d]">Share these codes with people who should register as users.</p>
        </div>

        <div className="wallet-topups-toolbar">
          <div className="wallet-topups-search">
            <Search />
            <input
              type="search"
              placeholder="Search by code..."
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

        <div className="wallet-table-wrap">
          <table className="wallet-table">
            <thead>
              <tr>
                <th>Code</th>
                <th>Uses</th>
                <th>Expires</th>
                <th>Status</th>
                <th>Actions</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                Array.from({ length: 4 }).map((_, i) => (
                  <tr key={i}>
                    {Array.from({ length: 5 }).map((_, j) => (
                      <td key={j}>
                        <Skeleton className="h-4 w-full" />
                      </td>
                    ))}
                  </tr>
                ))
              ) : filteredCodes.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-16 text-center">
                    <div className="mx-auto flex max-w-sm flex-col items-center gap-3 text-[#697a8d]">
                      <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f97316]/10 text-[#f97316]">
                        <Key className="h-7 w-7 opacity-80" />
                      </div>
                      <div>
                        <p className="font-extrabold text-[#233446]">
                          {search.trim() ? "No codes match your search" : "No registration codes yet"}
                        </p>
                        <p className="mt-1 text-sm">
                          {search.trim()
                            ? "Try a different code or clear the search."
                            : "Create your first invite code to onboard new sellers."}
                        </p>
                      </div>
                      {!search.trim() && (
                        <Button
                          className="mt-1 rounded-lg bg-[#f97316] hover:bg-[#ea580c]"
                          onClick={() => setCreateDialogOpen(true)}
                        >
                          <Plus className="h-4 w-4 mr-2" />
                          Create Code
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ) : (
                filteredCodes.map((code) => {
                  const expired = isCodeExpired(code);
                  const maxedOut = code.uses_count >= code.max_uses;
                  const usagePercent = Math.min(100, Math.round((code.uses_count / code.max_uses) * 100));

                  return (
                    <tr key={code.id} className="reg-code-row">
                      <td data-label="Code" className="reg-code-cell">
                        <div className="flex w-full items-center gap-2">
                          <code className="wallet-mono-cell flex-1 rounded-md bg-[#f5f5f9] px-2 py-1.5 text-sm font-bold text-[#233446] break-all">
                            {code.code}
                          </code>
                          <button
                            type="button"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#697a8d] hover:bg-[#f5f5f9]"
                            onClick={() => copyCode(code.code)}
                            aria-label={`Copy ${code.code}`}
                          >
                            {copiedCode === code.code ? (
                              <Check className="h-4 w-4 text-emerald-600" />
                            ) : (
                              <Copy className="h-4 w-4" />
                            )}
                          </button>
                        </div>
                      </td>
                      <td data-label="Uses" className="reg-code-uses-cell">
                        <div className="w-full min-w-0">
                          <p className="font-extrabold text-[#233446]">
                            {code.uses_count} / {code.max_uses}
                          </p>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[#e6e9ef]">
                            <div
                              className={cn(
                                "h-full rounded-full transition-all",
                                maxedOut ? "bg-rose-500" : usagePercent >= 80 ? "bg-amber-500" : "bg-[#f97316]",
                              )}
                              style={{ width: `${usagePercent}%` }}
                            />
                          </div>
                        </div>
                      </td>
                      <td data-label="Expires">
                        {code.expires_at ? (
                          <div className="flex items-center gap-2 text-sm">
                            <Calendar className="h-4 w-4 shrink-0 text-[#697a8d]" />
                            <span className={expired ? "font-semibold text-rose-600" : "text-[#566a7f]"}>
                              {format(new Date(code.expires_at), "MMM d, yyyy")}
                            </span>
                          </div>
                        ) : (
                          <span className="text-sm text-[#697a8d]">Never</span>
                        )}
                      </td>
                      <td data-label="Status">{getStatusBadge(code)}</td>
                      <td data-label="Actions" className="reg-code-actions-cell">
                        <div className="reg-code-actions">
                          {expired ? (
                            <button
                              type="button"
                              className="wallet-topups-credit-btn border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                              onClick={() => reactivateMutation.mutate({ id: code.id, days: 30 })}
                              disabled={reactivateMutation.isPending}
                            >
                              {reactivateMutation.isPending ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" />
                              )}
                              Reactivate
                            </button>
                          ) : (
                            <div className="reg-code-toggle flex w-full items-center justify-between gap-2 rounded-lg border border-[#e6e9ef] bg-[#fafbfc] px-3 py-2 sm:w-auto sm:justify-start">
                              <span className="text-xs font-semibold text-[#697a8d]">Active</span>
                              <Switch
                                checked={code.is_active}
                                onCheckedChange={(checked) =>
                                  toggleMutation.mutate({ id: code.id, isActive: checked })
                                }
                                disabled={maxedOut}
                              />
                            </div>
                          )}
                          <button
                            type="button"
                            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-rose-200 bg-rose-50 text-rose-600 hover:bg-rose-100"
                            onClick={() => {
                              if (confirm("Delete this registration code?")) {
                                deleteMutation.mutate(code.id);
                              }
                            }}
                            aria-label={`Delete ${code.code}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="h-5 w-5 text-[#f97316]" />
              Create Registration Code
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Code</Label>
              <div className="flex gap-2">
                <Input
                  placeholder="ADMIN2024"
                  value={newCode}
                  onChange={(e) => setNewCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
                  className="font-mono"
                />
                <Button type="button" variant="outline" onClick={generateRandomCode}>
                  Generate
                </Button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Max Uses</Label>
                <Input type="number" min="1" value={maxUses} onChange={(e) => setMaxUses(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label>Expires In (days)</Label>
                <Input
                  type="number"
                  min="1"
                  placeholder="Leave empty for no expiry"
                  value={expiresIn}
                  onChange={(e) => setExpiresIn(e.target.value)}
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-[#f97316] hover:bg-[#ea580c]"
              onClick={() => createMutation.mutate()}
              disabled={!newCode || createMutation.isPending}
            >
              {createMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Create Code
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function isCodeExpired(code: PromoCode) {
  return Boolean(code.expires_at && new Date(code.expires_at) < new Date());
}
