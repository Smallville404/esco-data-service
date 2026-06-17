import { useState, useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { AlertTriangle, Loader2, Bell } from "lucide-react";

export function LowBalanceAlert() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const [threshold, setThreshold] = useState("10");
  const [isEnabled, setIsEnabled] = useState(true);

  // Only show for agents
  if (role !== "agent") return null;

  const { data: alertSettings, isLoading } = useQuery({
    queryKey: ["low-balance-alert", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("low_balance_alerts")
        .select("*")
        .eq("user_id", user?.id)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id,
  });

  useEffect(() => {
    if (alertSettings) {
      setThreshold(String(alertSettings.threshold));
      setIsEnabled(alertSettings.is_enabled);
    }
  }, [alertSettings]);

  const saveMutation = useMutation({
    mutationFn: async ({ threshold, isEnabled }: { threshold: number; isEnabled: boolean }) => {
      const { error } = await supabase.from("low_balance_alerts").upsert({
        user_id: user?.id,
        threshold,
        is_enabled: isEnabled,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Settings saved", description: "Low balance alert settings updated." });
      queryClient.invalidateQueries({ queryKey: ["low-balance-alert"] });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const handleSave = () => {
    const thresholdNum = parseFloat(threshold);
    if (isNaN(thresholdNum) || thresholdNum < 0) {
      toast({ title: "Invalid threshold", variant: "destructive" });
      return;
    }
    saveMutation.mutate({ threshold: thresholdNum, isEnabled });
  };

  if (isLoading) {
    return (
      <Card className="glass">
        <CardContent className="pt-6 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Bell className="h-5 w-5" />
          Low Balance Alerts
        </CardTitle>
        <CardDescription>
          Get notified when your wallet balance drops below a threshold
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center justify-between">
          <Label htmlFor="alert-enabled" className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 text-warning" />
            Enable Alerts
          </Label>
          <Switch
            id="alert-enabled"
            checked={isEnabled}
            onCheckedChange={setIsEnabled}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="threshold">Alert Threshold (GH₵)</Label>
          <Input
            id="threshold"
            type="number"
            min="0"
            step="1"
            value={threshold}
            onChange={(e) => setThreshold(e.target.value)}
            placeholder="10"
            disabled={!isEnabled}
            className="bg-input"
          />
          <p className="text-xs text-muted-foreground">
            You'll be notified when your balance drops below this amount
          </p>
        </div>

        <Button onClick={handleSave} disabled={saveMutation.isPending}>
          {saveMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
          Save Settings
        </Button>
      </CardContent>
    </Card>
  );
}
