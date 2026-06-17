import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.2";
import {
  kuntaniiExtractStatus,
  kuntaniiIsCompleted,
  kuntaniiIsFailed,
} from "../_shared/kuntanii.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  let logId: string | null = null;

  try {
    const payload = await req.json().catch(() => ({}));
    const data = (payload.data ?? payload) as Record<string, unknown>;
    const externalOrderId = String(data.externalOrderId ?? "").trim();

    const { data: logRow } = await supabase
      .from("webhook_logs")
      .insert({
        source: "kuntanii",
        endpoint: "kuntanii-webhook",
        method: req.method,
        payload,
        status: "received",
        external_ref: externalOrderId || null,
      })
      .select("id")
      .single();
    logId = logRow?.id ?? null;

    if (!externalOrderId) {
      return new Response(
        JSON.stringify({ success: false, message: "Missing externalOrderId" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: provider } = await supabase
      .from("external_api_providers")
      .select("id, name")
      .eq("slug", "kuntanii")
      .maybeSingle();

    if (!provider) {
      return new Response(
        JSON.stringify({ success: false, message: "Kuntanii provider not configured." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    let ordersQuery = supabase
      .from("transactions")
      .select("id, status, external_reference")
      .eq("external_provider_id", provider.id)
      .eq("external_reference", externalOrderId)
      .in("status", ["processing", "pending"]);

    const { data: ordersByRef } = await ordersQuery;

    let orders = ordersByRef ?? [];

    const orderMatch = externalOrderId.match(/^ORDER_(.+)$/);
    if (orders.length === 0 && orderMatch) {
      const { data: single } = await supabase
        .from("transactions")
        .select("id, status, external_reference")
        .eq("id", orderMatch[1])
        .eq("external_provider_id", provider.id)
        .maybeSingle();
      if (single) orders = [single];
    }

    if (orders.length === 0) {
      if (logId) {
        await supabase.from("webhook_logs").update({
          status: "failed",
          error_message: "Order not found",
          processing_time_ms: Date.now() - startTime,
        }).eq("id", logId);
      }
      return new Response(
        JSON.stringify({ success: false, message: "Order not found" }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const status = kuntaniiExtractStatus(data as Record<string, unknown>);

    for (const order of orders) {
      await supabase.from("external_api_logs").insert({
        provider_id: provider.id,
        transaction_id: order.id,
        action: "webhook",
        request_payload: payload,
        status: "success",
        external_reference: externalOrderId,
        processing_time_ms: Date.now() - startTime,
      });

      if (!status) continue;

      if (kuntaniiIsCompleted(status)) {
        if (order.status !== "completed") {
          await supabase
            .from("transactions")
            .update({
              status: "completed",
              external_status: "completed",
              external_status_checked_at: new Date().toISOString(),
            })
            .eq("id", order.id);

          await supabase.from("order_notes").insert({
            transaction_id: order.id,
            user_id: "00000000-0000-0000-0000-000000000000",
            message: `Kuntanii webhook marked order completed. Status: ${status}. External ID: ${externalOrderId}.`,
            note_type: "system",
          });
        }
      } else if (kuntaniiIsFailed(status)) {
        await supabase
          .from("transactions")
          .update({
            status: "pending",
            external_status: "api_failed",
            external_provider_id: null,
            external_reference: null,
            external_status_checked_at: new Date().toISOString(),
          })
          .eq("id", order.id);

        await supabase.from("order_notes").insert({
          transaction_id: order.id,
          user_id: "00000000-0000-0000-0000-000000000000",
          message: `Kuntanii webhook reported failure (${status}). Order reset to pending for retry.`,
          note_type: "system",
        });
      } else {
        await supabase
          .from("transactions")
          .update({
            external_status: status.toLowerCase(),
            external_status_checked_at: new Date().toISOString(),
          })
          .eq("id", order.id);
      }
    }

    if (logId) {
      await supabase.from("webhook_logs").update({
        status: "processed",
        processing_time_ms: Date.now() - startTime,
        response_status: 200,
        response_body: { success: true, orders_updated: orders.length, status },
      }).eq("id", logId);
    }

    return new Response(
      JSON.stringify({ success: true, orders_updated: orders.length, status }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("Kuntanii webhook error:", error);
    if (logId) {
      await supabase.from("webhook_logs").update({
        status: "failed",
        error_message: error instanceof Error ? error.message : "Unknown error",
        processing_time_ms: Date.now() - startTime,
      }).eq("id", logId);
    }
    return new Response(
      JSON.stringify({ success: false, message: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  }
});
