import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

const DELIVERED_STATUSES = new Set(["delivered", "completed", "success", "successful"]);

function normalizeStatus(value: unknown): string {
  return String(value ?? "").trim().toLowerCase();
}

function isDeliveredStatus(status: string): boolean {
  return DELIVERED_STATUSES.has(status);
}

function extractPayload(req: Request): Promise<Record<string, unknown>> {
  return req.json().catch(() => ({}));
}

async function findDakazinaOrder(
  supabase: ReturnType<typeof createClient>,
  providerId: string,
  reference: string,
  orderCode: string,
) {
  const candidates = [reference, orderCode].filter((v) => v && v.trim() !== "");

  for (const value of candidates) {
    if (/^\d+$/.test(value)) {
      const { data: byId } = await supabase
        .from("transactions")
        .select("id, status, external_reference, external_provider_id")
        .eq("id", value)
        .eq("external_provider_id", providerId)
        .maybeSingle();
      if (byId) return byId;
    }

    const { data: byRef } = await supabase
      .from("transactions")
      .select("id, status, external_reference, external_provider_id")
      .eq("external_provider_id", providerId)
      .eq("external_reference", value)
      .in("status", ["processing", "pending"])
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (byRef) return byRef;
  }

  // incoming_api_ref is our order id — may not yet have external_reference
  if (reference && /^[0-9a-f-]{36}$/i.test(reference)) {
    const { data: byUuid } = await supabase
      .from("transactions")
      .select("id, status, external_reference, external_provider_id")
      .eq("id", reference)
      .eq("external_provider_id", providerId)
      .maybeSingle();
    if (byUuid) return byUuid;
  }

  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const startTime = Date.now();
  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  let payload: Record<string, unknown> = {};
  let logId: string | null = null;

  try {
    payload = await extractPayload(req);
    const status = normalizeStatus(payload.status);
    const reference = String(payload.reference ?? "").trim();
    const orderCode = String(payload.order_code ?? "").trim();

    const { data: logRow } = await supabase
      .from("webhook_logs")
      .insert({
        source: "dakazina",
        endpoint: "dakazina-webhook",
        method: req.method,
        payload,
        status: "received",
        external_ref: reference || orderCode || null,
      })
      .select("id")
      .single();
    logId = logRow?.id ?? null;

    if (!payload || Object.keys(payload).length === 0) {
      return new Response(
        JSON.stringify({ success: false, message: "Empty webhook payload." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    if (!status) {
      return new Response(
        JSON.stringify({ success: false, message: "Missing status in webhook payload." }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const { data: provider } = await supabase
      .from("external_api_providers")
      .select("id, name, slug")
      .eq("slug", "dakazina-mtn")
      .maybeSingle();

    if (!provider) {
      return new Response(
        JSON.stringify({ success: false, message: "Dakazina provider not configured." }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const order = await findDakazinaOrder(supabase, provider.id, reference, orderCode);

    if (!order) {
      if (logId) {
        await supabase.from("webhook_logs").update({
          status: "failed",
          error_message: "Order not found",
          processing_time_ms: Date.now() - startTime,
        }).eq("id", logId);
      }

      return new Response(
        JSON.stringify({
          success: false,
          message: "Order not found.",
          reference,
          order_code: orderCode,
        }),
        { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    await supabase.from("external_api_logs").insert({
      provider_id: provider.id,
      transaction_id: order.id,
      action: "webhook",
      request_payload: payload,
      status: "success",
      external_reference: orderCode || reference || null,
      processing_time_ms: Date.now() - startTime,
    });

    if (isDeliveredStatus(status)) {
      if (order.status !== "completed") {
        await supabase
          .from("transactions")
          .update({
            status: "completed",
            external_status: "completed",
            external_status_checked_at: new Date().toISOString(),
            external_reference: orderCode || order.external_reference || reference || null,
          })
          .eq("id", order.id);

        await supabase.from("order_notes").insert({
          transaction_id: order.id,
          user_id: "00000000-0000-0000-0000-000000000000",
          message: `Dakazina webhook marked order delivered. Status: ${status}. Reference: ${reference || "N/A"}. Order code: ${orderCode || "N/A"}.`,
          note_type: "system",
        });
      } else {
        await supabase.from("order_notes").insert({
          transaction_id: order.id,
          user_id: "00000000-0000-0000-0000-000000000000",
          message: `Dakazina webhook received again for completed order. Status: ${status}.`,
          note_type: "system",
        });
      }

      if (logId) {
        await supabase.from("webhook_logs").update({
          status: "processed",
          transaction_id: order.id,
          processing_time_ms: Date.now() - startTime,
          response_status: 200,
          response_body: { success: true, order_id: order.id },
        }).eq("id", logId);
      }

      return new Response(
        JSON.stringify({
          success: true,
          message: "Order marked as completed.",
          order_id: order.id,
          status,
        }),
        { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    await supabase.from("order_notes").insert({
      transaction_id: order.id,
      user_id: "00000000-0000-0000-0000-000000000000",
      message: `Dakazina webhook received. Status: ${status}. Previous: ${payload.previous_status ?? "N/A"}. Reference: ${reference || "N/A"}. Order code: ${orderCode || "N/A"}.`,
      note_type: "system",
    });

    if (logId) {
      await supabase.from("webhook_logs").update({
        status: "processed",
        transaction_id: order.id,
        processing_time_ms: Date.now() - startTime,
        response_status: 200,
        response_body: { success: true, order_id: order.id, left_unchanged: true },
      }).eq("id", logId);
    }

    return new Response(
      JSON.stringify({
        success: true,
        message: "Webhook received. Order left unchanged.",
        order_id: order.id,
        status,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } },
    );
  } catch (error) {
    console.error("Dakazina webhook error:", error);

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
