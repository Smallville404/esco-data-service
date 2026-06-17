import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const COMMISSION_QUERY_KEYS = [
  ["commission-totals"],
  ["storefront-commissions"],
  ["commission-purchase-transactions"],
  ["admin-dashboard-commission-totals"],
  ["admin-storefront-stats"],
  ["my-wallet"],
  ["admin-wallet"],
  ["wallet"],
];

export function useCommissionRealtime(userId?: string) {
  const queryClient = useQueryClient();

  useEffect(() => {
    if (!userId) return;

    const invalidateCommissionQueries = () => {
      COMMISSION_QUERY_KEYS.forEach((queryKey) => {
        queryClient.invalidateQueries({ queryKey });
      });
    };

    const walletChannel = supabase
      .channel(`commission-wallet-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "wallets",
          filter: `user_id=eq.${userId}`,
        },
        invalidateCommissionQueries,
      )
      .subscribe();

    const transactionChannel = supabase
      .channel(`commission-transactions-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "transactions",
          filter: `user_id=eq.${userId}`,
        },
        invalidateCommissionQueries,
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "transactions",
          filter: `user_id=eq.${userId}`,
        },
        invalidateCommissionQueries,
      )
      .subscribe();

    return () => {
      supabase.removeChannel(walletChannel);
      supabase.removeChannel(transactionChannel);
    };
  }, [queryClient, userId]);
}