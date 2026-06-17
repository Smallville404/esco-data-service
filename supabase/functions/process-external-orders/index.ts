import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.2";
import { verifyCronAuth, unauthorizedCronResponse, cronCorsHeaders } from "../_shared/cron-auth.ts";
import { verifyElevatedRole, authFailureResponse } from "../_shared/jwt-auth.ts";
import { hubnetIshareReference } from "../_shared/hubnet-ishare.ts";
import { processKuntaniiBatch } from "../_shared/kuntanii-batch.ts";

const corsHeaders = cronCorsHeaders;

interface ExternalAPIProvider {
  id: string;
  name: string;
  slug: string;
  api_url: string;
  api_key_hash: string;
  api_key_encrypted: string | null;
  status_check_url: string | null;
  is_active: boolean;
  cron_enabled: boolean;
  network_filter: string[] | null;
  min_capacity: number;
  max_capacity: number;
  orders_processed: number;
  orders_failed: number;
  // Flexible configuration
  auth_type: string;
  auth_header_name: string;
  auth_value_prefix: string;
  request_method: string;
  request_headers: Record<string, string>;
  request_body_template: Record<string, unknown>;
  response_success_path: string;
  response_success_value: string;
  response_reference_path: string;
  response_message_path: string;
  response_error_path: string;
  custom_handler: string | null;
}

interface OrderToProcess {
  id: string;
  phone_number: string;
  amount: number;
  plan_id: string;
  user_id: string;
  data_plans: {
    size_gb: number;
    network_id: string;
    networks: {
      name: string;
    };
  };
}

// Helper to get value from nested object using dot notation
function getNestedValue(obj: Record<string, unknown>, path: string): unknown {
  const keys = path.split(".");
  let value: unknown = obj;
  for (const key of keys) {
    if (value && typeof value === "object" && key in value) {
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
      // Auto-coerce to number if the entire replaced value is numeric (for APIs expecting integers)
      if (/^\d+$/.test(replaced)) {
        result[key] = parseInt(replaced, 10);
      } else if (/^\d+\.\d+$/.test(replaced)) {
        result[key] = parseFloat(replaced);
      } else {
        result[key] = replaced;
      }
    } else if (typeof value === "object" && value !== null) {
      result[key] = replaceTemplateVariables(value as Record<string, unknown>, variables);
    } else {
      result[key] = value;
    }
  }
  return result;
}

// Build authentication headers based on provider config
function buildAuthHeaders(
  provider: ExternalAPIProvider,
  apiKey: string
): Record<string, string> {
  const headers: Record<string, string> = { ...provider.request_headers };

  switch (provider.auth_type) {
    case "bearer":
      headers[provider.auth_header_name || "Authorization"] = 
        `${provider.auth_value_prefix || "Bearer "}${apiKey}`;
      break;
    case "header":
      headers[provider.auth_header_name || "X-API-Key"] = apiKey;
      break;
    case "basic":
      headers["Authorization"] = `Basic ${btoa(apiKey)}`;
      break;
    case "custom":
      // For custom auth, the header name and prefix are fully configurable
      if (provider.auth_header_name) {
        headers[provider.auth_header_name] = 
          `${provider.auth_value_prefix || ""}${apiKey}`;
      }
      break;
    // "query" type doesn't add headers, the key goes in URL
  }

  return headers;
}

// Build the request URL, adding API key if auth_type is "query"
function buildRequestUrl(
  provider: ExternalAPIProvider,
  apiKey: string
): string {
  let url = provider.api_url;
  
  if (provider.auth_type === "query") {
    const separator = url.includes("?") ? "&" : "?";
    url += `${separator}api_key=${encodeURIComponent(apiKey)}`;
  }
  
  return url;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    let providerId: string | null = null;
    let isManual = false;

    // Check if called with specific provider
    try {
      const body = await req.json();
      providerId = body.provider_id;
      isManual = body.manual || false;
    } catch {
      // Cron call with no body
    }

    const isCronAuthorized = verifyCronAuth(req);
    if (!isCronAuthorized) {
      if (!isManual) {
        return unauthorizedCronResponse();
      }
      const authResult = await verifyElevatedRole(
        req,
        supabaseUrl,
        supabaseAnonKey,
        ["super_admin"],
      );
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders);
      }
    }

    // Get active providers
    let providerQuery = supabase
      .from("external_api_providers")
      .select("*")
      .eq("is_active", true);

    if (providerId) {
      providerQuery = providerQuery.eq("id", providerId);
    } else {
      // For cron, only process providers with cron enabled
      providerQuery = providerQuery.eq("cron_enabled", true);
    }

    const { data: providers, error: providerError } = await providerQuery;

    if (providerError) {
      throw new Error(`Failed to fetch providers: ${providerError.message}`);
    }

    if (!providers || providers.length === 0) {
      return new Response(
        JSON.stringify({ message: "No active providers to process", processed: 0 }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    let totalProcessed = 0;
    let totalFailed = 0;

    for (const provider of providers as ExternalAPIProvider[]) {
      const startTime = Date.now();
      let providerProcessed = 0;
      let providerFailed = 0;

      try {
        // Build query for pending orders matching this provider's criteria
        const ordersQuery = supabase
          .from("transactions")
          .select(`
            id,
            phone_number,
            amount,
            plan_id,
            user_id,
            data_plans!inner (
              size_gb,
              network_id,
              networks!inner (
                name
              )
            )
          `)
          .eq("status", "pending")
          .eq("type", "purchase")
          .is("external_provider_id", null)
          .gte("data_plans.size_gb", provider.min_capacity)
          .lte("data_plans.size_gb", provider.max_capacity)
          .order("created_at", { ascending: true })
          .limit(provider.slug === "kuntanii" ? 50 : 20);

        const { data: orders, error: ordersError } = await ordersQuery;

        if (ordersError) {
          throw new Error(`Failed to fetch orders: ${ordersError.message}`);
        }

        if (!orders || orders.length === 0) {
          await supabase
            .from("external_api_providers")
            .update({
              last_run_at: new Date().toISOString(),
              last_run_status: "success",
              last_run_message: "No pending orders to process",
            })
            .eq("id", provider.id);
          continue;
        }

        const filteredOrders = (orders as unknown as OrderToProcess[]).filter((order) => {
          if (!provider.network_filter || provider.network_filter.length === 0) {
            return true;
          }
          const networkName = order.data_plans.networks.name.toLowerCase();
          return provider.network_filter.some(
            (filter) => networkName.includes(filter.toLowerCase()),
          );
        });

        if (filteredOrders.length === 0) {
          await supabase
            .from("external_api_providers")
            .update({
              last_run_at: new Date().toISOString(),
              last_run_status: "success",
              last_run_message: "No orders matched network/capacity filters",
            })
            .eq("id", provider.id);
          continue;
        }

        if (!provider.api_key_encrypted) {
          throw new Error(`API key not configured for provider ${provider.name}`);
        }

        const apiKeySecret = atob(provider.api_key_encrypted);

        if (provider.slug === "kuntanii") {
          const kuntaniiResults = { processed: 0, processFailed: 0 };
          await processKuntaniiBatch(
            supabase,
            provider,
            filteredOrders,
            apiKeySecret,
            kuntaniiResults,
          );
          providerProcessed = kuntaniiResults.processed;
          providerFailed = kuntaniiResults.processFailed;

          await supabase
            .from("external_api_providers")
            .update({
              last_run_at: new Date().toISOString(),
              last_run_status: providerFailed > 0 && providerProcessed === 0 ? "failed" : "success",
              last_run_message: `Processed ${providerProcessed}, failed ${providerFailed}`,
              orders_processed: (provider.orders_processed || 0) + providerProcessed,
              orders_failed: (provider.orders_failed || 0) + providerFailed,
            })
            .eq("id", provider.id);

          totalProcessed += providerProcessed;
          totalFailed += providerFailed;
          continue;
        }

        // Process each order
        for (const order of filteredOrders) {
          const orderStartTime = Date.now();

          try {
            // Mark order as being processed
            await supabase
              .from("transactions")
              .update({
                external_provider_id: provider.id,
                external_status: "processing",
                external_processed_at: new Date().toISOString(),
              })
              .eq("id", order.id);

            // Prepare template variables
            const sizeGb = order.data_plans.size_gb;
            const sizeMb = Math.round(sizeGb * 1000);
            const orderReference = provider.slug === "hubnet-ishare"
              ? hubnetIshareReference()
              : order.id;
            const templateVariables: Record<string, string> = {
              phone_number: order.phone_number,
              size_gb: String(sizeGb),
              capacity: String(sizeGb),
              capacity_mb: String(sizeMb),
              size_mb: String(sizeMb),
              network: order.data_plans.networks.name,
              network_name: order.data_plans.networks.name,
              amount: String(order.amount),
              order_id: order.id,
              reference: orderReference,
              api_key: apiKeySecret, // For body auth type
            };

            // Build request body from template
            const requestBody = replaceTemplateVariables(
              provider.request_body_template || { phoneNumber: "{{phone_number}}", capacity: "{{size_gb}}" },
              templateVariables
            );

            // Build headers with auth
            const headers = buildAuthHeaders(provider, apiKeySecret);

            // Build URL (potentially with API key for query auth)
            const requestUrl = buildRequestUrl(provider, apiKeySecret);

            // Make API request
            const apiResponse = await fetch(requestUrl, {
              method: provider.request_method || "POST",
              headers,
              body: provider.request_method !== "GET" ? JSON.stringify(requestBody) : undefined,
            });

            const processingTime = Date.now() - orderStartTime;
            
            // Handle response - try JSON first, fallback to text for error logging
            let responseBody: Record<string, unknown>;
            const responseText = await apiResponse.text();
            
            try {
              responseBody = JSON.parse(responseText);
            } catch {
              // API returned non-JSON (likely HTML error page)
              console.error(`Non-JSON response from ${provider.name}:`, responseText.substring(0, 500));
              
              // Log the error with raw response
              await supabase.from("external_api_logs").insert({
                provider_id: provider.id,
                transaction_id: order.id,
                action: "process_order",
                request_payload: requestBody,
                response_payload: { 
                  raw_response: responseText.substring(0, 2000),
                  http_status: apiResponse.status,
                  http_status_text: apiResponse.statusText,
                  error: "Non-JSON response received"
                },
                status: "failed",
                error_message: `HTTP ${apiResponse.status}: Non-JSON response (likely server error)`,
                processing_time_ms: processingTime,
              });
              
              // Clear provider assignment for retry
              await supabase
                .from("transactions")
                .update({ external_provider_id: null })
                .eq("id", order.id);
                
              providerFailed++;
              continue;
            }

            // Determine success based on configured path
            let isSuccess = false;
            let referenceId = "";
            let errorMessage = "";

            if (provider.slug === "dakazina-mtn") {
              isSuccess = apiResponse.status === 200 || apiResponse.status === 201;
              referenceId = String(
                getNestedValue(responseBody, "transaction_code") || order.id,
              );
              errorMessage = String(
                getNestedValue(responseBody, provider.response_error_path || "message") ||
                  `HTTP ${apiResponse.status}`,
              );
            } else if (provider.slug === "hubnet-ishare") {
              isSuccess = apiResponse.status === 200;
              referenceId = orderReference;
              errorMessage = String(
                getNestedValue(responseBody, provider.response_error_path || "message") ||
                  `HTTP ${apiResponse.status}`,
              );
            } else {
              const successValue = getNestedValue(responseBody, provider.response_success_path || "success");
              isSuccess = String(successValue) === (provider.response_success_value || "true") ||
                            successValue === true;

              referenceId = String(
                getNestedValue(
                  responseBody,
                  provider.response_reference_path || "data.purchaseId",
                ) || "",
              );

              if (!referenceId && isSuccess) {
                referenceId = order.id;
              }

              const message = getNestedValue(
                responseBody,
                isSuccess
                  ? (provider.response_message_path || "data.message")
                  : (provider.response_error_path || "message"),
              );
              errorMessage = String(message || "Unknown error");
            }

            // Get message from configured path (non-Dakazina)
            const message = errorMessage;

            // Log the API call
            await supabase.from("external_api_logs").insert({
              provider_id: provider.id,
              transaction_id: order.id,
              action: "process_order",
              request_payload: requestBody,
              response_payload: responseBody,
              status: isSuccess ? "success" : "failed",
              error_message: isSuccess ? null : String(message || "Unknown error"),
              external_reference: referenceId ? String(referenceId) : null,
              processing_time_ms: processingTime,
            });

            if (isSuccess) {
              const isInstantProvider = !provider.status_check_url;

              await supabase
                .from("transactions")
                .update({
                  external_reference: String(referenceId),
                  external_status: isInstantProvider ? "completed" : "initiated",
                  status: isInstantProvider ? "completed" : "processing",
                  external_provider_id: provider.id,
                  ...(isInstantProvider
                    ? { external_processed_at: new Date().toISOString() }
                    : {}),
                })
                .eq("id", order.id);

              await supabase.from("order_notes").insert({
                transaction_id: order.id,
                user_id: "00000000-0000-0000-0000-000000000000",
                message: isInstantProvider
                  ? `Order completed instantly via ${provider.name}. Reference: ${referenceId}.`
                  : `Order sent to ${provider.name}. Reference: ${referenceId}. Status: processing.`,
                note_type: "system",
              });

              providerProcessed++;
            } else {
              // Mark order as failed externally but keep for retry
              await supabase
                .from("transactions")
                .update({
                  external_status: "failed",
                  external_provider_id: null, // Allow retry with same or different provider
                })
                .eq("id", order.id);

              providerFailed++;
            }
          } catch (orderError) {
            console.error(`Error processing order ${order.id}:`, orderError);

            // Log the error
            await supabase.from("external_api_logs").insert({
              provider_id: provider.id,
              transaction_id: order.id,
              action: "process_order",
              status: "failed",
              error_message: orderError instanceof Error ? orderError.message : "Unknown error",
              processing_time_ms: Date.now() - orderStartTime,
            });

            // Reset order for retry
            await supabase
              .from("transactions")
              .update({
                external_provider_id: null,
                external_status: null,
              })
              .eq("id", order.id);

            providerFailed++;
          }
        }

        // Update provider stats
        const runDuration = Date.now() - startTime;
        await supabase
          .from("external_api_providers")
          .update({
            last_run_at: new Date().toISOString(),
            last_run_status: providerFailed === 0 ? "success" : "partial",
            last_run_message: `Processed ${providerProcessed}, Failed ${providerFailed} in ${runDuration}ms`,
            orders_processed: provider.orders_processed + providerProcessed,
            orders_failed: provider.orders_failed + providerFailed,
          })
          .eq("id", provider.id);

        totalProcessed += providerProcessed;
        totalFailed += providerFailed;
      } catch (providerError) {
        console.error(`Error with provider ${provider.name}:`, providerError);

        await supabase
          .from("external_api_providers")
          .update({
            last_run_at: new Date().toISOString(),
            last_run_status: "failed",
            last_run_message: providerError instanceof Error ? providerError.message : "Unknown error",
          })
          .eq("id", provider.id);
      }
    }

    return new Response(
      JSON.stringify({
        success: true,
        processed: totalProcessed,
        failed: totalFailed,
        providers_checked: providers.length,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in process-external-orders:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
