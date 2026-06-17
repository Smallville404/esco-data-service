import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Loader2, UserCheck } from "lucide-react";
import { toast } from "sonner";

export function AgentApprovalToggle() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();

  const { data: approvalSetting, isLoading } = useQuery({
    queryKey: ["admin-agent-approval", user?.id],
    queryFn: async () => {
      if (!user?.id) return false;
      const { data, error } = await supabase
        .from("profiles")
        .select("agent_approval_required")
        .eq("id", user.id)
        .single();
      if (error) return false;
      return data?.agent_approval_required ?? false;
    },
    enabled: role === "admin" && !!user?.id,
  });

  const toggleMutation = useMutation({
    mutationFn: async (newValue: boolean) => {
      if (!user?.id) throw new Error("Not authenticated");
      const { error } = await supabase
        .from("profiles")
        .update({ agent_approval_required: newValue })
        .eq("id", user.id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-agent-approval", user?.id] });
      toast.success("Agent approval setting updated");
    },
    onError: () => {
      toast.error("Failed to update setting");
    },
  });

  if (role !== "admin") return null;

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <UserCheck className="h-5 w-5" />
          Agent Registration Approval
        </CardTitle>
        <CardDescription>
          Control how new agents are onboarded to your business
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <Label htmlFor="agent-approval" className="font-medium">
                Require Admin Approval
              </Label>
              <p className="text-sm text-muted-foreground">
                {approvalSetting
                  ? "New agents must be approved before they can access the dashboard"
                  : "New agents gain immediate access after registration"}
              </p>
            </div>
            <Switch
              id="agent-approval"
              checked={approvalSetting ?? false}
              onCheckedChange={(checked) => toggleMutation.mutate(checked)}
              disabled={toggleMutation.isPending}
            />
          </div>
        )}
      </CardContent>
    </Card>
  );
}
