import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { Trophy, Medal, Award, TrendingUp, Users, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";

interface LeaderboardEntry {
  id: string;
  full_name: string | null;
  avatar_url: string | null;
  transactions: number;
  volume: number;
  rank: number;
}

interface AdminLeaderboardProps {
  className?: string;
  limit?: number;
  showTitle?: boolean;
}

interface LeaderboardData {
  topEntries: LeaderboardEntry[];
  currentUserEntry: LeaderboardEntry | null;
  totalAdmins: number;
}

export function AdminLeaderboard({ className, limit = 10, showTitle = true }: AdminLeaderboardProps) {
  const { user, role } = useAuth();
  const [period, setPeriod] = useState<"30d" | "7d">("30d");

  const { data, isLoading } = useQuery({
    queryKey: ["admin-leaderboard", period, limit, user?.id],
    queryFn: async (): Promise<LeaderboardData> => {
      // Calculate the date filter based on period
      const now = new Date();
      const startDate = new Date();
      if (period === "7d") {
        startDate.setDate(now.getDate() - 7);
      } else {
        startDate.setDate(now.getDate() - 30);
      }

      // Get all admins
      const { data: admins, error: adminsError } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .eq("role", "admin");

      if (adminsError) throw adminsError;
      if (!admins || admins.length === 0) return { topEntries: [], currentUserEntry: null, totalAdmins: 0 };

      // Get all agents for these admins
      const adminIds = admins.map(a => a.id);
      const { data: agents, error: agentsError } = await supabase
        .from("profiles")
        .select("id, parent_id")
        .eq("role", "agent")
        .in("parent_id", adminIds);

      if (agentsError) throw agentsError;

      // Group agents by admin
      const agentsByAdmin: Record<string, string[]> = {};
      agents?.forEach(agent => {
        if (agent.parent_id) {
          if (!agentsByAdmin[agent.parent_id]) {
            agentsByAdmin[agent.parent_id] = [];
          }
          agentsByAdmin[agent.parent_id].push(agent.id);
        }
      });

      // Get all transactions for all agents within the time period
      const allAgentIds = agents?.map(a => a.id) || [];
      if (allAgentIds.length === 0) {
        // No agents, but still show admins with 0 volume
        const entries = admins.map((admin, idx) => ({
          id: admin.id,
          full_name: admin.full_name,
          avatar_url: admin.avatar_url,
          transactions: 0,
          volume: 0,
          rank: idx + 1,
        }));
        const currentUserEntry = entries.find(e => e.id === user?.id) || null;
        return { 
          topEntries: entries.slice(0, limit), 
          currentUserEntry,
          totalAdmins: admins.length 
        };
      }

      const { data: transactions, error: txError } = await supabase
        .from("transactions")
        .select("user_id, amount")
        .in("user_id", allAgentIds)
        .eq("status", "completed")
        .gte("created_at", startDate.toISOString());

      if (txError) throw txError;

      // Calculate volume per admin
      const adminVolumes: Record<string, { transactions: number; volume: number }> = {};
      transactions?.forEach(tx => {
        // Find which admin this agent belongs to
        const agent = agents?.find(a => a.id === tx.user_id);
        if (agent?.parent_id) {
          if (!adminVolumes[agent.parent_id]) {
            adminVolumes[agent.parent_id] = { transactions: 0, volume: 0 };
          }
          adminVolumes[agent.parent_id].transactions += 1;
          adminVolumes[agent.parent_id].volume += Number(tx.amount);
        }
      });

      // Build leaderboard
      const leaderboard: LeaderboardEntry[] = admins.map(admin => ({
        id: admin.id,
        full_name: admin.full_name,
        avatar_url: admin.avatar_url,
        transactions: adminVolumes[admin.id]?.transactions || 0,
        volume: adminVolumes[admin.id]?.volume || 0,
        rank: 0,
      }));

      // Sort by volume and assign ranks
      leaderboard.sort((a, b) => b.volume - a.volume);
      leaderboard.forEach((entry, idx) => {
        entry.rank = idx + 1;
      });

      // Find current user's entry (before slicing)
      const currentUserEntry = leaderboard.find(e => e.id === user?.id) || null;

      return { 
        topEntries: leaderboard.slice(0, limit), 
        currentUserEntry,
        totalAdmins: admins.length 
      };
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

  const isAdmin = role === "admin";
  const currentUserEntry = data?.currentUserEntry;
  const isCurrentUserInTop = data?.topEntries?.some(e => e.id === user?.id);

  if (isLoading) {
    return (
      <Card className={cn("glass", className)}>
        {showTitle && (
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Trophy className="h-5 w-5 text-primary" />
              Top Performing Admins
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
                Top Performing Admins
              </CardTitle>
              <CardDescription>Admin sales leaderboard</CardDescription>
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
        {/* Current Admin's Position Banner - Only show for admins */}
        {isAdmin && currentUserEntry && (
          <div className="mb-4 p-3 rounded-lg bg-gradient-to-r from-primary/10 to-primary/5 border border-primary/20">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="h-10 w-10 rounded-full bg-primary/20 flex items-center justify-center">
                  <MapPin className="h-5 w-5 text-primary" />
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">Your Position</p>
                  <p className="text-xs text-muted-foreground">
                    Out of {data?.totalAdmins || 0} admins
                  </p>
                </div>
              </div>
              <div className="text-right">
                <div className="flex items-center gap-2">
                  {getRankIcon(currentUserEntry.rank)}
                  <span className="text-2xl font-bold text-primary">
                    #{currentUserEntry.rank}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">
                  {formatVolume(currentUserEntry.volume)} volume
                </p>
              </div>
            </div>
          </div>
        )}

        {!data?.topEntries || data.topEntries.length === 0 ? (
          <div className="py-8 text-center">
            <Users className="h-12 w-12 text-muted-foreground mx-auto mb-3" />
            <p className="text-muted-foreground">No leaderboard data yet</p>
            <p className="text-xs text-muted-foreground mt-1">Admins will appear here once they have agent transactions</p>
          </div>
        ) : (
          <div className="space-y-2">
            {data.topEntries.map((entry, index) => {
              const isCurrentUser = entry.id === user?.id;
              
              return (
                <div
                  key={entry.id}
                  className={cn(
                    "flex items-center gap-3 p-2 rounded-lg transition-colors",
                    isCurrentUser && "bg-primary/10 border border-primary/20",
                    index < 3 && !isCurrentUser && "bg-muted/50"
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

            {/* Show current user at bottom if not in top list */}
            {isAdmin && currentUserEntry && !isCurrentUserInTop && (
              <>
                <div className="flex items-center gap-2 py-2">
                  <div className="flex-1 border-t border-dashed border-muted-foreground/30" />
                  <span className="text-xs text-muted-foreground">Your position</span>
                  <div className="flex-1 border-t border-dashed border-muted-foreground/30" />
                </div>
                <div
                  className="flex items-center gap-3 p-2 rounded-lg bg-primary/10 border border-primary/20"
                >
                  <div className="flex items-center justify-center w-8">
                    {getRankIcon(currentUserEntry.rank)}
                  </div>
                  
                  <Avatar className="h-9 w-9">
                    <AvatarImage src={currentUserEntry.avatar_url || undefined} />
                    <AvatarFallback className="text-xs">
                      {currentUserEntry.full_name?.charAt(0) || "?"}
                    </AvatarFallback>
                  </Avatar>
                  
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="font-medium text-sm truncate">
                        {currentUserEntry.full_name || "Anonymous"}
                      </p>
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">You</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {currentUserEntry.transactions} transactions
                    </p>
                  </div>
                  
                  <div className="text-right">
                    <Badge className="text-xs">
                      <TrendingUp className="h-3 w-3 mr-1" />
                      {formatVolume(currentUserEntry.volume)}
                    </Badge>
                  </div>
                </div>
              </>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}

// Export a hook for getting admin position data
export function useAdminLeaderboardPosition(period: "30d" | "7d" = "30d") {
  const { user, role } = useAuth();
  
  return useQuery({
    queryKey: ["admin-position", period, user?.id],
    queryFn: async () => {
      if (role !== "admin") return null;
      
      const now = new Date();
      const startDate = new Date();
      if (period === "7d") {
        startDate.setDate(now.getDate() - 7);
      } else {
        startDate.setDate(now.getDate() - 30);
      }

      // Get all admins
      const { data: admins, error: adminsError } = await supabase
        .from("profiles")
        .select("id, full_name, avatar_url")
        .eq("role", "admin");

      if (adminsError) throw adminsError;
      if (!admins || admins.length === 0) return null;

      // Get all agents for these admins
      const adminIds = admins.map(a => a.id);
      const { data: agents, error: agentsError } = await supabase
        .from("profiles")
        .select("id, parent_id")
        .eq("role", "agent")
        .in("parent_id", adminIds);

      if (agentsError) throw agentsError;

      const allAgentIds = agents?.map(a => a.id) || [];
      
      // Calculate volumes
      const adminVolumes: Record<string, number> = {};
      
      if (allAgentIds.length > 0) {
        const { data: transactions, error: txError } = await supabase
          .from("transactions")
          .select("user_id, amount")
          .in("user_id", allAgentIds)
          .eq("status", "completed")
          .gte("created_at", startDate.toISOString());

        if (txError) throw txError;

        transactions?.forEach(tx => {
          const agent = agents?.find(a => a.id === tx.user_id);
          if (agent?.parent_id) {
            adminVolumes[agent.parent_id] = (adminVolumes[agent.parent_id] || 0) + Number(tx.amount);
          }
        });
      }

      // Sort and find position
      const sorted = admins
        .map(a => ({ id: a.id, volume: adminVolumes[a.id] || 0 }))
        .sort((a, b) => b.volume - a.volume);

      const position = sorted.findIndex(a => a.id === user?.id) + 1;
      const myVolume = adminVolumes[user?.id || ""] || 0;

      return {
        position,
        totalAdmins: admins.length,
        volume: myVolume,
      };
    },
    enabled: !!user && role === "admin",
  });
}
