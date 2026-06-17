import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyCronAuth, unauthorizedCronResponse, cronCorsHeaders } from "../_shared/cron-auth.ts";

const corsHeaders = cronCorsHeaders;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (!verifyCronAuth(req)) {
    return unauthorizedCronResponse();
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseKey);

  const MOOLRE_API_USER = Deno.env.get("MOOLRE_API_USER");
  const MOOLRE_API_KEY = Deno.env.get("MOOLRE_API_KEY");
  const MOOLRE_ACCOUNT_NUMBER = Deno.env.get("MOOLRE_ACCOUNT_NUMBER");

  console.log("--- CRON JOB STARTED: Verifying pending instant wallet top-ups ---");

  try {
    // First, delete pending transactions older than 2 days (48 hours)
    const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();
    
    const { data: deletedTxs, error: deleteError } = await supabase
      .from("transactions")
      .delete()
      .eq("type", "credit")
      .eq("status", "pending")
      .not("reference", "is", null)
      .lt("created_at", twoDaysAgo)
      .select("id, reference, amount");
    
    if (deleteError) {
      console.error("Error deleting old pending transactions:", deleteError);
    } else if (deletedTxs && deletedTxs.length > 0) {
      console.log(`Deleted ${deletedTxs.length} stale pending transaction(s) older than 2 days`);
      
      // Log the deletions
      for (const tx of deletedTxs) {
        await supabase.from("external_api_logs").insert({
          action: "verify-pending-topup",
          status: "deleted",
          transaction_id: tx.id,
          external_reference: tx.reference,
          error_message: `Auto-deleted: Pending transaction older than 48 hours (GHC${tx.amount})`,
          processing_time_ms: 0,
          response_payload: null,
          request_payload: { reason: "stale_transaction" },
        });
      }
    }

    // EARLY EXIT: Quick count check before fetching full records
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    
    const { count: pendingCount, error: countError } = await supabase
      .from("transactions")
      .select("id", { count: "exact", head: true })
      .eq("type", "credit")
      .eq("status", "pending")
      .gte("created_at", oneDayAgo)
      .not("reference", "is", null);

    if (!countError && (pendingCount === 0 || pendingCount === null)) {
      console.log("No pending top-up transactions found — early exit (no API calls made)");
      return new Response(JSON.stringify({ message: "No pending transactions", earlyExit: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`Early check: ${pendingCount} pending transaction(s) found, proceeding with full fetch`);

    const { data: pendingTransactions, error: fetchError } = await supabase
      .from("transactions")
      .select("*")
      .eq("type", "credit")
      .eq("status", "pending")
      .gte("created_at", oneDayAgo)
      .not("reference", "is", null);

    if (fetchError) {
      console.error("Error fetching pending transactions:", fetchError);
      return new Response(JSON.stringify({ error: fetchError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!pendingTransactions || pendingTransactions.length === 0) {
      console.log("No pending top-up transactions found to verify");
      return new Response(JSON.stringify({ message: "No pending transactions" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    console.log(`Found ${pendingTransactions.length} pending transaction(s) to verify`);

    let processedCount = 0;
    let failedCount = 0;
    let stillPendingCount = 0;

    for (const tx of pendingTransactions) {
      const externalRef = tx.reference;
      const startTime = Date.now();
      
      // Skip transactions without proper reference format (should start with Instant_ prefix)
      if (!externalRef || !externalRef.startsWith("Instant_")) {
        console.log(`Transaction ${tx.id} has invalid reference format (expected Instant_ prefix), skipping`);
        continue;
      }

      console.log(`Checking status for transaction ${tx.id}, ref: ${externalRef}`);

      let statusData;
      let logStatus = "pending";
      let logError = null;

      try {
        // Call Moolre status API
        const statusResponse = await fetch("https://api.moolre.com/open/transact/status", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-API-USER": MOOLRE_API_USER || "",
            "X-API-KEY": MOOLRE_API_KEY || "",
          },
          body: JSON.stringify({
            type: 1,
            idtype: 1, // External reference
            id: externalRef,
            accountnumber: MOOLRE_ACCOUNT_NUMBER || "",
          }),
        });

        statusData = await statusResponse.json();
        console.log(`Moolre status response for ${externalRef}:`, JSON.stringify(statusData));

        // Check if payment is successful (status == 1 AND txstatus == 1)
        const apiSuccess = statusData.status === 1;
        const txStatus = statusData.data?.txstatus;

        if (apiSuccess && txStatus === 1) {
          console.log(`Payment confirmed for transaction ${tx.id}. Crediting wallet...`);

          // Use atomic credit_wallet function with idempotency
          const { data: creditResult, error: creditError } = await supabase.rpc("credit_wallet", {
            p_user_id: tx.user_id,
            p_amount: tx.amount,
            p_reference: `Wallet topup via MoMo`,
            p_idempotency_key: externalRef,
            p_description: `Instant Top-up verified via cron - GHC${tx.amount.toFixed(2)}`,
          });

          // Parse result - could be string or object
          const parsedResult = typeof creditResult === 'string' ? JSON.parse(creditResult) : creditResult;

          if (creditError) {
            console.error(`Failed to credit wallet for tx ${tx.id}:`, creditError);
            logStatus = "error";
            logError = creditError.message;
            failedCount++;
          } else if (!parsedResult?.success) {
            console.error(`Credit wallet failed for tx ${tx.id}:`, parsedResult?.error);
            logStatus = "error";
            logError = parsedResult?.error || "Unknown error";
            failedCount++;
          } else {
            logStatus = "success";
            console.log(`Credit result for tx ${tx.id}:`, parsedResult);

            if (parsedResult?.already_processed) {
              console.log(`Transaction ${tx.id} already processed, skipping`);
            } else {
              console.log(`Transaction ${tx.id} credited successfully. New balance: ${parsedResult?.new_balance}`);
            }

            processedCount++;
          }
        } else if (txStatus === 2) {
          // Payment failed
          console.log(`Payment failed for transaction ${tx.id}, marking as failed`);
          logStatus = "failed";
          logError = "Payment failed/declined by Moolre";
          
          const { error: updateError } = await supabase
            .from("transactions")
            .update({ 
              status: "failed",
              description: `${tx.description || ""} - Payment failed/declined`.trim()
            })
            .eq("id", tx.id)
            .eq("status", "pending"); // Only update if still pending

          if (updateError) {
            console.error(`Failed to update failed tx ${tx.id}:`, updateError);
            logError = updateError.message;
          }
          
          failedCount++;
        } else {
          // Still pending (txstatus: 0 or 3 for not found yet)
          console.log(`Transaction ${tx.id} still pending (txstatus: ${txStatus})`);
          logStatus = "pending";
          stillPendingCount++;
        }
      } catch (apiError) {
        console.error(`API error for tx ${tx.id}:`, apiError);
        logStatus = "error";
        logError = String(apiError);
      }

      const processingTime = Date.now() - startTime;

      // Log the verification attempt to external_api_logs
      await supabase.from("external_api_logs").insert({
        action: "verify-pending-topup",
        status: logStatus,
        transaction_id: tx.id,
        external_reference: externalRef,
        error_message: logError,
        processing_time_ms: processingTime,
        response_payload: statusData || null,
        request_payload: { type: 1, idtype: 1, id: externalRef },
      });

      // Small delay between API calls to avoid rate limiting
      await new Promise(resolve => setTimeout(resolve, 200));
    }

    console.log(`--- CRON JOB FINISHED: Processed ${processedCount}, Failed ${failedCount}, Still Pending ${stillPendingCount} ---`);

    return new Response(
      JSON.stringify({ 
        message: "Verification complete", 
        processed: processedCount, 
        failed: failedCount,
        stillPending: stillPendingCount
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Cron job error:", error);
    return new Response(JSON.stringify({ error: String(error) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
