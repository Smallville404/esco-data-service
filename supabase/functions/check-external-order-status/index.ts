import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.2";
import { verifyCronAuth, unauthorizedCronResponse, cronCorsHeaders } from "../_shared/cron-auth.ts";

const corsHeaders = cronCorsHeaders;

interface ExternalAPIProvider {
  id: string;
  name: string;
  slug: string;
  status_check_url: string | null;
  is_active: boolean;
  api_key_encrypted: string | null;
  // Status check configuration
  status_check_method: string;
  status_check_auth_in_query: boolean;
  status_check_body_template: Record<string, unknown> | null;
  status_response_status_path: string;
  status_response_completed_values: string[];
  status_response_failed_values: string[];
  status_response_is_completed_path: string;
  // Auth config
  auth_type: string;
  auth_header_name: string;
  auth_value_prefix: string;
  request_headers: Record<string, string>;
}

interface OrderToCheck {
  id: string;
  external_reference: string;
  external_provider_id: string;
  source: string | null;
  user_id: string;
  created_at: string;
  commission_earned_by_parent: number | null;
  external_api_providers: ExternalAPIProvider;
  profiles: {
    id: string;
    parent_id: string | null;
  } | null;
}

// Helper to get value from nested object using dot notation
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const keys = path.split(".");
  let value: unknown = obj;
  for (const key of keys) {
    if (value === null || value === undefined) return undefined;
    if (Array.isArray(value) && /^\d+$/.test(key)) {
      value = value[parseInt(key, 10)];
    } else if (typeof value === "object" && key in (value as Record<string, unknown>)) {
      value = (value as Record<string, unknown>)[key];
    } else {
      return undefined;
    }
  }
  return value;
}

// Helper to replace template variables
function replaceTemplateVariables(
  template: Record<string, unknown>,
  variables: Record<string, string>
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(template)) {
    if (typeof value === "string") {
      let replaced = value;
      for (const [varName, varValue] of Object.entries(variables)) {
        replaced = replaced.replace(new RegExp(`\\{\\{${varName}\\}\\}`, "g"), varValue);
      }
      result[key] = replaced;
    } else if (typeof value === "object" && value !== null) {
      result[key] = replaceTemplateVariables(value as Record<string, unknown>, variables);
    } else {
      result[key] = value;
    }
  }
  return result;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  if (!verifyCronAuth(req)) {
    return unauthorizedCronResponse();
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // Fetch per-provider batches to ensure fairness (each provider gets checked)
    const { data: activeProviders } = await supabase
      .from("external_api_providers")
      .select("id, name")
      .eq("is_active", true)
      .not("status_check_url", "is", null);

    let orders: OrderToCheck[] = [];

    if (activeProviders && activeProviders.length > 0) {
      // Fetch orders from all providers in parallel
      const providerFetches = activeProviders.map(async (ap) => {
        const { data: providerOrders } = await supabase
          .from("transactions")
          .select(`
            id,
            external_reference,
            external_provider_id,
            source,
            user_id,
            created_at,
            commission_earned_by_parent,
            external_api_providers!inner (
              id, name, slug, status_check_url, is_active, api_key_encrypted,
              status_check_method, status_check_auth_in_query, status_check_body_template,
              status_response_status_path, status_response_completed_values,
              status_response_failed_values, status_response_is_completed_path,
              auth_type, auth_header_name, auth_value_prefix, request_headers
            ),
            profiles:user_id (
              id,
              parent_id
            )
          `)
          .eq("status", "processing")
          .eq("external_provider_id", ap.id)
          .eq("external_api_providers.is_active", true)
          .not("external_api_providers.status_check_url", "is", null)
          .not("external_reference", "is", null)
          .order("created_at", { ascending: true })
          .limit(15);

        if (providerOrders && providerOrders.length > 0) {
          console.log(`Fetched ${providerOrders.length} processing orders for ${ap.name}`);
          return providerOrders as unknown as OrderToCheck[];
        }
        return [];
      });

      const allProviderOrders = await Promise.all(providerFetches);
      for (const po of allProviderOrders) {
        orders.push(...po);
      }
    }

    const ordersError = null;

    if (ordersError) {
      throw new Error(`Failed to fetch orders: ${ordersError.message}`);
    }

    if (!orders || orders.length === 0) {
      return new Response(
        JSON.stringify({ message: "No orders to check", checked: 0 }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let checked = 0;
    let completed = 0;
    let failed = 0;

    // Process a single order's status check
    async function processOrder(order: OrderToCheck): Promise<{ checked: number; completed: number; failed: number }> {
      const provider = order.external_api_providers;
      const result = { checked: 0, completed: 0, failed: 0 };

      if (!provider.status_check_url || !provider.is_active) return result;

      const startTime = Date.now();

      try {
        if (!provider.api_key_encrypted) {
          console.warn(`API key not configured for provider ${provider.name}`);
          return result;
        }
        
        const apiKeySecret = atob(provider.api_key_encrypted);
        let statusUrl = provider.status_check_url;
        const method = provider.status_check_method || "GET";
        const isCodeCraft = provider.slug?.startsWith("codecraft-");
        const hasPathTemplate = statusUrl.includes("{{external_reference}}") || statusUrl.includes("{{order_id}}");
        
        if (hasPathTemplate) {
          statusUrl = statusUrl
            .replace(/\{\{external_reference\}\}/g, encodeURIComponent(order.external_reference))
            .replace(/\{\{order_id\}\}/g, encodeURIComponent(order.external_reference));
        } else if (isCodeCraft) {
          const separator = statusUrl.includes("?") ? "&" : "?";
          statusUrl += `${separator}reference_id=${encodeURIComponent(order.external_reference)}`;
        } else if (provider.status_check_auth_in_query) {
          const separator = statusUrl.includes("?") ? "&" : "?";
          statusUrl += `${separator}order_id=${encodeURIComponent(order.external_reference)}&api_key=${encodeURIComponent(apiKeySecret)}`;
        } else {
          const separator = statusUrl.includes("?") ? "&" : "?";
          statusUrl += `${separator}order_id=${encodeURIComponent(order.external_reference)}`;
        }

        const headers: Record<string, string> = { ...provider.request_headers };
        
        if (isCodeCraft) {
          headers["x-api-key"] = apiKeySecret;
        } else if (!provider.status_check_auth_in_query) {
          switch (provider.auth_type) {
            case "bearer":
              headers[provider.auth_header_name || "Authorization"] = 
                `${provider.auth_value_prefix || "Bearer "}${apiKeySecret}`;
              break;
            case "header":
              headers[provider.auth_header_name || "X-API-Key"] = apiKeySecret;
              break;
            case "basic":
              headers["Authorization"] = `Basic ${btoa(apiKeySecret)}`;
              break;
            case "custom":
              if (provider.auth_header_name) {
                headers[provider.auth_header_name] = 
                  `${provider.auth_value_prefix || ""}${apiKeySecret}`;
              }
              break;
          }
        }

        let body: string | undefined;
        if (method === "POST" && provider.status_check_body_template) {
          const templateVars: Record<string, string> = {
            order_id: order.external_reference,
            external_reference: order.external_reference,
          };
          const requestBody = replaceTemplateVariables(provider.status_check_body_template, templateVars);
          body = JSON.stringify(requestBody);
        }

        const response = await fetch(statusUrl, { method, headers, body });

        let responseBody: Record<string, unknown>;
        const responseText = await response.text();
        try {
          responseBody = JSON.parse(responseText);
        } catch {
          const jsonStart = responseText.indexOf('{');
          const jsonEnd = responseText.lastIndexOf('}');
          if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
            try {
              responseBody = JSON.parse(responseText.substring(jsonStart, jsonEnd + 1));
            } catch {
              console.error(`Non-JSON response for ${provider.name} order ${order.id}: ${responseText.substring(0, 200)}`);
              await supabase.from("transactions").update({ external_status_checked_at: new Date().toISOString() }).eq("id", order.id);
              return result;
            }
          } else {
            console.error(`Non-JSON response for ${provider.name} order ${order.id}: ${responseText.substring(0, 200)}`);
            await supabase.from("transactions").update({ external_status_checked_at: new Date().toISOString() }).eq("id", order.id);
            return result;
          }
        }
        const processingTime = Date.now() - startTime;

        await supabase.from("external_api_logs").insert({
          provider_id: provider.id, transaction_id: order.id, action: "check_status",
          response_payload: responseBody, status: response.ok ? "success" : "failed",
          error_message: response.ok ? null : "Status check failed",
          external_reference: order.external_reference, processing_time_ms: processingTime,
        });

        result.checked++;
        console.log(`Status check response for ${provider.name} order ${order.id}:`, JSON.stringify(responseBody).substring(0, 500));

        const responseSuccess = 
          responseBody.success === true ||
          (responseBody.data && (responseBody.data as Record<string, unknown>).status === "success") ||
          response.status === 200;
        
        if (!responseSuccess) {
          console.log(`Status check returned unsuccessful for order ${order.id}`);
          await supabase.from("transactions").update({ external_status_checked_at: new Date().toISOString() }).eq("id", order.id);
          return result;
        }

        const configuredStatusPath = provider.status_response_status_path;
        let rawStatus: unknown = configuredStatusPath ? getNestedValue(responseBody, configuredStatusPath) : undefined;
        
        if (rawStatus === undefined) {
          const fallbackPaths = [
            "data.orderStatus", "data.order_status", "data.order.status", "data.status",
            "order.status", "order.orderStatus", "orderStatus", "status"
          ];
          for (const path of fallbackPaths) {
            const val = getNestedValue(responseBody, path);
            if (val !== undefined) { rawStatus = val; break; }
          }
        }
        
        const statusValue = String(rawStatus || "").toLowerCase();
        
        const isCompletedPaths = [
          provider.status_response_is_completed_path || "order.is_completed",
          "data.is_completed", "is_completed", "data.order.is_completed"
        ];
        let isCompletedFlag = false;
        for (const path of isCompletedPaths) {
          const val = getNestedValue(responseBody, path);
          if (val === true || val === 1 || val === "1" || val === "true") { isCompletedFlag = true; break; }
        }
        
        const completedValues = provider.status_response_completed_values || ["completed", "success", "delivered"];
        // Dataverse: HTTP 200 = completed (no status field in response body)
        const isDataverseCompleted = provider.slug === "dataverse" && response.status === 200;
        const isCompleted = isDataverseCompleted || isCompletedFlag || 
          completedValues.some(v => statusValue === v.toLowerCase()) ||
          (responseBody.success === true && statusValue === "");

        const failedValues = provider.status_response_failed_values || ["failed", "cancelled", "rejected"];
        const isFailed = !isDataverseCompleted && failedValues.some(v => statusValue === v.toLowerCase());
        
        console.log(`Parsed status for ${provider.name} order ${order.id}: statusValue=${statusValue}, isCompleted=${isCompleted}, isFailed=${isFailed}`);

        if (isCompleted) {
          const { data: updatedOrder, error: updateError } = await supabase
            .from("transactions")
            .update({ status: "completed", external_status: "completed", external_status_checked_at: new Date().toISOString() })
            .eq("id", order.id).eq("status", "processing").select("id").maybeSingle();

          if (updateError || !updatedOrder) {
            console.log(`Order ${order.id} already processed by another instance, skipping`);
            return result;
          }

          // Credit admin commission for storefront orders
          if (order.source === 'storefront' && order.profiles?.parent_id && order.commission_earned_by_parent && order.commission_earned_by_parent > 0) {
            const adminCommission = order.commission_earned_by_parent;
            const adminId = order.profiles.parent_id;
            const commissionRef = `SF_ADMIN_COMM_${order.id}`;
            
            const { data: existingCredit } = await supabase.from("transactions").select("id").eq("reference", commissionRef).eq("type", "credit").maybeSingle();
            
            if (!existingCredit) {
              const { data: creditResult, error: creditError } = await supabase.rpc('credit_wallet_commission', { p_user_id: adminId, p_amount: adminCommission, p_reference: commissionRef });
              
              if (creditError) {
                console.error(`Failed to credit admin commission for order ${order.id}:`, creditError);
              } else if (!creditResult?.already_processed) {
                console.log(`Credited admin ${adminId} with commission: ${adminCommission} for order ${order.id}`);
                const MOOLRE_SMS_API_KEY = Deno.env.get("MOOLRE_SMS_API_KEY");
                const MOOLRE_SMS_SENDER_ID = Deno.env.get("MOOLRE_SMS_SENDER_ID") || "Rexamart GH";
                if (MOOLRE_SMS_API_KEY) {
                  const { data: adminProfile } = await supabase.from("profiles").select("phone_number, full_name").eq("id", adminId).maybeSingle();
                  if (adminProfile?.phone_number) {
                    const adminMsg = `Commission Alert: You earned GHS ${adminCommission.toFixed(2)} from order completion.`;
                    try {
                      await fetch("https://api.moolre.com/open/sms/send", {
                        method: "POST", headers: { "Content-Type": "application/json", "X-API-VASKEY": MOOLRE_SMS_API_KEY },
                        body: JSON.stringify({ type: 1, senderid: MOOLRE_SMS_SENDER_ID, messages: [{ recipient: adminProfile.phone_number.replace(/[^\d+]/g, ""), message: adminMsg, ref: `comm-${order.id}` }] }),
                      });
                    } catch (smsErr) { console.error("Failed to send admin commission SMS:", smsErr); }
                  }
                }
              }
            }
          }

          const completionNotePattern = `Order completed via ${provider.name} API. External reference: ${order.external_reference}`;
          const { data: existingNote } = await supabase.from("order_notes").select("id").eq("transaction_id", order.id).eq("note_type", "system").ilike("message", `${completionNotePattern}%`).maybeSingle();

          if (!existingNote) {
            await supabase.from("order_notes").insert({
              transaction_id: order.id, user_id: "00000000-0000-0000-0000-000000000000",
              message: `Order completed via ${provider.name} API. External reference: ${order.external_reference}. Status changed to completed.${order.source === 'storefront' && order.commission_earned_by_parent ? ` Admin commission: GHS ${order.commission_earned_by_parent}` : ''}`,
              note_type: "system",
            });
          }

          result.completed++;
          console.log(`Order ${order.id} marked as completed`);
        } else if (isFailed) {
          await supabase.from("transactions").update({
            status: "pending", external_status: "api_failed", external_status_checked_at: new Date().toISOString(),
            external_provider_id: null, external_reference: null,
          }).eq("id", order.id);

          await supabase.from("order_notes").insert({
            transaction_id: order.id, user_id: "00000000-0000-0000-0000-000000000000",
            message: `API status check returned failed via ${provider.name}. External reference: ${order.external_reference}. Status: ${statusValue}. Order kept as pending for retry.`,
            note_type: "system",
          });

          result.failed++;
          console.log(`Order ${order.id} API failed, kept as pending for retry`);
        } else {
          await supabase.from("transactions").update({ external_status_checked_at: new Date().toISOString() }).eq("id", order.id);
          console.log(`Order ${order.id} still processing (provider status: ${statusValue})`);
        }
      } catch (error) {
        console.error(`Error checking order ${order.id}:`, error);
        await supabase.from("external_api_logs").insert({
          provider_id: provider.id, transaction_id: order.id, action: "check_status",
          status: "failed", error_message: error instanceof Error ? error.message : "Unknown error",
          external_reference: order.external_reference, processing_time_ms: Date.now() - startTime,
        });
      }
      return result;
    }

    // Process orders in parallel batches of 5
    const CONCURRENCY = 5;
    for (let i = 0; i < orders.length; i += CONCURRENCY) {
      const batch = orders.slice(i, i + CONCURRENCY);
      const results = await Promise.all(batch.map(processOrder));
      for (const r of results) {
        checked += r.checked;
        completed += r.completed;
        failed += r.failed;
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        checked,
        completed,
        failed,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in check-external-order-status:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
