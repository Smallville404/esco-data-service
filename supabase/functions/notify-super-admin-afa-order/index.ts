import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const MOOLRE_SMS_URL = "https://api.moolre.com/open/sms/send";

Deno.serve(async (req) => {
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

    // Parse the incoming payload (from database trigger webhook)
    const payload = await req.json();
    const { record } = payload;

    if (!record) {
      console.log("No record in payload");
      return new Response(
        JSON.stringify({ error: "No record provided" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const customerName = record.customer_name || "Unknown";
    const customerPhone = record.customer_phone || "N/A";
    const cardType = record.card_type || "AFA";
    const amount = record.amount || 0;
    const region = record.region || "N/A";

    // Get agent name
    let agentName = "Unknown Agent";
    if (record.agent_id) {
      const { data: agentProfile } = await supabase
        .from("profiles")
        .select("full_name, email")
        .eq("id", record.agent_id)
        .single();
      
      if (agentProfile) {
        agentName = agentProfile.full_name || agentProfile.email || "Unknown Agent";
      }
    }

    console.log(`New AFA order: ${cardType} for ${customerName} by ${agentName}`);

    // Fetch all super admins with phone numbers via user_roles join
    const { data: superAdmins, error: fetchError } = await supabase
      .from("user_roles")
      .select("user_id, profiles!inner(id, phone_number, full_name)")
      .eq("role", "super_admin")
      .not("profiles.phone_number", "is", null);

    if (fetchError) {
      console.error("Error fetching super admins:", fetchError.message);
      return new Response(
        JSON.stringify({ error: "Failed to fetch super admins" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!superAdmins || superAdmins.length === 0) {
      console.log("No super admins with phone numbers found");
      return new Response(
        JSON.stringify({ message: "No super admins to notify" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Build the notification message
    const message = `🆕 New AFA Order!\n\nCard: ${cardType}\nCustomer: ${customerName}\nPhone: ${customerPhone}\nRegion: ${region}\nAmount: GHS ${Number(amount).toFixed(2)}\nAgent: ${agentName}\n\nLogin to process this order.`;

    let sentCount = 0;
    let failedCount = 0;

    // Send SMS to each super admin
    for (const item of superAdmins) {
      const profile = item.profiles as unknown as { id: string; phone_number: string | null; full_name: string | null };
      if (!profile?.phone_number) continue;

      const cleanedRecipient = profile.phone_number.replace(/[^\d+]/g, "");
      const smsRef = `afa-order-${record.id}-${item.user_id}`;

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

      try {
        console.log(`Sending SMS to super admin ${profile.full_name || item.user_id}`);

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
          console.error("Failed to parse Moolre response:", responseText);
        }

        const status = response.ok ? "sent" : "failed";

        // Log the SMS delivery
        await supabase.from("sms_delivery_logs").insert({
          recipient: cleanedRecipient,
          message,
          status,
          provider_response: data,
          notification_type: "afa_order_created",
          user_id: item.user_id,
        });

        if (response.ok) {
          sentCount++;
          console.log(`SMS sent to ${cleanedRecipient}`);
        } else {
          failedCount++;
          console.error(`Failed to send SMS to ${cleanedRecipient}:`, responseText);
        }
      } catch (smsError) {
        failedCount++;
        console.error(`Error sending SMS to ${profile.phone_number}:`, smsError);
      }
    }

    console.log(`AFA Order notification complete: ${sentCount} sent, ${failedCount} failed`);

    return new Response(
      JSON.stringify({ 
        success: true, 
        sent: sentCount, 
        failed: failedCount,
        message: `Notified ${sentCount} super admin(s)` 
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in notify-super-admin-afa-order:", message);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
