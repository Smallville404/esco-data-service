import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Wallet, ShoppingBag, TrendingUp, Loader2 } from "lucide-react";
import { format, startOfMonth } from "date-fns";

export function AccountActivitySummary() {
  const { user, profile } = useAuth();
  const { data, isLoading } = useQuery({
    queryKey: ["account-activity-summary", user?.id],
    queryFn: async () => {
      const monthStart = startOfMonth(new Date()).toISOString();

      // Get wallet balance
      const { data: wallet } = await supabase
        .from("wallets")
        .select("balance")
        .eq("user_id", user?.id)
        .maybeSingle();

      // Get orders this month
      const { count: ordersCount } = await supabase
        .from("transactions")
        .select("id", { count: "exact", head: true })
        .eq("user_id", user?.id)
        .eq("type", "purchase")
        .gte("created_at", monthStart);

      // Get total spent this month
      const { data: spentData } = await supabase
        .from("transactions")
        .select("amount")
        .eq("user_id", user?.id)
        .eq("type", "purchase")
        .gte("created_at", monthStart);

      const totalSpent = spentData?.reduce((sum, t) => sum + (t.amount || 0), 0) || 0;

      return {
        balance: wallet?.balance || 0,
        ordersThisMonth: ordersCount || 0,
        totalSpent,
      };
    },
    enabled: !!user?.id,
  });

  if (isLoading) {
    return (
      <Card className="glass">
        <CardContent className="py-6 flex justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass overflow-hidden">
      <CardContent className="p-0">
        <div className="grid grid-cols-3 divide-x divide-border">
          {/* Wallet Balance */}
          <div className="p-4 text-center">
            <div className="flex justify-center mb-2">
              <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center">
                <Wallet className="h-5 w-5 text-primary" />
              </div>
            </div>
            <p className="text-xs text-muted-foreground mb-1">Balance</p>
            <p className="font-bold text-lg">
              GHS {data?.balance?.toFixed(2) || "0.00"}
            </p>
          </div>

          {/* Orders This Month */}
          <div className="p-4 text-center">
            <div className="flex justify-center mb-2">
              <div className="h-10 w-10 rounded-full bg-success/10 flex items-center justify-center">
                <ShoppingBag className="h-5 w-5 text-success" />
              </div>
            </div>
            <p className="text-xs text-muted-foreground mb-1">Orders ({format(new Date(), "MMM")})</p>
            <p className="font-bold text-lg">{data?.ordersThisMonth || 0}</p>
          </div>

          {/* Total Spent */}
          <div className="p-4 text-center">
            <div className="flex justify-center mb-2">
              <div className="h-10 w-10 rounded-full bg-warning/10 flex items-center justify-center">
                <TrendingUp className="h-5 w-5 text-warning" />
              </div>
            </div>
            <p className="text-xs text-muted-foreground mb-1">Spent ({format(new Date(), "MMM")})</p>
            <p className="font-bold text-lg">
              GHS {data?.totalSpent?.toFixed(2) || "0.00"}
            </p>
          </div>
        </div>

      </CardContent>
    </Card>
  );
}
