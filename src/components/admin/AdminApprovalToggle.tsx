import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { ShieldCheck, Loader2 } from "lucide-react";

export function AdminApprovalToggle() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();

  const { data: setting, isLoading } = useQuery({
    queryKey: ["platform-settings", "admin_approval_required"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("*")
        .eq("key", "admin_approval_required")
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: profile?.role === "super_admin",
  });

  const toggleMutation = useMutation({
    mutationFn: async (enabled: boolean) => {
      const { error } = await supabase
        .from("platform_settings")
        .update({ value: enabled })
        .eq("key", "admin_approval_required");
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Setting updated", description: "User approval requirement has been updated." });
      queryClient.invalidateQueries({ queryKey: ["platform-settings", "admin_approval_required"] });
      queryClient.invalidateQueries({ queryKey: ["platform-defaults"] });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  if (profile?.role !== "super_admin") return null;

  const isEnabled = setting?.value === true || setting?.value === "true";

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ShieldCheck className="h-5 w-5" />
          User Approval Requirement
        </CardTitle>
        <CardDescription>
          Control whether new user accounts require your approval before accessing the platform
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-4">
            <Loader2 className="h-5 w-5 animate-spin" />
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div className="space-y-0.5">
              <Label htmlFor="admin-approval" className="text-base">
                Require approval for new users
              </Label>
              <p className="text-sm text-muted-foreground">
                {isEnabled
                  ? "New users must be approved before they can access the platform"
                  : "New users can access the platform immediately after registration"}
              </p>
            </div>
            <Switch
              id="admin-approval"
              checked={isEnabled}
              onCheckedChange={(checked) => toggleMutation.mutate(checked)}
              disabled={toggleMutation.isPending}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
