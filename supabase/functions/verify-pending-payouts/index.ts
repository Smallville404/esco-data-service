import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyCronAuth, unauthorizedCronResponse, cronCorsHeaders } from "../_shared/cron-auth.ts";

const corsHeaders = cronCorsHeaders;

const MOOLRE_API_URL = "https://api.moolre.com/open/transact/";

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (!verifyCronAuth(req)) {
    return unauthorizedCronResponse();
  }

  try {
    const MOOLRE_API_USER = Deno.env.get("MOOLRE_API_USER");
    const MOOLRE_API_KEY = Deno.env.get("MOOLRE_API_KEY");
    const MOOLRE_ACCOUNT_NUMBER = Deno.env.get("MOOLRE_ACCOUNT_NUMBER");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!MOOLRE_API_USER || !MOOLRE_API_KEY || !MOOLRE_ACCOUNT_NUMBER) {
      throw new Error("Moolre API not configured");
    }

    const supabase = createClient(SUPABASE_URL!, SUPABASE_SERVICE_ROLE_KEY!);

    // Find stuck escrows (locked or processing for more than 5 minutes)
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    const { data: stuckEscrows, error: fetchError } = await supabase
      .from("withdrawal_escrow")
      .select("*, profiles:user_id(full_name, phone_number)")
      .in("status", ["locked", "processing"])
      .lt("created_at", fiveMinutesAgo)
      .gt("created_at", fortyEightHoursAgo)
      .order("created_at", { ascending: true })
      .limit(10);

    if (fetchError) {
      console.error("Failed to fetch stuck escrows:", fetchError);
      throw fetchError;
    }

    console.log(`Found ${stuckEscrows?.length || 0} stuck escrows to verify`);

    const results = {
      processed: 0,
      completed: 0,
      refunded: 0,
      stillPending: 0,
      errors: 0,
    };

    for (const escrow of stuckEscrows || []) {
      try {
        console.log(`Checking escrow: ${escrow.id}, external_ref: ${escrow.external_ref}`);

        // Check status with Moolre API
        const statusRequestBody = {
          type: 1,
          idtype: 1, // 1 = external reference
          id: escrow.external_ref,
          accountnumber: MOOLRE_ACCOUNT_NUMBER,
        };

        const response = await fetch(`${MOOLRE_API_URL}status`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-API-USER": MOOLRE_API_USER,
            "X-API-KEY": MOOLRE_API_KEY,
          },
          body: JSON.stringify(statusRequestBody),
        });

        const responseText = await response.text();
        let data;
        try {
          data = JSON.parse(responseText);
        } catch {
          console.error("Failed to parse Moolre status response:", responseText);
          results.errors++;
          continue;
        }

        console.log(`Moolre status for ${escrow.external_ref}:`, JSON.stringify(data));

        const txStatus = data.data?.txstatus;
        const apiSuccess = data.status === 1 || data.status === "1";

        // txstatus: 1=Success, 0=Pending, 2=Failed, 3=Not Found
        if (apiSuccess && txStatus === 1) {
          // Transaction succeeded - complete the escrow
          console.log(`Transaction succeeded for escrow ${escrow.id}`);
          
          const { error: completeError } = await supabase.rpc("complete_withdrawal", {
            p_escrow_id: escrow.id,
            p_success: true,
            p_moolre_transaction_id: data.data?.transactionid,
            p_moolre_response: data,
          });

          if (completeError) {
            console.error("Failed to complete escrow:", completeError);
            results.errors++;
          } else {
            results.completed++;
            
            // Send success SMS
            const userPhone = escrow.profiles?.phone_number;
            const userName = escrow.profiles?.full_name?.split(" ")[0] || "User";
            if (userPhone) {
              await sendSmsNotification(
                userPhone,
                `Hi ${userName}, your commission withdrawal of GHS ${escrow.amount.toFixed(2)} has been successfully sent to ${escrow.recipient_phone}. Thank you for using Rexamart!`,
                MOOLRE_API_USER,
                MOOLRE_API_KEY,
                MOOLRE_ACCOUNT_NUMBER
              );
            }
          }
        } else if (txStatus === 2 || txStatus === 3) {
          // Failed or not found - refund
          console.log(`Transaction failed/not found for escrow ${escrow.id}, refunding...`);
          
          const { error: refundError } = await supabase.rpc("complete_withdrawal", {
            p_escrow_id: escrow.id,
            p_success: false,
            p_moolre_response: data,
          });

          if (refundError) {
            console.error("Failed to refund escrow:", refundError);
            results.errors++;
          } else {
            results.refunded++;
            
            // Send refund SMS
            const userPhone = escrow.profiles?.phone_number;
            const userName = escrow.profiles?.full_name?.split(" ")[0] || "User";
            if (userPhone) {
              await sendSmsNotification(
                userPhone,
                `Hi ${userName}, your withdrawal of GHS ${escrow.amount.toFixed(2)} could not be completed. Your funds have been returned to your wallet.`,
                MOOLRE_API_USER,
                MOOLRE_API_KEY,
                MOOLRE_ACCOUNT_NUMBER
              );
            }
          }
        } else {
          // Still pending
          console.log(`Transaction still pending for escrow ${escrow.id}`);
          results.stillPending++;
          
          // Update status to processing if still locked
          if (escrow.status === "locked") {
            await supabase
              .from("withdrawal_escrow")
              .update({ 
                status: "processing",
                moolre_response: data,
              })
              .eq("id", escrow.id);
          }
        }

        results.processed++;
      } catch (escrowError) {
        console.error(`Error processing escrow ${escrow.id}:`, escrowError);
        results.errors++;
      }
    }

    // Handle very old stuck escrows (>48 hours) - auto-refund
    const { data: oldEscrows } = await supabase
      .from("withdrawal_escrow")
      .select("id, amount, user_id, recipient_phone")
      .in("status", ["locked", "processing"])
      .lt("created_at", fortyEightHoursAgo)
      .limit(10);

    for (const oldEscrow of oldEscrows || []) {
      console.log(`Auto-refunding old escrow ${oldEscrow.id} (>48h old)`);
      
      const { error } = await supabase.rpc("complete_withdrawal", {
        p_escrow_id: oldEscrow.id,
        p_success: false,
        p_moolre_response: { reason: "Auto-refunded after 48 hours" },
      });

      if (!error) {
        results.refunded++;
      }
    }

    console.log("Verification complete:", results);

    return new Response(JSON.stringify({ success: true, results }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Verify pending payouts error:", errorMessage);
    return new Response(JSON.stringify({ success: false, error: errorMessage }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

// Helper function to send SMS via Moolre (using correct SMS API endpoint)
async function sendSmsNotification(
  phone: string,
  message: string,
  apiUser: string,
  apiKey: string,
  accountNumber: string
): Promise<void> {
  try {
    const MOOLRE_SMS_API_KEY = Deno.env.get("MOOLRE_SMS_API_KEY");
    const MOOLRE_SMS_SENDER_ID = Deno.env.get("MOOLRE_SMS_SENDER_ID") || "REXAMART";
    
    // Use the dedicated SMS endpoint with SMS API key
    const response = await fetch("https://api.moolre.com/open/sms/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-VASKEY": MOOLRE_SMS_API_KEY || apiKey,
      },
      body: JSON.stringify({
        type: 1,
        senderid: MOOLRE_SMS_SENDER_ID,
        messages: [{
          recipient: phone.replace(/[^\d+]/g, ""),
          message: message,
          ref: `payout-sms-${Date.now()}`,
        }],
      }),
    });
    const result = await response.text();
    console.log("SMS notification sent:", result);
  } catch (smsError) {
    console.error("Failed to send SMS:", smsError);
  }
}
