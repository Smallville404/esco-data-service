import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useQueryClient } from "@tanstack/react-query";

export function useWalletRealtime() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [balance, setBalance] = useState<number | null>(null);
  const [commissionBalance, setCommissionBalance] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchBalance = useCallback(async () => {
    if (!user?.id) return;
    
    const { data, error } = await supabase
      .from("wallets")
      .select("balance, commission_balance")
      .eq("user_id", user.id)
      .single();

    if (!error && data) {
      setBalance(data.balance);
      setCommissionBalance(data.commission_balance ?? 0);
    }
    setIsLoading(false);
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) return;

    // Fetch initial balance
    fetchBalance();

    // Subscribe to realtime updates
    const channel = supabase
      .channel(`wallet-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "wallets",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          console.log("Wallet updated:", payload);
          const newData = payload.new as { balance: number; commission_balance?: number };
          setBalance(newData.balance);
          setCommissionBalance(newData.commission_balance ?? 0);
          
          // Also invalidate React Query cache
          queryClient.invalidateQueries({ queryKey: ["wallet"] });
          queryClient.invalidateQueries({ queryKey: ["wallet", user.id] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [user?.id, fetchBalance, queryClient]);

  return { balance, commissionBalance, isLoading, refetch: fetchBalance };
}
