import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.2";
import {
  kuntaniiExtractStatus,
  kuntaniiIsCompleted,
  kuntaniiIsFailed,
  kuntaniiParseRateLimit,
} from "../_shared/kuntanii.ts";
import { processKuntaniiBatch } from "../_shared/kuntanii-batch.ts";
import { hubnetIshareReference } from "../_shared/hubnet-ishare.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface ExternalAPIProvider {
  id: string;
  name: string;
  slug: string;
  api_url: string;
  api_key_encrypted: string | null;
  is_active: boolean;
  cron_enabled: boolean;
  min_capacity: number | null;
  max_capacity: number | null;
  network_filter: string[] | null;
  request_method: string;
  request_body_template: Record<string, unknown> | null;
  request_headers: Record<string, string> | null;
  auth_type: string;
  auth_header_name: string | null;
  auth_value_prefix: string | null;
  response_success_path: string;
  response_success_value: string;
  response_reference_path: string;
  response_message_path: string;
  response_error_path: string;
  orders_processed: number | null;
  orders_failed: number | null;
  // Status check config
  status_check_url: string | null;
  status_check_method: string;
  status_check_auth_in_query: boolean;
  status_check_body_template: Record<string, unknown> | null;
  status_response_status_path: string | null;
  status_response_completed_values: string[] | null;
  status_response_failed_values: string[] | null;
}

interface OrderToProcess {
  id: string;
  phone_number: string;
  data_plans: { size_gb: number; network_id: string; networks: { name: string } } | null;
}

interface OrderToCheck {
  id: string;
  external_reference: string;
  external_provider_id: string;
  provider: ExternalAPIProvider;
}

// Helper to get value from nested object using dot notation
function getNestedValue(obj: Record<string, unknown>, path: string | null | undefined): unknown {
  if (!path) return undefined;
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
// Supports type coercion: if the entire string is a template variable and the target type is different,
// it will attempt to convert (e.g., "{{capacity}}" with capacity="5" becomes 5 as number if field expects int)
function replaceTemplateVariables(
  template: Record<string, unknown>,
  variables: Record<string, string>,
  numericFields: string[] = ["amount", "capacity", "size", "quantity", "volume"] // Fields that should be numbers
): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(template)) {
    if (typeof value === "string") {
      // Check if the entire value is a single template variable (e.g., "{{capacity}}")
      const singleVarMatch = value.match(/^\{\{(\w+)\}\}$/);
      if (singleVarMatch) {
        const varName = singleVarMatch[1];
        const varValue = variables[varName];
        if (varValue !== undefined) {
          // If this field should be numeric, convert to number
          if (numericFields.some(f => key.toLowerCase().includes(f))) {
            const numValue = parseInt(varValue, 10);
            result[key] = isNaN(numValue) ? varValue : numValue;
          } else {
            result[key] = varValue;
          }
        } else {
          result[key] = value;
        }
      } else {
        // Multiple variables or mixed content - replace as strings
        let replaced = value;
        for (const [varName, varValue] of Object.entries(variables)) {
          replaced = replaced.replace(new RegExp(`\\{\\{${varName}\\}\\}`, "g"), varValue);
        }
        result[key] = replaced;
      }
    } else if (typeof value === "object" && value !== null) {
      result[key] = replaceTemplateVariables(value as Record<string, unknown>, variables, numericFields);
    } else {
      result[key] = value;
    }
  }
  return result;
}

// Build auth headers based on provider config
function buildAuthHeaders(provider: ExternalAPIProvider, apiKey: string): Record<string, string> {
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
      if (provider.auth_header_name) {
        headers[provider.auth_header_name] = `${provider.auth_value_prefix || ""}${apiKey}`;
      }
      break;
    // "body" auth type - API key is passed in request body, not headers
    case "body":
      // No auth headers needed, key will be in request body template
      break;
  }

  return headers;
}

// Sanitize payload for logging - remove sensitive data
function sanitizeForLogging(payload: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!payload) return null;
  const sanitized = { ...payload };
  const sensitiveKeys = ['api_key', 'apikey', 'password', 'secret', 'token', 'authorization', 'auth'];
  for (const key of Object.keys(sanitized)) {
    const lowerKey = key.toLowerCase();
    if (sensitiveKeys.some(s => lowerKey.includes(s))) {
      sanitized[key] = '[REDACTED]';
    }
  }
  return sanitized;
}

function extractJsonFromResponse(responseText: string): Record<string, unknown> {
  try {
    return JSON.parse(responseText);
  } catch {
    const jsonStart = responseText.indexOf("{");
    const jsonEnd = responseText.lastIndexOf("}");
    if (jsonStart !== -1 && jsonEnd !== -1 && jsonEnd > jsonStart) {
      try {
        return JSON.parse(responseText.substring(jsonStart, jsonEnd + 1));
      } catch {
        return { raw_response: responseText, parse_error: true };
      }
    }
    return { raw_response: responseText, parse_error: true };
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    // Validate request origin - only allow from pg_cron or with service role key
    const authHeader = req.headers.get("authorization");
    const cronSecret = Deno.env.get("CRON_SECRET");
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    
    const isAuthorized = 
      authHeader?.includes(supabaseServiceKey) ||
      (cronSecret && req.headers.get("x-cron-secret") === cronSecret);
    
    if (!isAuthorized) {
      console.warn("Unauthorized cron request attempt");
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    // =============================================
    // EARLY EXIT: Check if there's any work to do
    // =============================================
    // Count pending orders (need processing) and processing orders (need status check)
    const [{ count: pendingCount }, { count: processingCount }] = await Promise.all([
      supabase
        .from("transactions")
        .select("id", { count: "exact", head: true })
        .eq("status", "pending")
        .eq("type", "purchase")
        .is("external_provider_id", null),
      supabase
        .from("transactions")
        .select("id", { count: "exact", head: true })
        .eq("status", "processing")
        .not("external_reference", "is", null)
        .not("external_provider_id", "is", null),
    ]);

    if ((pendingCount || 0) === 0 && (processingCount || 0) === 0) {
      console.log("No pending or processing orders found. Skipping cron run.");
      return new Response(
        JSON.stringify({ success: true, skipped: true, message: "No orders to process" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`Found ${pendingCount || 0} pending and ${processingCount || 0} processing orders. Running cron...`);

    const results = {
      processed: 0,
      processFailed: 0,
      checked: 0,
      delivered: 0,
      checkFailed: 0,
    };

    // =============================================
    // STEP 1: Process pending orders (send to API)
    // =============================================
    console.log("Step 1: Processing pending orders...");

    const { data: providers, error: providersError } = await supabase
      .from("external_api_providers")
      .select("*")
      .eq("is_active", true)
      .eq("cron_enabled", true);

    if (providersError) {
      console.error("Error fetching providers:", providersError);
    } else if (providers && providers.length > 0) {
      // Network-specific providers first so MTN-only APIs claim orders before catch-all providers.
      const sortedProviders = [...(providers as ExternalAPIProvider[])].sort((a, b) => {
        const aScore = a.network_filter?.length ? 0 : 1;
        const bScore = b.network_filter?.length ? 0 : 1;
        return aScore - bScore;
      });

      for (const provider of sortedProviders) {
        const providerResults = { processed: 0, processFailed: 0 };

        if (!provider.api_key_encrypted) {
          console.warn(`Skipping ${provider.name}: No API key configured`);
          await supabase
            .from("external_api_providers")
            .update({
              last_run_at: new Date().toISOString(),
              last_run_status: "failed",
              last_run_message: "No API key configured",
            })
            .eq("id", provider.id);
          continue;
        }

        const apiKey = atob(provider.api_key_encrypted);

        // Build query for pending orders matching this provider's criteria
        // Storefront orders ARE included - they only reach 'pending' status AFTER payment confirmation
        // (storefront-webhook or verify-storefront-payments creates the transaction only when payment is confirmed)
        let query = supabase
          .from("transactions")
          .select(`
            id,
            phone_number,
            plan_id,
            source,
            data_plans!inner (
              size_gb,
              network_id,
              networks!inner (name)
            )
          `)
          .eq("status", "pending")
          .eq("type", "purchase")
          .is("external_provider_id", null)
          .order("created_at", { ascending: true });

        const { data: orders, error: ordersError } = await query.limit(20);

        if (ordersError) {
          console.error(`Error fetching orders for ${provider.name}:`, ordersError);
          continue;
        }

        if (!orders || orders.length === 0) {
          console.log(`No pending orders for ${provider.name}`);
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

        // Filter by network and capacity if configured
        let filteredOrders = orders as unknown as OrderToProcess[];
        if (provider.network_filter && provider.network_filter.length > 0) {
          filteredOrders = filteredOrders.filter(order => {
            const networkName = order.data_plans?.networks?.name?.toLowerCase() || "";
            return provider.network_filter!.some(n => networkName.includes(n.toLowerCase()));
          });
        }
        // Apply capacity filters
        if (provider.min_capacity !== null) {
          filteredOrders = filteredOrders.filter(order => 
            (order.data_plans?.size_gb || 0) >= provider.min_capacity!
          );
        }
        if (provider.max_capacity !== null) {
          filteredOrders = filteredOrders.filter(order => 
            (order.data_plans?.size_gb || 0) <= provider.max_capacity!
          );
        }

        console.log(`Processing ${filteredOrders.length} orders for ${provider.name}`);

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

        if (provider.slug === "kuntanii") {
          await processKuntaniiBatch(supabase, provider, filteredOrders, apiKey, providerResults);
        } else for (const order of filteredOrders) {
          const startTime = Date.now();

          try {
            // Mark as processing
            await supabase
              .from("transactions")
              .update({ status: "processing" })
              .eq("id", order.id);

            // Build request
            const headers = buildAuthHeaders(provider, apiKey);
            let body: string | undefined;
            let orderReference = order.id;

            if (provider.request_body_template) {
              const networkName = order.data_plans?.networks?.name || "";
              const sizeGb = order.data_plans?.size_gb || 0;
              const sizeMb = Math.round(sizeGb * 1000);
              if (provider.slug === "hubnet-ishare") {
                orderReference = hubnetIshareReference();
              }
              const templateVars: Record<string, string> = {
                phone_number: order.phone_number,
                phone: order.phone_number, // Alias for phone_number
                receiver: order.phone_number, // Alias for DataHub
                capacity: String(sizeGb),
                size_gb: String(sizeGb),
                capacity_mb: String(sizeMb),
                size_mb: String(sizeMb),
                network: networkName,
                network_name: networkName,
                api_key: apiKey, // Allow API key in body for "body" auth type
                order_id: order.id, // Order ID for bulk APIs like EasyDataGH
                reference: orderReference,
              };
              const requestBody = replaceTemplateVariables(provider.request_body_template, templateVars);
              
              // Check if using form-urlencoded content type
              const contentType = (headers["Content-Type"] || headers["content-type"] || "").toLowerCase();
              if (contentType.includes("x-www-form-urlencoded")) {
                // Build form-urlencoded body
                const formParams = new URLSearchParams();
                for (const [key, value] of Object.entries(requestBody)) {
                  formParams.append(key, String(value));
                }
                body = formParams.toString();
              } else {
                body = JSON.stringify(requestBody);
              }
            }

            // Log request without sensitive data
            console.log(`Sending request to ${provider.name} API`);

            const response = await fetch(provider.api_url, {
              method: provider.request_method || "POST",
              headers,
              body,
            });

            const responseText = await response.text();
            console.log(`Response status: ${response.status}`);
            
            // Use helper to extract JSON, handling PHP warnings and garbage text
            const responseBody = extractJsonFromResponse(responseText);
            const processingTime = Date.now() - startTime;

            // Check success - handle different response formats
            let isSuccess = false;
            let externalReference = "";
            let errorMessage = "";

            // Dakazina: success = HTTP 200/201, reference = transaction_code
            if (provider.slug === "dakazina-mtn") {
              isSuccess = response.status === 200 || response.status === 201;
              externalReference = String(
                responseBody.transaction_code || order.id,
              );
              errorMessage = String(
                responseBody.message || `HTTP ${response.status}`,
              );
            } else if (provider.slug === "hubnet-ishare") {
              isSuccess = response.status === 200;
              externalReference = orderReference;
              errorMessage = String(
                responseBody.message || `HTTP ${response.status}`,
              );
            } else if (provider.slug === "easydatagh-mtn" || provider.slug === "dataverse") {
              const successfulOrders = responseBody.successful_orders as Array<{order_reference: string}> | undefined;
              const failedOrders = responseBody.failed_orders as Array<{order_reference: string; message: string}> | undefined;
              
              if (successfulOrders && Array.isArray(successfulOrders) && successfulOrders.length > 0) {
                isSuccess = true;
                externalReference = String(successfulOrders[0]?.order_reference || order.id);
              } else if (failedOrders && Array.isArray(failedOrders) && failedOrders.length > 0) {
                isSuccess = false;
                errorMessage = failedOrders[0]?.message || "Order failed";
              } else {
                isSuccess = false;
                errorMessage = responseBody.message as string || "Unknown API response";
              }
            } else {
              // Standard response format
              const successValue = getNestedValue(responseBody, provider.response_success_path);
              const expectedSuccessValue = provider.response_success_value || "";
              
              // Support both exact match and "contains" match for message-based success checks
              // e.g., "Order created successfully" should match a message containing that text
              const successValueStr = String(successValue || "").toLowerCase();
              const expectedValueLower = expectedSuccessValue.toLowerCase();
              
              isSuccess = successValue === true || 
                successValueStr === expectedValueLower ||
                (expectedValueLower.length > 3 && successValueStr.includes(expectedValueLower)); // Contains match for longer phrases
              
              externalReference = String(getNestedValue(responseBody, provider.response_reference_path) || "");
              const errorValue = getNestedValue(responseBody, provider.response_error_path);
              errorMessage = String(errorValue || responseBody.message || "API call failed");
            }

            // Parse request payload for logging (handle both JSON and form-urlencoded)
            let requestPayloadForLog: Record<string, unknown> | null = null;
            if (body) {
              const contentType = (headers["Content-Type"] || headers["content-type"] || "").toLowerCase();
              if (contentType.includes("x-www-form-urlencoded")) {
                // Convert form-urlencoded to object for logging
                const params = new URLSearchParams(body);
                requestPayloadForLog = {};
                for (const [key, value] of params.entries()) {
                  requestPayloadForLog[key] = value;
                }
              } else {
                try {
                  requestPayloadForLog = JSON.parse(body);
                } catch {
                  requestPayloadForLog = { raw_body: body };
                }
              }
            }

            // Log the request with sanitized payloads
            await supabase.from("external_api_logs").insert({
              provider_id: provider.id,
              transaction_id: order.id,
              action: "process_order",
              request_payload: sanitizeForLogging(requestPayloadForLog),
              response_payload: sanitizeForLogging(responseBody),
              status: isSuccess ? "success" : "failed",
              error_message: isSuccess ? null : errorMessage,
              processing_time_ms: processingTime,
            });

            if (isSuccess) {
              // Check if this provider has no status check (instant complete/fail)
              const isInstantProvider = !provider.status_check_url;
              
              if (isInstantProvider) {
                // Mark as completed immediately - no status check needed
                await supabase
                  .from("transactions")
                  .update({
                    status: "completed",
                    external_provider_id: provider.id,
                    external_reference: externalReference || `instant-${Date.now()}`,
                    external_status: "completed",
                    external_processed_at: new Date().toISOString(),
                  })
                  .eq("id", order.id);

                // Add order note for instant completion
                await supabase.from("order_notes").insert({
                  transaction_id: order.id,
                  user_id: "00000000-0000-0000-0000-000000000000", // System user
                  message: `Order completed instantly via ${provider.name} API. No status check required. Status changed to completed.`,
                  note_type: "system",
                });

                providerResults.processed++;
                results.delivered++;
                console.log(`Order ${order.id} completed instantly via ${provider.name}`);
              } else {
                // Normal flow - mark as processing and wait for status check
                await supabase
                  .from("transactions")
                  .update({
                    status: "processing", // CRITICAL: Change status to processing so status check can find it
                    external_provider_id: provider.id,
                    external_reference: externalReference,
                    external_status: "initiated",
                    external_processed_at: new Date().toISOString(),
                  })
                  .eq("id", order.id);

                // Add order note for successful API submission
                await supabase.from("order_notes").insert({
                  transaction_id: order.id,
                  user_id: "00000000-0000-0000-0000-000000000000", // System user
                  message: `Order sent to ${provider.name} API. Reference: ${externalReference}. Status changed to processing.`,
                  note_type: "system",
                });

                providerResults.processed++;
                console.log(`Order ${order.id} sent successfully, ref: ${externalReference}`);
              }
            } else {
              // Keep order as pending (not failed) so it can be retried when the issue is resolved
              await supabase
                .from("transactions")
                .update({ 
                  status: "pending",
                  external_provider_id: null, // Clear provider assignment for retry
                  external_status: null,
                })
                .eq("id", order.id);

              // Add order note for failed API submission - but order remains pending for retry
              await supabase.from("order_notes").insert({
                transaction_id: order.id,
                user_id: "00000000-0000-0000-0000-000000000000", // System user
                message: `API submission to ${provider.name} failed. Error: ${errorMessage}. Order kept as pending for retry.`,
                note_type: "system",
              });

              providerResults.processFailed++;
              console.log(`Order ${order.id} failed to send, kept as pending for retry`);
            }
          } catch (error) {
            console.error(`Error processing order ${order.id}:`, error);
            
            // Keep order as pending (not failed) so it can be retried when the issue is resolved
            await supabase
              .from("transactions")
              .update({ 
                status: "pending",
                external_provider_id: null, // Clear provider assignment for retry
                external_status: null,
              })
              .eq("id", order.id);

            await supabase.from("external_api_logs").insert({
              provider_id: provider.id,
              transaction_id: order.id,
              action: "process_order",
              status: "failed",
              error_message: error instanceof Error ? error.message : "Unknown error",
              processing_time_ms: Date.now() - startTime,
            });

            // Add order note for the error
            await supabase.from("order_notes").insert({
              transaction_id: order.id,
              user_id: "00000000-0000-0000-0000-000000000000",
              message: `API error: ${error instanceof Error ? error.message : "Unknown error"}. Order kept as pending for retry.`,
              note_type: "system",
            });

            providerResults.processFailed++;
          }
        }

        results.processed += providerResults.processed;
        results.processFailed += providerResults.processFailed;

        // Update provider stats
        await supabase
          .from("external_api_providers")
          .update({
            last_run_at: new Date().toISOString(),
            last_run_status: providerResults.processFailed > 0 && providerResults.processed === 0 ? "failed" : "success",
            last_run_message: `Processed ${providerResults.processed}, failed ${providerResults.processFailed}`,
            orders_processed: (provider.orders_processed || 0) + providerResults.processed,
            orders_failed: (provider.orders_failed || 0) + providerResults.processFailed,
          })
          .eq("id", provider.id);
      }
    }

    // =============================================
    // STEP 2: Check status of processing orders
    // =============================================
    console.log("Step 2: Checking status of processing orders...");

    // Fetch per-provider batches to ensure fairness (each provider gets checked)
    const { data: activeProviders } = await supabase
      .from("external_api_providers")
      .select("id, name, slug")
      .eq("is_active", true)
      .not("status_check_url", "is", null);

    const allProcessingOrders: typeof processingOrdersTyped = [];
    type ProcessingOrderType = {
      id: string;
      external_reference: string;
      external_provider_id: string;
      external_api_providers: ExternalAPIProvider;
    };
    let processingOrdersTyped: ProcessingOrderType[] = [];

    if (activeProviders && activeProviders.length > 0) {
      for (const ap of activeProviders) {
        const { data: providerOrders } = await supabase
          .from("transactions")
          .select(`
            id,
            external_reference,
            external_provider_id,
            external_api_providers!inner (
              id, name, slug, api_key_encrypted, is_active,
              status_check_url, status_check_method, status_check_auth_in_query,
              status_check_body_template, status_response_status_path,
              status_response_completed_values, status_response_failed_values,
              auth_type, auth_header_name, auth_value_prefix, request_headers
            )
          `)
          .eq("status", "processing")
          .eq("external_provider_id", ap.id)
          .not("external_reference", "is", null)
          .order("created_at", { ascending: true })
          .limit(3);

        if (providerOrders && providerOrders.length > 0) {
          console.log(`Fetched ${providerOrders.length} processing orders for ${ap.name}`);
          allProcessingOrders.push(...(providerOrders as unknown as ProcessingOrderType[]));
        }
      }
    }

    const processingError = null;
    const processingOrders = allProcessingOrders;

    if (processingError) {
      console.error("Error fetching processing orders:", processingError);
    } else if (processingOrders && processingOrders.length > 0) {
      console.log(`Checking ${processingOrders.length} processing orders across ${activeProviders?.length || 0} providers...`);

      for (const order of processingOrders) {
        const provider = order.external_api_providers as unknown as ExternalAPIProvider;

        if (!provider.status_check_url || !provider.is_active || !provider.api_key_encrypted) {
          continue;
        }

        const startTime = Date.now();
        const apiKey = atob(provider.api_key_encrypted);

        try {
          // Build status check URL
          let statusUrl = provider.status_check_url;
          const method = provider.status_check_method || "GET";

          // Handle provider-specific URL formats
          if (provider.slug === "easydatagh-mtn") {
            // EasyDataGH uses {{reference}} in URL
            statusUrl = statusUrl.replace("{{reference}}", encodeURIComponent(order.external_reference));
          } else if (provider.slug === "datahub-mtn") {
            // DataHub uses {{external_reference}} in URL path
            statusUrl = statusUrl.replace("{{external_reference}}", encodeURIComponent(order.external_reference));
          } else if (provider.slug === "codecraft-telecel" || provider.slug === "codecraft-bigtime") {
            // CodeCraft uses GET with reference_id query param
            const separator = statusUrl.includes("?") ? "&" : "?";
            statusUrl += `${separator}reference_id=${encodeURIComponent(order.external_reference)}`;
          } else if (statusUrl.includes("{{external_reference}}")) {
            // Generic handler for providers using {{external_reference}} in URL
            statusUrl = statusUrl.replace("{{external_reference}}", encodeURIComponent(order.external_reference));
          } else if (method === "GET" && provider.status_check_auth_in_query) {
            const separator = statusUrl.includes("?") ? "&" : "?";
            statusUrl += `${separator}order_id=${encodeURIComponent(order.external_reference)}&api_key=${encodeURIComponent(apiKey)}`;
          } else if (method === "GET") {
            const separator = statusUrl.includes("?") ? "&" : "?";
            statusUrl += `${separator}order_id=${encodeURIComponent(order.external_reference)}`;
          }

          // Build headers - for POST with body template, use JSON content type
          let headers: Record<string, string> = {};
          const isCodeCraft = provider.slug === "codecraft-telecel" || provider.slug === "codecraft-bigtime";
          
          if (method === "POST" && provider.status_check_body_template) {
            headers = { "Content-Type": "application/json" };
          } else if (isCodeCraft) {
            // CodeCraft always requires x-api-key in header for status checks
            headers = { ...provider.request_headers, "x-api-key": apiKey } as Record<string, string>;
          } else if (provider.status_check_auth_in_query) {
            headers = { ...provider.request_headers } as Record<string, string>;
          } else {
            headers = buildAuthHeaders(provider, apiKey);
          }

          // Build body for POST
          let body: string | undefined;
          if (method === "POST" && provider.status_check_body_template) {
            const templateVars: Record<string, string> = {
              order_id: order.id, // Use actual order ID for reference
              external_reference: order.external_reference,
              api_key: apiKey,
            };
            const requestBody = replaceTemplateVariables(provider.status_check_body_template, templateVars);
            body = JSON.stringify(requestBody);
            console.log(`Status check body for ${order.id}:`, body);
          }

          const response = await fetch(statusUrl, { method, headers, body });
          const responseText = await response.text();
          // Use helper to extract JSON, handling PHP warnings and garbage text from CodeCraft
          const responseBody = extractJsonFromResponse(responseText);
          const processingTime = Date.now() - startTime;

          // Log the check with sanitized payload
          await supabase.from("external_api_logs").insert({
            provider_id: provider.id,
            transaction_id: order.id,
            action: "check_status",
            response_payload: sanitizeForLogging(responseBody),
            status: response.ok ? "success" : "failed",
            external_reference: order.external_reference,
            processing_time_ms: processingTime,
          });

          results.checked++;

          // Handle provider-specific response formats
          let isCompletedFlag = false;
          let isFailed = false;
          let statusValue = "";

          if (provider.slug === "easydatagh-mtn") {
            // EasyDataGH returns {"status": "success"} for completed orders
            statusValue = String(responseBody.status || "").toLowerCase();
            isCompletedFlag = statusValue === "success";
            isFailed = statusValue === "failed" || statusValue === "error";
            
            if (response.status !== 200) {
              await supabase
                .from("transactions")
                .update({ external_status_checked_at: new Date().toISOString() })
                .eq("id", order.id);
              continue;
            }
          } else if (provider.slug === "codecraft-telecel" || provider.slug === "codecraft-bigtime") {
            // CodeCraft Telecel/Bigtime returns:
            // {"status": 200, "success": true, "message": "Order found", "data": {"beneficiary": "...", "order_status": "Pending|Delivered"}}
            const httpStatus = responseBody.status;
            const successFlag = responseBody.success;
            
            // Use the configured status_response_status_path to get the order status
            const statusPath = provider.status_response_status_path || "data.order_status";
            const rawStatusValue = getNestedValue(responseBody, statusPath);
            statusValue = String(rawStatusValue || "").toLowerCase();
            
            console.log(`CodeCraft ${provider.slug} status check for ${order.id}: http_status=${httpStatus}, success=${successFlag}, status_path=${statusPath}, order_status=${statusValue}`);
            
            // Use configured completed values to determine success (Delivered for CodeCraft)
            const completedValues = provider.status_response_completed_values || ["delivered", "successful", "success", "completed"];
            isCompletedFlag = (httpStatus === 200 || successFlag === true) && 
              completedValues.some(v => statusValue === v.toLowerCase());
            
            // Check for failed values
            const failedVals = provider.status_response_failed_values || ["failed", "failure", "cancelled"];
            isFailed = failedVals.some(v => statusValue === v.toLowerCase());
            
            if (response.status !== 200) {
              await supabase
                .from("transactions")
                .update({ external_status_checked_at: new Date().toISOString() })
                .eq("id", order.id);
              continue;
            }
          } else if (provider.slug === "kuntanii") {
            const rateLimit = kuntaniiParseRateLimit(response, responseBody as Record<string, unknown>);
            if (rateLimit.limited) {
              console.warn(`Kuntanii status rate limited for ${order.external_reference}. Retry after ${rateLimit.retryAfter}s`);
              break;
            }

            statusValue = kuntaniiExtractStatus(responseBody as Record<string, unknown>).toLowerCase();

            if (response.status !== 200) {
              await supabase
                .from("transactions")
                .update({ external_status_checked_at: new Date().toISOString() })
                .eq("id", order.id);
              continue;
            }

            isCompletedFlag = kuntaniiIsCompleted(statusValue);
            isFailed = kuntaniiIsFailed(statusValue);
          } else if (provider.slug === "datahub-mtn") {
            // DataHub returns {"message": "...", "data": {"status": "success", "order": {"status": "pending|success|failed"}}}
            const dataStatus = String(getNestedValue(responseBody, "data.status") || "").toLowerCase();
            const statusPath = provider.status_response_status_path || "data.order.status";
            const rawStatusValue = getNestedValue(responseBody, statusPath);
            statusValue = String(rawStatusValue || "").toLowerCase();
            
            console.log(`DataHub status check for ${order.id}: data.status=${dataStatus}, order.status=${statusValue}`);
            
            // DataHub: data.status must be "success" AND order.status must match completed values
            const completedValues = provider.status_response_completed_values || ["success", "successful", "delivered", "completed"];
            isCompletedFlag = dataStatus === "success" && 
              completedValues.some(v => statusValue === v.toLowerCase());
            
            // Check for failed values
            const failedVals = provider.status_response_failed_values || ["failed", "fail", "cancel", "cancelled", "error"];
            isFailed = failedVals.some(v => statusValue === v.toLowerCase());
            
            if (response.status !== 200) {
              await supabase
                .from("transactions")
                .update({ external_status_checked_at: new Date().toISOString() })
                .eq("id", order.id);
              continue;
            }
          } else {
            // Generic handler - use provider's configured paths
            // This handles Databundles Hub and any other providers
            console.log(`Generic status check for ${provider.name} order ${order.id}, response:`, JSON.stringify(responseBody).substring(0, 500));
            
            if (response.status !== 200) {
              console.log(`Non-200 response (${response.status}) for ${provider.name} order ${order.id}`);
              await supabase
                .from("transactions")
                .update({ external_status_checked_at: new Date().toISOString() })
                .eq("id", order.id);
              continue;
            }

            // Try configured status path first, then common alternatives
            const configuredPath = provider.status_response_status_path;
            let rawStatus = configuredPath ? getNestedValue(responseBody, configuredPath) : undefined;
            
            // If configured path didn't work, try common response structures
            if (rawStatus === undefined) {
              const fallbackPaths = [
                "data.orderStatus", "data.order_status", "data.status",
                "order.status", "order.orderStatus", "orderStatus", "status"
              ];
              for (const path of fallbackPaths) {
                const val = getNestedValue(responseBody, path);
                if (val !== undefined) {
                  rawStatus = val;
                  console.log(`Found status at fallback path '${path}': ${val}`);
                  break;
                }
              }
            }
            
            statusValue = String(rawStatus || "").toLowerCase();
            
            // Also check is_completed flag at various paths
            const isCompletedPaths = ["order.is_completed", "data.is_completed", "is_completed", "data.order.is_completed"];
            let isCompletedBool = false;
            for (const path of isCompletedPaths) {
              const val = getNestedValue(responseBody, path);
              if (val === true || val === 1 || val === "1" || val === "true") {
                isCompletedBool = true;
                break;
              }
            }
            
            // Also check top-level success flag
            const hasSuccessFlag = responseBody.success === true;
            
            const completedValues = provider.status_response_completed_values || ["delivered", "completed", "success"];
            isCompletedFlag = isCompletedBool || 
              completedValues.some(v => statusValue === v.toLowerCase()) ||
              (hasSuccessFlag && statusValue === "");  // If success:true and no status field, consider completed
            
            // Check for failed values
            const failedVals = provider.status_response_failed_values || ["failed", "cancelled", "rejected"];
            isFailed = failedVals.some(v => statusValue === v.toLowerCase());
            
            console.log(`Generic provider ${provider.name} status check for ${order.id}: statusValue=${statusValue}, isCompleted=${isCompletedFlag}, isFailed=${isFailed}, isCompletedBool=${isCompletedBool}, hasSuccessFlag=${hasSuccessFlag}`);
          }
          const failedValues = provider.status_response_failed_values || ["failed", "cancelled", "rejected"];
          if (!isFailed) {
            isFailed = failedValues.some(v => statusValue === v.toLowerCase());
          }

          if (isCompletedFlag) {
            await supabase
              .from("transactions")
              .update({
                status: "completed",
                external_status: "completed",
                external_status_checked_at: new Date().toISOString(),
              })
              .eq("id", order.id);

            // Add order note for completion
            await supabase.from("order_notes").insert({
              transaction_id: order.id,
              user_id: "00000000-0000-0000-0000-000000000000", // System user
              message: `Order completed via ${provider.name} API. External reference: ${order.external_reference}. Status changed to completed.`,
              note_type: "system",
            });

            results.delivered++;
            console.log(`Order ${order.id} marked as completed`);
          } else if (isFailed) {
            // Keep order as pending (not failed) so it can be retried when the issue is resolved
            await supabase
              .from("transactions")
              .update({
                status: "pending", // Keep as pending for retry
                external_status: "api_failed",
                external_status_checked_at: new Date().toISOString(),
                external_provider_id: null, // Clear provider for retry
                external_reference: null, // Clear reference for retry
              })
              .eq("id", order.id);

            // Add order note for failure - but order remains pending for retry
            await supabase.from("order_notes").insert({
              transaction_id: order.id,
              user_id: "00000000-0000-0000-0000-000000000000", // System user
              message: `API status check returned failed via ${provider.name}. External reference: ${order.external_reference}. Status: ${statusValue}. Order kept as pending for retry.`,
              note_type: "system",
            });

            results.checkFailed++;
            console.log(`Order ${order.id} API failed, kept as pending for retry`);
          } else {
            await supabase
              .from("transactions")
              .update({ external_status_checked_at: new Date().toISOString() })
              .eq("id", order.id);
          }
        } catch (error) {
          console.error(`Error checking order ${order.id}:`, error);

          await supabase.from("external_api_logs").insert({
            provider_id: provider.id,
            transaction_id: order.id,
            action: "check_status",
            status: "failed",
            error_message: error instanceof Error ? error.message : "Unknown error",
            external_reference: order.external_reference,
            processing_time_ms: Date.now() - startTime,
          });
        }
      }
    }

    console.log("Cron job completed:", results);

    return new Response(
      JSON.stringify({
        success: true,
        ...results,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Error in external-api-cron:", error);
    return new Response(
      JSON.stringify({ error: error instanceof Error ? error.message : "Unknown error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
