import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "@/hooks/use-toast";
import { Copy, User, Key, Settings, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { format } from "date-fns";

interface PromoCode {
  id: string;
  code: string;
  uses_count: number;
  max_uses: number | null;
  expires_at: string | null;
  is_active: boolean;
  created_at: string;
}

export function SuperAdminDeveloper() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();

  const { data: promoCodes, isLoading: codesLoading } = useQuery({
    queryKey: ["super-admin-promo-codes", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_promotion_codes")
        .select("*")
        .eq("created_by", user?.id)
        .order("created_at", { ascending: false })
        .limit(5);
      if (error) throw error;
      return data as PromoCode[];
    },
    enabled: !!user?.id && profile?.role === "super_admin",
  });

  const { data: platformStats } = useQuery({
    queryKey: ["platform-stats"],
    queryFn: async () => {
      const [{ count: totalUsers }, { count: totalAdmins }, { count: totalAgents }] = await Promise.all([
        supabase.from("profiles").select("*", { count: "exact", head: true }),
        supabase.from("profiles").select("*", { count: "exact", head: true }).eq("role", "admin"),
        supabase.from("profiles").select("*", { count: "exact", head: true }).eq("role", "agent"),
      ]);
      return { totalUsers, totalAdmins, totalAgents };
    },
    enabled: profile?.role === "super_admin",
  });

  const generateCodeMutation = useMutation({
    mutationFn: async (isSuperAdmin: boolean) => {
      const prefix = isSuperAdmin ? "SA_" : "";
      const randomPart = Math.random().toString(36).substring(2, 8).toUpperCase();
      const newCode = prefix + randomPart;

      const { error } = await supabase.from("admin_promotion_codes").insert({
        code: newCode,
        created_by: user?.id,
        max_uses: 1,
        is_active: true,
      });
      if (error) throw error;
      return newCode;
    },
    onSuccess: (code) => {
      toast({ title: "Code Generated", description: `New registration code: ${code}` });
      queryClient.invalidateQueries({ queryKey: ["super-admin-promo-codes"] });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deactivateCodeMutation = useMutation({
    mutationFn: async (codeId: string) => {
      const { error } = await supabase
        .from("admin_promotion_codes")
        .update({ is_active: false })
        .eq("id", codeId);
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Code Deactivated" });
      queryClient.invalidateQueries({ queryKey: ["super-admin-promo-codes"] });
    },
  });

  const copyToClipboard = (text: string, label: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copied!", description: `${label} copied to clipboard` });
  };

  return (
    <div className="space-y-6">
      {/* Super Admin ID */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <User className="h-5 w-5" />
            Your Super Admin ID
          </CardTitle>
          <CardDescription>
            Your unique identifier for system operations
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center gap-2">
            <div className="flex-1 p-4 bg-muted/50 rounded-lg border border-border font-mono text-sm break-all">
              {user?.id}
            </div>
            <Button
              variant="outline"
              size="icon"
              onClick={() => copyToClipboard(user?.id || "", "Super Admin ID")}
            >
              <Copy className="h-4 w-4" />
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Platform Stats */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Settings className="h-5 w-5" />
            Platform Overview
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-3 gap-4">
            <div className="text-center p-4 rounded-lg bg-primary/5 border border-primary/10">
              <p className="text-2xl font-bold text-primary">{platformStats?.totalUsers ?? 0}</p>
              <p className="text-xs text-muted-foreground">Total Users</p>
            </div>
            <div className="text-center p-4 rounded-lg bg-success/5 border border-success/10">
              <p className="text-2xl font-bold text-success">{platformStats?.totalAdmins ?? 0}</p>
              <p className="text-xs text-muted-foreground">Admins</p>
            </div>
            <div className="text-center p-4 rounded-lg bg-warning/5 border border-warning/10">
              <p className="text-2xl font-bold text-warning">{platformStats?.totalAgents ?? 0}</p>
              <p className="text-xs text-muted-foreground">Agents</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Registration Codes Management */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Key className="h-5 w-5" />
            Quick Registration Codes
          </CardTitle>
          <CardDescription>
            Generate codes to onboard new admins or super admins
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex gap-2">
            <Button
              variant="default"
              onClick={() => generateCodeMutation.mutate(false)}
              disabled={generateCodeMutation.isPending}
              className="flex-1"
            >
              {generateCodeMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
              ) : (
                <RefreshCw className="h-4 w-4 mr-2" />
              )}
              Generate Admin Code
            </Button>
            <Button
              variant="outline"
              onClick={() => generateCodeMutation.mutate(true)}
              disabled={generateCodeMutation.isPending}
              className="flex-1"
            >
              Generate Super Admin Code
            </Button>
          </div>

          {codesLoading ? (
            <div className="flex justify-center py-4">
              <Loader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : promoCodes && promoCodes.length > 0 ? (
            <div className="space-y-2">
              <p className="text-xs text-muted-foreground">Recent codes:</p>
              {promoCodes.map((code) => (
                <div
                  key={code.id}
                  className="flex items-center justify-between p-3 rounded-lg bg-muted/30 border border-border/50"
                >
                  <div className="flex items-center gap-3">
                    <code className="font-mono font-bold text-primary">{code.code}</code>
                    <Badge variant={code.is_active ? "default" : "secondary"}>
                      {code.is_active ? "Active" : "Used"}
                    </Badge>
                    {code.code.startsWith("SA_") && (
                      <Badge variant="outline" className="text-destructive border-destructive">
                        Super Admin
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground">
                      {code.uses_count}/{code.max_uses ?? "∞"}
                    </span>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => copyToClipboard(code.code, "Code")}
                    >
                      <Copy className="h-3 w-3" />
                    </Button>
                    {code.is_active && (
                      <Button
                        size="icon"
                        variant="ghost"
                        className="text-destructive hover:bg-destructive/10"
                        onClick={() => deactivateCodeMutation.mutate(code.id)}
                      >
                        <Trash2 className="h-3 w-3" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <p className="text-sm text-muted-foreground text-center py-4">
              No registration codes created yet
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}