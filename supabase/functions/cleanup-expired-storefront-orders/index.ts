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

  console.log("--- CRON JOB: Deleting expired storefront orders (>48 hours) ---");

  try {
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString();

    // Step 1: Delete already-expired/cancelled storefront orders
    const { data: expiredRows, error: expiredError } = await supabase
      .from("storefront_orders")
      .delete()
      .in("payment_status", ["expired", "cancelled"])
      .lt("created_at", fortyEightHoursAgo)
      .select("id");

    const expiredCount = expiredRows?.length ?? 0;
    if (expiredError) {
      console.error("Error deleting expired orders:", expiredError);
    } else {
      console.log(`Deleted ${expiredCount} previously expired/cancelled orders`);
    }

    // Step 2: Find pending orders older than 48 hours, cancel related transactions, then delete
    const { data: pendingOrders, error: fetchError } = await supabase
      .from("storefront_orders")
      .select("id, payment_reference")
      .eq("payment_status", "pending")
      .lt("created_at", fortyEightHoursAgo);

    if (fetchError) {
      console.error("Error fetching pending orders:", fetchError);
      return new Response(JSON.stringify({ error: fetchError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let pendingCleaned = 0;

    if (pendingOrders && pendingOrders.length > 0) {
      // Cancel related transactions
      for (const order of pendingOrders) {
        if (order.payment_reference) {
          const { data: existingTx } = await supabase
            .from("transactions")
            .select("id")
            .eq("reference", order.payment_reference)
            .eq("source", "storefront")
            .maybeSingle();

          if (existingTx) {
            await supabase
              .from("transactions")
              .update({ status: "cancelled" })
              .eq("id", existingTx.id);
          }
        }
      }

      // Delete the pending orders
      const pendingIds = pendingOrders.map((o) => o.id);
      const { data: deletedPending, error: deleteError } = await supabase
        .from("storefront_orders")
        .delete()
        .in("id", pendingIds)
        .select("id");

      if (deleteError) {
        console.error("Error deleting pending orders:", deleteError);
      } else {
        pendingCleaned = deletedPending?.length ?? 0;
      }
    }

    // Step 3: Delete expired payment intents older than 48 hours
    const { data: deletedIntents, error: intentError } = await supabase
      .from("storefront_payment_intents")
      .delete()
      .in("status", ["expired", "pending", "failed"])
      .lt("created_at", fortyEightHoursAgo)
      .select("id");

    const intentsCount = deletedIntents?.length ?? 0;
    if (intentError) {
      console.error("Error deleting expired intents:", intentError);
    } else {
      console.log(`Deleted ${intentsCount} expired payment intents`);
    }

    const total = expiredCount + pendingCleaned + intentsCount;
    console.log(`--- CLEANUP COMPLETE: ${total} total records deleted ---`);

    return new Response(
      JSON.stringify({
        message: "Cleanup complete",
        deleted_expired_orders: expiredCount,
        deleted_pending_orders: pendingCleaned,
        deleted_intents: intentsCount,
        total_deleted: total,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Cleanup job error:", error);
    return new Response(JSON.stringify({ error: String(error) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
