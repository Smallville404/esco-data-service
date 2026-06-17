import { useEffect, useRef } from "react";
import { supabase } from "@/integrations/supabase/client";

interface NotificationData {
  phone_number?: string;
  user_name?: string;
  amount?: number;
  balance?: number;
  threshold?: number;
  agent_name?: string;
  details?: string;
}

interface NotificationRecord {
  id: string;
  user_id: string;
  type: string;
  title: string;
  message: string;
  data: NotificationData | null;
  read: boolean;
  created_at: string;
}

/**
 * Hook that listens for SMS notification types and triggers the webhook.
 * Uses deduplication to prevent multiple SMS sends.
 */
export function useSmsNotificationListener(userId?: string) {
  const processedNotifications = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!userId) return;

    const channel = supabase
      .channel(`sms-notifications-${userId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "notifications",
          filter: `user_id=eq.${userId}`,
        },
        async (payload) => {
          const notification = payload.new as NotificationRecord;
          
          // Only process SMS notification types
          const smsTypes = ["low_balance_sms", "commission_sms"];
          if (!smsTypes.includes(notification.type)) return;

          // Prevent duplicate processing
          if (processedNotifications.current.has(notification.id)) {
            console.log("Skipping duplicate SMS notification:", notification.id);
            return;
          }
          processedNotifications.current.add(notification.id);

          // Clean old entries after 2 minutes
          setTimeout(() => {
            processedNotifications.current.delete(notification.id);
          }, 120000);

          console.log("SMS notification detected, triggering webhook:", notification.type);

          // Let the webhook handle the SMS sending - don't send from client
          // The webhook is triggered by the database trigger
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [userId]);
}
