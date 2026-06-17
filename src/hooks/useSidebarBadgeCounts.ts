import { useEffect } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

export interface SidebarBadgeCounts {
  pendingOrders: number;
  pendingAfaOrders: number;
  pendingUsers: number;
}

const BADGE_QUERY_KEY = ["sidebar-badge-counts"] as const;

async function fetchPendingOrdersCount(): Promise<number> {
  const { count, error } = await supabase
    .from("transactions")
    .select("*", { count: "exact", head: true })
    .eq("type", "purchase")
    .not("plan_id", "is", null)
    .is("trashed_at", null)
    .eq("status", "pending");

  if (error) throw error;
  return count ?? 0;
}

async function fetchPendingAfaOrdersCount(): Promise<number> {
  const { count, error } = await supabase
    .from("afa_orders")
    .select("*", { count: "exact", head: true })
    .eq("status", "pending");

  if (error) throw error;
  return count ?? 0;
}

async function fetchPendingUsersCount(): Promise<number> {
  const { count, error } = await supabase
    .from("profiles")
    .select("*", { count: "exact", head: true })
    .eq("role", "admin")
    .or("is_approved.is.null,is_approved.eq.false");

  if (error) throw error;
  return count ?? 0;
}

export function useSidebarBadgeCounts() {
  const { role } = useAuth();
  const queryClient = useQueryClient();
  const enabled = role === "super_admin";

  const { data } = useQuery({
    queryKey: BADGE_QUERY_KEY,
    queryFn: async (): Promise<SidebarBadgeCounts> => {
      const [pendingOrders, pendingAfaOrders, pendingUsers] = await Promise.all([
        fetchPendingOrdersCount(),
        fetchPendingAfaOrdersCount(),
        fetchPendingUsersCount(),
      ]);
      return { pendingOrders, pendingAfaOrders, pendingUsers };
    },
    enabled,
    refetchInterval: 60_000,
    staleTime: 30_000,
  });

  useEffect(() => {
    if (!enabled) return;

    const invalidate = () => {
      queryClient.invalidateQueries({ queryKey: BADGE_QUERY_KEY });
    };

    const channel = supabase
      .channel("sidebar-badge-counts")
      .on("postgres_changes", { event: "*", schema: "public", table: "transactions" }, invalidate)
      .on("postgres_changes", { event: "*", schema: "public", table: "afa_orders" }, invalidate)
      .on("postgres_changes", { event: "*", schema: "public", table: "profiles" }, invalidate)
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [enabled, queryClient]);

  return {
    pendingOrders: data?.pendingOrders ?? 0,
    pendingAfaOrders: data?.pendingAfaOrders ?? 0,
    pendingUsers: data?.pendingUsers ?? 0,
  };
}
