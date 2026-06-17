import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";

export interface Notification {
  id: string;
  type: "order_update" | "wallet_credit" | "wallet_debit" | "system";
  title: string;
  message: string;
  read: boolean;
  created_at: string;
  data?: Record<string, unknown>;
}

export function useNotifications() {
  const { user } = useAuth();
  const { toast } = useToast();
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);

  // Add a notification locally and show toast
  const addNotification = useCallback((notification: Omit<Notification, "id" | "read" | "created_at">) => {
    const newNotification: Notification = {
      ...notification,
      id: crypto.randomUUID(),
      read: false,
      created_at: new Date().toISOString(),
    };

    setNotifications(prev => [newNotification, ...prev.slice(0, 49)]); // Keep last 50
    setUnreadCount(prev => prev + 1);

    // Show toast notification
    toast({
      title: notification.title,
      description: notification.message,
      variant: notification.type === "wallet_credit" ? "default" : undefined,
    });
  }, [toast]);

  // Mark notification as read
  const markAsRead = useCallback((id: string) => {
    setNotifications(prev => 
      prev.map(n => n.id === id ? { ...n, read: true } : n)
    );
    setUnreadCount(prev => Math.max(0, prev - 1));
  }, []);

  // Mark all as read
  const markAllAsRead = useCallback(() => {
    setNotifications(prev => prev.map(n => ({ ...n, read: true })));
    setUnreadCount(0);
  }, []);

  // Listen to transaction changes for order updates
  useEffect(() => {
    if (!user?.id) return;

    const transactionChannel = supabase
      .channel("transaction-notifications")
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "transactions",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const newStatus = payload.new?.status;
          const oldStatus = payload.old?.status;
          
          if (newStatus !== oldStatus) {
            const statusMessages = {
              completed: "Your order has been completed successfully!",
              failed: "Unfortunately, your order could not be processed.",
              pending: "Your order is being processed.",
            };

            addNotification({
              type: "order_update",
              title: `Order ${newStatus === "completed" ? "Completed" : newStatus === "failed" ? "Failed" : "Updated"}`,
              message: statusMessages[newStatus as keyof typeof statusMessages] || "Order status updated",
              data: { transaction_id: payload.new?.id, status: newStatus },
            });
          }
        }
      )
      .subscribe();

    // Listen to wallet changes
    const walletChannel = supabase
      .channel("wallet-notifications")
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "wallets",
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          const newBalance = payload.new?.balance;
          const oldBalance = payload.old?.balance;
          
          if (newBalance !== oldBalance) {
            const diff = newBalance - oldBalance;
            
            if (diff > 0) {
              addNotification({
                type: "wallet_credit",
                title: "Wallet Credited",
                message: `GHâ‚µ${diff.toFixed(2)} has been added to your wallet`,
                data: { amount: diff, new_balance: newBalance },
              });
            } else if (diff < 0) {
              addNotification({
                type: "wallet_debit",
                title: "Wallet Debited",
                message: `GHâ‚µ${Math.abs(diff).toFixed(2)} was deducted from your wallet`,
                data: { amount: Math.abs(diff), new_balance: newBalance },
              });
            }
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(transactionChannel);
      supabase.removeChannel(walletChannel);
    };
  }, [user?.id, addNotification]);

  return {
    notifications,
    unreadCount,
    addNotification,
    markAsRead,
    markAllAsRead,
  };
}

