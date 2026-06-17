import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MOOLRE_SMS_URL = "https://api.moolre.com/open/sms/send";

// Track recently sent SMS to prevent duplicates (in-memory for this instance)
const recentlySent = new Map<string, number>();
const DUPLICATE_WINDOW_MS = 60000; // 1 minute window

function isDuplicate(key: string): boolean {
  const now = Date.now();
  const lastSent = recentlySent.get(key);
  
  // Clean old entries
  for (const [k, v] of recentlySent.entries()) {
    if (now - v > DUPLICATE_WINDOW_MS) {
      recentlySent.delete(k);
    }
  }
  
  if (lastSent && now - lastSent < DUPLICATE_WINDOW_MS) {
    return true;
  }
  
  recentlySent.set(key, now);
  return false;
}

interface NotificationData {
  phone_number?: string;
  user_name?: string;
  amount?: number;
  balance?: number;
  threshold?: number;
  agent_name?: string;
  details?: string;
  plan_size?: number;
  network_name?: string;
}

interface NotificationPayload {
  type: "INSERT";
  table: string;
  record: {
    id: string;
    user_id: string;
    type: string;
    title: string;
    message: string;
    data: NotificationData | null;
  };
}

async function sendSmsWithLogging(
  supabaseClient: any,
  recipient: string,
  message: string,
  notificationType: string,
  userId: string | null
): Promise<boolean> {
  const MOOLRE_SMS_API_KEY = Deno.env.get("MOOLRE_SMS_API_KEY");
  const MOOLRE_SMS_SENDER_ID = Deno.env.get("MOOLRE_SMS_SENDER_ID") || "Rexamart GH";

  if (!MOOLRE_SMS_API_KEY) {
    console.error("Missing MOOLRE_SMS_API_KEY");
    return false;
  }

  const cleanedRecipient = recipient.replace(/[^\d+]/g, "");
  
  const body = {
    type: 1,
    senderid: MOOLRE_SMS_SENDER_ID,
    messages: [
      {
        recipient: cleanedRecipient,
        message,
        ref: `notify-${crypto.randomUUID()}`,
      },
    ],
  };

  let status = "pending";
  let providerResponse: Record<string, unknown> | null = null;

  try {
    console.log(`Sending SMS to ${cleanedRecipient}: ${message.substring(0, 50)}...`);
    
    const response = await fetch(MOOLRE_SMS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-VASKEY": MOOLRE_SMS_API_KEY,
      },
      body: JSON.stringify(body),
    });

    const responseData = await response.json();
    providerResponse = responseData;

    if (!response.ok) {
      console.error("SMS send failed:", responseData);
      status = "failed";
    } else {
      console.log("SMS sent successfully to", cleanedRecipient);
      status = "sent";
    }
  } catch (error) {
    console.error("SMS send error:", error);
    status = "failed";
    providerResponse = { error: String(error) };
  }

  // Log to database
  try {
    await supabaseClient.from("sms_delivery_logs").insert({
      recipient: cleanedRecipient,
      message,
      status,
      notification_type: notificationType,
      user_id: userId,
      provider_response: providerResponse,
    });
  } catch (logError) {
    console.error("Failed to log SMS delivery:", logError);
  }

  return status === "sent";
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  try {
    const payload = (await req.json()) as NotificationPayload;
    
    console.log("Received notification webhook:", JSON.stringify(payload.record?.type));
    
    // Only process specific notification types that need SMS
    const smsTypes = ["low_balance_sms", "commission_sms"];
    
    if (!smsTypes.includes(payload.record?.type)) {
      return new Response(
        JSON.stringify({ success: true, message: "Not an SMS notification type" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { data, type: notificationType, id: notificationId, user_id } = payload.record;
    const phoneNumber = data?.phone_number;

    if (!phoneNumber) {
      console.log("No phone number for notification, skipping SMS");
      return new Response(
        JSON.stringify({ success: true, message: "No phone number" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Create a unique key for duplicate detection
    const duplicateKey = `${notificationType}-${user_id}-${data?.amount || 0}-${notificationId}`;
    
    if (isDuplicate(duplicateKey)) {
      console.log("Duplicate SMS detected, skipping:", duplicateKey);
      return new Response(
        JSON.stringify({ success: true, message: "Duplicate prevented" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Build SMS message based on notification type with correct amounts
    let smsMessage = "";

    if (notificationType === "low_balance_sms" && data) {
      const userName = data.user_name || "User";
      const balance = Number(data.balance) || 0;
      const threshold = Number(data.threshold) || 10;
      smsMessage = `Hi ${userName}, your Rexamart wallet balance (GHS ${balance.toFixed(2)}) is below GHS ${threshold.toFixed(2)}. Please top up to continue transacting.`;
    } else if (notificationType === "commission_sms" && data) {
      // Use the exact amount from the notification data
      const commissionAmount = Number(data.amount) || 0;
      const agentName = data.agent_name || "an agent";
      const planSize = data.plan_size;
      const networkName = data.network_name;
      
      if (planSize && networkName) {
        smsMessage = `Commission: GHS ${commissionAmount.toFixed(2)} earned from ${agentName}'s purchase of ${planSize}GB ${networkName}. Your wallet has been credited.`;
      } else {
        smsMessage = `Commission: GHS ${commissionAmount.toFixed(2)} earned from ${agentName}'s sale. Your wallet has been credited.`;
      }
    }

    if (!smsMessage) {
      return new Response(
        JSON.stringify({ success: false, message: "Could not build SMS message" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const sent = await sendSmsWithLogging(supabase, phoneNumber, smsMessage, notificationType, user_id);

    return new Response(
      JSON.stringify({ success: sent }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Notification handler error:", error);
    return new Response(
      JSON.stringify({ error: "Internal error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
