import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Trophy, Medal, Award, TrendingUp, Users } from "lucide-react";
import { cn } from "@/lib/utils";

interface LeaderboardEntry {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  admin_id: string | null;
  transactions: number;
  volume: number;
  rank: number;
}

interface AgentLeaderboardProps {
  className?: string;
  limit?: number;
  showTitle?: boolean;
}

export function AgentLeaderboard({ className, limit = 10, showTitle = true }: AgentLeaderboardProps) {
  const { user } = useAuth();
  const [period, setPeriod] = useState<"30d" | "7d">("30d");

  const { data, isLoading } = useQuery({
    queryKey: ["agent-leaderboard", period, limit],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("get_agent_leaderboard", {
        p_admin_id: null,
        p_limit: limit,
        p_period: period,
      });

      if (error) throw error;
      
      const result = data as unknown as { success: boolean; data: LeaderboardEntry[]; error?: string };
      if (!result.success) throw new Error(result.error || "Failed to load leaderboard");
      
      return result.data || [];
    },
    enabled: !!user,
  });

  const getRankIcon = (rank: number) => {
    switch (rank) {
      case 1:
        return <Trophy className="h-5 w-5 text-yellow-500" />;
      case 2:
        return <Medal className="h-5 w-5 text-gray-400" />;
      case 3:
        return <Award className="h-5 w-5 text-amber-600" />;
      default:
        return <span className="w-5 h-5 flex items-center justify-center text-sm text-muted-foreground font-medium">{rank}</span>;
    }
  };

  const getRankBadge = (rank: number) => {
    if (rank === 1) return "bg-gradient-to-r from-yellow-500 to-amber-500 text-white border-0";
    if (rank === 2) return "bg-gradient-to-r from-gray-400 to-gray-500 text-white border-0";
    if (rank === 3) return "bg-gradient-to-r from-amber-600 to-orange-500 text-white border-0";
    return "";
  };

  const formatVolume = (volume: number) => {
    if (volume >= 1000000) return `GH₵${(volume / 1000000).toFixed(1)}M`;
    if (volume >= 1000) return `GH₵${(volume / 1000).toFixed(1)}K`;
    return `GH₵${volume.toFixed(2)}`;
  };

  if (isLoading) {
    return (
      <Card className={cn("glass", className)}>
        {showTitle && (
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-primary" />
              Top Performers
            </CardTitle>
          </CardHeader>
        )}
        <CardContent className="space-y-3">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="flex items-center gap-3">
              <Skeleton className="h-10 w-10 rounded-full" />
              <div className="flex-1">
                <Skeleton className="h-4 w-24 mb-1" />
                <Skeleton className="h-3 w-16" />
              </div>
              <Skeleton className="h-6 w-16" />
            </div>
          ))}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={cn("glass", className)}>
      {showTitle && (
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Trophy className="h-5 w-5 text-primary" />
                Top Performers
              </CardTitle>
              <CardDescription>Agent sales leaderboard</CardDescription>
            </div>
            <Tabs value={period} onValueChange={(v) => setPeriod(v as "30d" | "7d")}>
              <TabsList className="h-8">
                <TabsTrigger value="7d" className="text-xs px-3">7 Days</TabsTrigger>
                <TabsTrigger value="30d" className="text-xs px-3">30 Days</TabsTrigger>
              </TabsList>
            </Tabs>
          </div>
        </CardHeader>
      )}
      <CardContent>
        {!data || data.length === 0 ? (
          <div className="py-8 text-center">
            <Users className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No leaderboard data yet</p>
            <p className="text-xs text-muted-foreground mt-1">Complete transactions to appear here</p>
          </div>
        ) : (
          <div className="space-y-2">
            {data.map((entry, index) => {
              const isCurrentUser = entry.id === user?.id;
              
              return (
                <div
                  key={entry.id}
                  className={cn(
                    "flex items-center gap-3 p-2 rounded-lg transition-colors",
                    isCurrentUser && "bg-primary/10 border border-primary/20",
                    index < 3 && "bg-muted/50"
                  )}
                >
                  <div className="flex items-center justify-center w-8">
                    {getRankIcon(entry.rank)}
                  </div>
                  
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={entry.avatar_url || undefined} />
                    <AvatarFallback className="text-xs">
                      {entry.full_name?.charAt(0) || "?"}
                    </AvatarFallback>
                  </Avatar>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-sm truncate">
                        {entry.full_name || "Anonymous"}
                      </p>
                      {isCurrentUser && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0">You</Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {entry.transactions} transactions
                    </p>
                  </div>
                  
                  <div className="text-right">
                    <Badge className={cn("text-xs", getRankBadge(entry.rank))}>
                      <TrendingUp className="h-3 w-3 mr-1" />
                      {formatVolume(entry.volume)}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
