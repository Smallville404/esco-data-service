import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  Users,
  UserCheck,
  UserPlus,
  TrendingUp,
  DollarSign,
  Percent,
  Clock,
  CheckCircle2,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

interface ReferralStats {
  total_referrals: number;
  active_referrals: number;
  pending_referrals: number;
  converted_referrals: number;
  total_transactions: number;
  total_volume: number;
  conversion_rate: number;
}

interface ReferralEntry {
  id: string;
  referred_id: string;
  referred_name: string | null;
  referred_email: string;
  referral_type: string;
  status: string;
  first_transaction_at: string | null;
  total_transactions: number;
  total_volume: number;
  created_at: string;
}

interface ReferralAnalyticsProps {
  className?: string;
}

export function ReferralAnalytics({ className }: ReferralAnalyticsProps) {
  const { user } = useAuth();

  const { data, isLoading } = useQuery({
    queryKey: ["referral-analytics", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_referral_analytics", {
        p_user_id: null, // Uses auth.uid() in the function
      });

      if (error) throw error;
      
      const result = data as unknown as {
        success: boolean;
        error?: string;
        stats: ReferralStats;
        referrals: ReferralEntry[];
      };
      
      if (!result.success) throw new Error(result.error || "Failed to load analytics");
      
      return result;
    },
    enabled: !!user,
  });

  const formatCurrency = (amount: number) => {
    if (amount >= 1000000) return `GH₵${(amount / 1000000).toFixed(1)}M`;
    if (amount >= 1000) return `GH₵${(amount / 1000).toFixed(1)}K`;
    return `GH₵${amount.toFixed(2)}`;
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "active":
        return (
          <Badge className="bg-green-500/10 text-green-500 border-green-500/20">
            <CheckCircle2 className="h-3 w-3 mr-1" />
            Active
          </Badge>
        );
      case "pending":
        return (
          <Badge variant="secondary" className="bg-yellow-500/10 text-yellow-600 border-yellow-500/20">
            <Clock className="h-3 w-3 mr-1" />
            Pending
          </Badge>
        );
      default:
        return (
          <Badge variant="secondary" className="bg-muted">
            <XCircle className="h-3 w-3 mr-1" />
            Inactive
          </Badge>
        );
    }
  };

  if (isLoading) {
    return (
      <Card className={cn("glass", className)}>
        <CardHeader>
          <CardTitle>Referral Analytics</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
            {[...Array(4)].map((_, i) => (
              <Skeleton key={i} className="h-24" />
            ))}
          </div>
          <div className="space-y-3">
            {[...Array(3)].map((_, i) => (
              <Skeleton key={i} className="h-16" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  const stats = data?.stats;
  const referrals = data?.referrals || [];

  return (
    <Card className={cn("glass", className)}>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5 text-primary" />
          Referral Analytics
        </CardTitle>
        <CardDescription>
          Track your referral performance and conversions
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Stats Grid */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="p-4 rounded-xl bg-muted/30 border">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <UserPlus className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats?.total_referrals || 0}</p>
                <p className="text-xs text-muted-foreground">Total Referrals</p>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-muted/30 border">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-green-500/10 flex items-center justify-center">
                <UserCheck className="h-5 w-5 text-green-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats?.converted_referrals || 0}</p>
                <p className="text-xs text-muted-foreground">Converted</p>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-muted/30 border">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <DollarSign className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{formatCurrency(stats?.total_volume || 0)}</p>
                <p className="text-xs text-muted-foreground">Total Volume</p>
              </div>
            </div>
          </div>

          <div className="p-4 rounded-xl bg-muted/30 border">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-purple-500/10 flex items-center justify-center">
                <Percent className="h-5 w-5 text-purple-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{stats?.conversion_rate || 0}%</p>
                <p className="text-xs text-muted-foreground">Conversion Rate</p>
              </div>
            </div>
          </div>
        </div>

        {/* Referrals List */}
        <div>
          <h4 className="text-sm font-medium mb-3">Recent Referrals</h4>
          {referrals.length === 0 ? (
            <div className="py-8 text-center border rounded-lg bg-muted/20">
              <Users className="h-10 w-10 text-muted-foreground mx-auto mb-2" />
              <p className="text-muted-foreground">No referrals yet</p>
              <p className="text-xs text-muted-foreground mt-1">
                Share your referral code to start earning
              </p>
            </div>
          ) : (
            <ScrollArea className="h-[300px]">
              <div className="space-y-2">
                {referrals.map((referral) => (
                  <div
                    key={referral.id}
                    className="flex items-center gap-3 p-3 rounded-lg border bg-card hover:bg-muted/30 transition-colors"
                  >
                    <Avatar className="h-9 w-9">
                      <AvatarFallback className="text-xs">
                        {referral.referred_name?.charAt(0) || referral.referred_email?.charAt(0) || "?"}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex-1 min-w-0">
                      <p className="font-medium text-sm truncate">
                        {referral.referred_name || referral.referred_email}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Joined {format(new Date(referral.created_at), "MMM d, yyyy")}
                      </p>
                    </div>

                    <div className="text-right">
                      {getStatusBadge(referral.status)}
                      {referral.total_transactions > 0 && (
                        <p className="text-xs text-muted-foreground mt-1 flex items-center justify-end gap-1">
                          <TrendingUp className="h-3 w-3" />
                          {referral.total_transactions} orders
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
