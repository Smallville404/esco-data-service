import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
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

    const newUserName = record.full_name || record.email || "Unknown";
    const newUserRole = record.role || "agent";
    const newUserEmail = record.email || "N/A";
    const newUserPhone = record.phone_number || "N/A";

    console.log(`New user registered: ${newUserName} (${newUserRole})`);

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
    const roleDisplay = newUserRole === "super_admin" ? "Super Admin" : 
                       newUserRole === "admin" ? "Admin" : "Agent";
    
    const message = `🆕 New User Alert!\n\nName: ${newUserName}\nRole: ${roleDisplay}\nEmail: ${newUserEmail}\nPhone: ${newUserPhone}\n\nLogin to your dashboard to review.`;

    let sentCount = 0;
    let failedCount = 0;

    // Send SMS to each super admin
    for (const item of superAdmins) {
      // Access nested profiles data (inner join returns single object, not array)
      const profile = item.profiles as unknown as { id: string; phone_number: string | null; full_name: string | null };
      if (!profile?.phone_number) continue;

      const cleanedRecipient = profile.phone_number.replace(/[^\d+]/g, "");
      const smsRef = `new-user-${record.id}-${item.user_id}`;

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
          notification_type: "new_user_registration",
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

    console.log(`Notification complete: ${sentCount} sent, ${failedCount} failed`);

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
    console.error("Error in notify-super-admin-new-user:", message);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
