import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";

export type NotificationType = "order_update" | "wallet_credit" | "wallet_debit" | "system";

interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  message: string;
  data?: Json;
}

export async function createNotification({
  userId,
  type,
  title,
  message,
  data,
}: CreateNotificationInput) {
  const { error } = await supabase.from("notifications").insert([{
    user_id: userId,
    type,
    title,
    message,
    data: data ?? null,
  }]);

  if (error) {
    throw error;
  }
}
