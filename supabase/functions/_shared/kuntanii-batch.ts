import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.2";
import {
  kuntaniiBatchExternalOrderId,
  kuntaniiNormalizePhone,
  kuntaniiOrdersEndpoint,
  kuntaniiParseRateLimit,
} from "./kuntanii.ts";

export interface KuntaniiOrderToProcess {
  id: string;
  phone_number: string;
  data_plans?: {
    size_gb: number;
    networks?: { name: string };
  };
}

export interface KuntaniiProvider {
  id: string;
  name: string;
  slug: string;
  api_url: string;
}

function extractJsonFromResponse(responseText: string): Record<string, unknown> {
  try {
    return JSON.parse(responseText);
  } catch {
    const jsonStart = responseText.indexOf("{");
    const jsonEnd = responseText.lastIndexOf("}");
    if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
      const cleanJson = responseText.substring(jsonStart, jsonEnd + 1);
      try {
        return JSON.parse(cleanJson);
      } catch {
        return { raw_response: responseText, parse_error: true };
      }
    }
    return { raw_response: responseText, parse_error: true };
  }
}

export async function processKuntaniiBatch(
  supabase: ReturnType<typeof createClient>,
  provider: KuntaniiProvider,
  orders: KuntaniiOrderToProcess[],
  apiKey: string,
  results: { processed: number; processFailed: number },
) {
  const batch = orders.slice(0, 50);
  const eligible: { order: KuntaniiOrderToProcess; phone: string; dataGb: number }[] = [];

  for (const order of batch) {
    const phone = kuntaniiNormalizePhone(order.phone_number || "");
    const dataGb = order.data_plans?.size_gb || 0;
    if (!phone || dataGb <= 0) {
      results.processFailed++;
      continue;
    }
    eligible.push({ order, phone, dataGb });
  }

  if (eligible.length === 0) return;

  const orderIds = eligible.map((e) => e.order.id);
  const externalOrderId = kuntaniiBatchExternalOrderId(orderIds);
  const apiBase = provider.api_url.replace(/\/api\/integrations\/orders\/?$/i, "") || "https://kuntanii.com";

  for (const { order } of eligible) {
    await supabase.from("transactions").update({ status: "processing" }).eq("id", order.id);
  }

  const requestBody = {
    externalOrderId,
    items: eligible.map((e) => ({ phoneNumber: e.phone, dataGb: e.dataGb })),
  };

  const startTime = Date.now();
  const response = await fetch(kuntaniiOrdersEndpoint(apiBase), {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-Kuntanii-Idempotency-Key": externalOrderId,
    },
    body: JSON.stringify(requestBody),
  });

  const responseBody = extractJsonFromResponse(await response.text());
  const rateLimit = kuntaniiParseRateLimit(response, responseBody);

  if (rateLimit.limited) {
    console.warn(`Kuntanii rate limited. Retry after ${rateLimit.retryAfter}s`);
    for (const { order } of eligible) {
      await supabase
        .from("transactions")
        .update({ status: "pending", external_provider_id: null })
        .eq("id", order.id);
    }
    return;
  }

  const isSuccess = responseBody.success === true;
  const storedExternalId = String(responseBody.externalOrderId || externalOrderId);
  const ordersArr = responseBody.orders as Array<Record<string, unknown>> | undefined;
  const orderReference = String(
    responseBody.orderReference || ordersArr?.[0]?.orderReference || "",
  );
  const kuntaniiStatus = String(responseBody.status || "pending");
  const errorMsg = String(responseBody.message || responseBody.error || "Unknown Kuntanii API error");

  await supabase.from("external_api_logs").insert({
    provider_id: provider.id,
    transaction_id: orderIds[0],
    action: "process_order",
    request_payload: { ...requestBody, batch_size: eligible.length },
    response_payload: responseBody,
    status: isSuccess ? "success" : "failed",
    error_message: isSuccess ? null : errorMsg,
    external_reference: storedExternalId,
    processing_time_ms: Date.now() - startTime,
  });

  if (isSuccess) {
    for (const { order } of eligible) {
      await supabase
        .from("transactions")
        .update({
          status: "processing",
          external_provider_id: provider.id,
          external_reference: storedExternalId,
          external_status: kuntaniiStatus,
          external_processed_at: new Date().toISOString(),
        })
        .eq("id", order.id);

      await supabase.from("order_notes").insert({
        transaction_id: order.id,
        user_id: "00000000-0000-0000-0000-000000000000",
        message: `Order sent to Kuntanii in batch of ${eligible.length}. Ref: ${orderReference || storedExternalId}.`,
        note_type: "system",
      });
      results.processed++;
    }
  } else {
    for (const { order } of eligible) {
      await supabase
        .from("transactions")
        .update({ status: "pending", external_provider_id: null })
        .eq("id", order.id);

      await supabase.from("order_notes").insert({
        transaction_id: order.id,
        user_id: "00000000-0000-0000-0000-000000000000",
        message: `Kuntanii batch submit failed: ${errorMsg}`,
        note_type: "system",
      });
      results.processFailed++;
    }
  }
}
