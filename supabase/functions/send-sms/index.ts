import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const MOOLRE_SMS_URL = "https://api.moolre.com/open/sms/send";

interface SingleSmsRequest {
  recipient: string;
  message: string;
  ref?: string;
  notification_type?: string;
  user_id?: string;
}

interface BulkSmsRequest {
  bulk: true;
  messages: Array<{
    recipient: string;
    message: string;
    ref?: string;
  }>;
  notification_type?: string;
  user_id?: string;
}

type SmsRequest = SingleSmsRequest | BulkSmsRequest;

const normalizeRecipient = (value: string) => value.replace(/[^\d+]/g, "");

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabase = createClient(
    Deno.env.get("SUPABASE_URL") ?? "",
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? ""
  );

  try {
    const MOOLRE_SMS_API_KEY = Deno.env.get("MOOLRE_SMS_API_KEY");
    const MOOLRE_SMS_SENDER_ID = Deno.env.get("MOOLRE_SMS_SENDER_ID") || "Rexamart GH";

    if (!MOOLRE_SMS_API_KEY) {
      console.error("Missing Moolre SMS API key");
      return new Response(
        JSON.stringify({ error: "SMS service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const payload = (await req.json()) as SmsRequest;

    // Handle bulk SMS
    if ("bulk" in payload && payload.bulk) {
      const { messages, notification_type, user_id } = payload;

      if (!messages || messages.length === 0) {
        return new Response(
          JSON.stringify({ error: "messages array is required for bulk SMS" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const formattedMessages = messages.map((m) => ({
        recipient: normalizeRecipient(m.recipient),
        message: m.message,
        ref: m.ref || `sms-${crypto.randomUUID()}`,
      }));

      // Batch messages to avoid API timeout (max 50 per batch)
      const BATCH_SIZE = 50;
      const batches: typeof formattedMessages[] = [];
      for (let i = 0; i < formattedMessages.length; i += BATCH_SIZE) {
        batches.push(formattedMessages.slice(i, i + BATCH_SIZE));
      }

      console.log(`Sending bulk SMS to ${formattedMessages.length} recipients in ${batches.length} batches`);

      let totalSent = 0;
      let totalFailed = 0;
      const allLogEntries: Array<{
        recipient: string;
        message: string;
        status: string;
        provider_response: Record<string, unknown> | null;
        notification_type: string;
        user_id: string | null;
      }> = [];

      for (let batchIndex = 0; batchIndex < batches.length; batchIndex++) {
        const batch = batches[batchIndex];
        
        const body = {
          type: 1,
          senderid: MOOLRE_SMS_SENDER_ID,
          messages: batch,
        };

        try {
          console.log(`Sending batch ${batchIndex + 1}/${batches.length} (${batch.length} messages)`);
          
          const response = await fetch(MOOLRE_SMS_URL, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-API-VASKEY": MOOLRE_SMS_API_KEY,
            },
            body: JSON.stringify(body),
          });

          const responseText = await response.text();
          let data: Record<string, unknown> | null = null;

          try {
            data = JSON.parse(responseText);
          } catch {
            console.error(`Failed to parse Moolre SMS response for batch ${batchIndex + 1}:`, responseText);
          }

          const status = response.ok ? "sent" : "failed";

          if (response.ok) {
            totalSent += batch.length;
            console.log(`Batch ${batchIndex + 1} sent successfully`);
          } else {
            totalFailed += batch.length;
            console.error(`Batch ${batchIndex + 1} failed:`, responseText.substring(0, 200));
          }

          // Prepare log entries for this batch
          batch.forEach((m) => {
            allLogEntries.push({
              recipient: m.recipient,
              message: m.message,
              status,
              provider_response: data,
              notification_type: notification_type || "bulk",
              user_id: user_id || null,
            });
          });

          // Small delay between batches to avoid rate limiting
          if (batchIndex < batches.length - 1) {
            await new Promise((resolve) => setTimeout(resolve, 500));
          }
        } catch (batchError) {
          console.error(`Batch ${batchIndex + 1} error:`, batchError);
          totalFailed += batch.length;
          
          batch.forEach((m) => {
            allLogEntries.push({
              recipient: m.recipient,
              message: m.message,
              status: "failed",
              provider_response: { error: String(batchError) },
              notification_type: notification_type || "bulk",
              user_id: user_id || null,
            });
          });
        }
      }

      // Log all SMS deliveries to database
      if (allLogEntries.length > 0) {
        const { error: logError } = await supabase.from("sms_delivery_logs").insert(allLogEntries);
        if (logError) {
          console.error("Failed to log bulk SMS delivery:", logError.message);
        }
      }

      console.log(`Bulk SMS complete: ${totalSent} sent, ${totalFailed} failed`);

      // Return success if at least some messages were sent
      const overallSuccess = totalSent > 0;
      return new Response(
        JSON.stringify({ 
          success: overallSuccess, 
          sent: totalSent, 
          failed: totalFailed,
          total: formattedMessages.length 
        }),
        { 
          status: overallSuccess ? 200 : 500, 
          headers: { ...corsHeaders, "Content-Type": "application/json" } 
        }
      );
    }

    // Handle single SMS (original behavior)
    const { recipient, message, ref, notification_type, user_id } = payload as SingleSmsRequest;

    if (!recipient || !message) {
      return new Response(
        JSON.stringify({ error: "recipient and message are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const cleanedRecipient = normalizeRecipient(recipient);
    const smsRef = ref || `sms-${crypto.randomUUID()}`;
    
    const body = {
      type: 1,
      senderid: MOOLRE_SMS_SENDER_ID,
      messages: [
        {
          recipient: cleanedRecipient,
          message,
          ref: smsRef,
        },
      ],
    };

    console.log(`Sending SMS to ${cleanedRecipient}: ${message.substring(0, 50)}...`);

    const response = await fetch(MOOLRE_SMS_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-VASKEY": MOOLRE_SMS_API_KEY,
      },
      body: JSON.stringify(body),
    });

    const responseText = await response.text();
    let data: Record<string, unknown> | null = null;

    try {
      data = JSON.parse(responseText);
    } catch {
      console.error("Failed to parse Moolre SMS response:", responseText);
    }

    const status = response.ok ? "sent" : "failed";

    // Log SMS delivery to database
    const { error: logError } = await supabase.from("sms_delivery_logs").insert({
      recipient: cleanedRecipient,
      message,
      status,
      provider_response: data,
      notification_type: notification_type || "manual",
      user_id: user_id || null,
    });

    if (logError) {
      console.error("Failed to log SMS delivery:", logError.message);
    }

    if (!response.ok) {
      console.error("Moolre SMS error:", responseText);
      return new Response(
        JSON.stringify({ error: "Failed to send SMS", logged: true }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`SMS sent successfully to ${cleanedRecipient}`);

    return new Response(
      JSON.stringify({ success: true, data, logged: true }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("SMS send error:", message);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
