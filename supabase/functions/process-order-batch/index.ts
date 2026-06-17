import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key",
};

interface OrderRequest {
  phone_number: string;
  network: string;
  size_gb: number;
  agent_id?: string;
  reference?: string; // Optional client reference
}

interface BatchRequest {
  orders: OrderRequest[];
}

interface OrderResult {
  index: number;
  success: boolean;
  data?: {
    orderId: string;
    transactionReference: string;
    network: string;
    size: string;
    price: number;
    beneficiary: string;
    status: string;
    message: string;
    timestamp: string;
  };
  error?: string;
  code?: string;
}

const MAX_BATCH_SIZE = 50;
const MAX_REQUEST_SIZE = 100 * 1024; // 100KB for batch

async function hashApiKey(apiKey: string): Promise<string> {
  const data = new TextEncoder().encode(apiKey);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function getClientIP(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
         req.headers.get("x-real-ip") ||
         req.headers.get("cf-connecting-ip") ||
         "unknown";
}

function isOriginAllowed(req: Request, allowedUrls: string[] | null): boolean {
  if (!allowedUrls || allowedUrls.length === 0) return true;
  const origin = req.headers.get("origin") || req.headers.get("referer") || "";
  const normalize = (url: string): string => {
    try { return new URL(url.trim()).origin.toLowerCase(); }
    catch { return url.trim().toLowerCase().replace(/\/+$/, ""); }
  };
  const reqOrigin = normalize(origin);
  if (!reqOrigin) return true;
  return allowedUrls.some(url => url === "*" || normalize(url) === reqOrigin);
}

serve(async (req) => {
  const startTime = Date.now();

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const clientIP = getClientIP(req);

  const respond = (body: Record<string, unknown>, status: number) => {
    return new Response(JSON.stringify(body), {
      status,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  };

  try {
    // Check request size
    const contentLength = parseInt(req.headers.get("content-length") || "0");
    if (contentLength > MAX_REQUEST_SIZE) {
      return respond({ error: "Request body too large", max_size: MAX_REQUEST_SIZE }, 413);
    }

    const apiKey = req.headers.get("x-api-key");
    if (!apiKey) {
      return respond({ error: "API key is required", code: "MISSING_API_KEY" }, 401);
    }

    const apiKeyHash = await hashApiKey(apiKey);

    // Validate API key
    const { data: apiKeyData, error: keyError } = await supabase
      .from("admin_api_keys")
      .select("id, admin_id, is_active, allowed_ips, webhook_url, test_mode")
      .eq("api_key_hash", apiKeyHash)
      .single();

    if (keyError || !apiKeyData) {
      return respond({ error: "Invalid API key", code: "INVALID_API_KEY" }, 401);
    }

    if (!apiKeyData.is_active) {
      return respond({ error: "API key is inactive", code: "INACTIVE_API_KEY" }, 401);
    }

    const adminId = apiKeyData.admin_id;

    // Origin/URL whitelist check - disabled, API key auth is sufficient

    // Rate limiting for batch (10 batch requests per minute)
    const { data: rateLimitOk } = await supabase.rpc("check_action_rate_limit", {
      _user_id: adminId,
      _action: "api_batch_request",
      _max_count: 10,
      _window_seconds: 60,
    });

    if (!rateLimitOk) {
      return respond({ 
        error: "Rate limit exceeded", 
        code: "RATE_LIMIT_EXCEEDED",
        message: "Maximum 10 batch requests per minute",
        retry_after: 60 
      }, 429);
    }

    // Parse body
    const bodyText = await req.text();
    let batchRequest: BatchRequest;
    
    try {
      batchRequest = JSON.parse(bodyText);
    } catch {
      return respond({ error: "Invalid JSON body", code: "INVALID_JSON" }, 400);
    }

    if (!Array.isArray(batchRequest.orders)) {
      return respond({ error: "orders must be an array", code: "INVALID_FORMAT" }, 400);
    }

    if (batchRequest.orders.length === 0) {
      return respond({ error: "orders array cannot be empty", code: "EMPTY_BATCH" }, 400);
    }

    if (batchRequest.orders.length > MAX_BATCH_SIZE) {
      return respond({ 
        error: `Maximum ${MAX_BATCH_SIZE} orders per batch`, 
        code: "BATCH_TOO_LARGE",
        max_size: MAX_BATCH_SIZE 
      }, 400);
    }

    // TEST MODE - Return mock responses
    if (apiKeyData.test_mode) {
      const mockResults: OrderResult[] = batchRequest.orders.map((order, index) => ({
        index,
        success: true,
        data: {
          orderId: `test_${crypto.randomUUID()}`,
          transactionReference: `TEST_BATCH_${Date.now()}_${index}`,
          network: order.network,
          size: String(order.size_gb),
          price: 10.00,
          beneficiary: order.phone_number,
          status: "pending",
          message: "Test order created successfully.",
          timestamp: new Date().toISOString(),
        },
      }));

      return new Response(JSON.stringify({
        success: true,
        test_mode: true,
        total: batchRequest.orders.length,
        successful: batchRequest.orders.length,
        failed: 0,
        results: mockResults,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json", "X-Test-Mode": "true" },
      });
    }

    // Get admin profile for commission SMS
    const { data: adminProfile } = await supabase
      .from("profiles")
      .select("pricing_tier, full_name, email, phone_number")
      .eq("id", adminId)
      .single();

    // Pre-fetch all networks and plans
    const { data: networks } = await supabase.from("networks").select("id, name, is_active");
    const { data: plans } = await supabase.from("data_plans").select("id, base_price, size_gb, network_id").eq("is_active", true);
    const { data: tierPricing } = await supabase
      .from("data_plan_tier_pricing")
      .select("plan_id, price, pricing_tier, is_out_of_stock");

    const networkMap = new Map(networks?.map(n => [n.name.toLowerCase(), n]) || []);
    const planMap = new Map(plans?.map(p => [`${p.network_id}_${p.size_gb}`, p]) || []);

    const results: OrderResult[] = [];
    let successCount = 0;
    let failCount = 0;

    const phoneRegex = /^(0|233|\+233)?[235][0-9]{8}$/;

    for (let i = 0; i < batchRequest.orders.length; i++) {
      const order = batchRequest.orders[i];
      
      try {
        // Validate fields
        if (!order.phone_number || !order.network || !order.size_gb) {
          throw { code: "MISSING_FIELDS", message: "phone_number, network, and size_gb are required" };
        }

        if (!phoneRegex.test(order.phone_number.replace(/\s/g, ""))) {
          throw { code: "INVALID_PHONE", message: "Invalid phone number format" };
        }

        const requestedSize = Number(order.size_gb);
        if (!Number.isFinite(requestedSize) || requestedSize <= 0) {
          throw { code: "INVALID_SIZE", message: "size_gb must be a positive number" };
        }

        // Find network
        const network = networkMap.get(order.network.toLowerCase());
        if (!network) {
          throw { code: "NETWORK_NOT_FOUND", message: `Network '${order.network}' not found` };
        }

        if (!network.is_active) {
          throw { code: "NETWORK_INACTIVE", message: `Network '${network.name}' is unavailable` };
        }

        // Find plan
        const plan = planMap.get(`${network.id}_${requestedSize}`);
        if (!plan) {
          throw { code: "PLAN_NOT_FOUND", message: `${requestedSize}GB plan not found for ${network.name}` };
        }

        // Check stock
        const tierData = tierPricing?.find(tp => 
          tp.plan_id === plan.id && 
          tp.pricing_tier === (adminProfile?.pricing_tier || "subscriber")
        );

        if (tierData?.is_out_of_stock) {
          throw { code: "OUT_OF_STOCK", message: `${requestedSize}GB ${network.name} is out of stock` };
        }

        // Check if this is MTN for Sunday pricing
        const isMtnNetwork = network.name.toLowerCase().includes("mtn");

        // Determine pricing
        const userId = order.agent_id || adminId;
        let orderAmount = tierData?.price || plan.base_price;
        let commission = 0;

        // Apply Sunday pricing for MTN if active
        if (isMtnNetwork) {
          const { data: sundayActive } = await supabase.rpc("is_sunday_pricing_active");
          
          if (sundayActive) {
            // Use get_effective_mtn_price which handles Sunday pricing for admins
            const { data: effectivePrice } = await supabase.rpc("get_effective_mtn_price", {
              p_plan_id: plan.id,
              p_pricing_tier: adminProfile?.pricing_tier || "subscriber",
            });
            
            if (effectivePrice !== null) {
              orderAmount = effectivePrice;
              console.log(`[Batch] Using Sunday MTN price: ${orderAmount}`);
            }
          }
        }

        if (order.agent_id) {
          // Validate agent
          const { data: agentData } = await supabase
            .from("profiles")
            .select("parent_id, pricing_tier")
            .eq("id", order.agent_id)
            .single();

          if (!agentData || agentData.parent_id !== adminId) {
            throw { code: "INVALID_AGENT", message: "Agent not found or not linked to admin" };
          }

          // Get agent pricing - check Sunday pricing first for MTN
          if (isMtnNetwork) {
            const { data: sundayActive } = await supabase.rpc("is_sunday_pricing_active");
            
            if (sundayActive) {
              const { data: sundayAgentPricing } = await supabase
                .from("admin_sunday_agent_pricing")
                .select("sunday_price")
                .eq("admin_id", adminId)
                .eq("plan_id", plan.id)
                .maybeSingle();
              
              if (sundayAgentPricing?.sunday_price) {
                orderAmount = sundayAgentPricing.sunday_price;
                commission = Math.max(0, orderAmount - (tierData?.price || plan.base_price));
                console.log(`[Batch] Using Sunday agent price: ${orderAmount}`);
              } else {
                // Fallback to regular agent pricing
                const { data: agentPricing } = await supabase
                  .from("agent_pricing")
                  .select("agent_price")
                  .eq("admin_id", adminId)
                  .eq("plan_id", plan.id)
                  .maybeSingle();

                if (agentPricing) {
                  orderAmount = agentPricing.agent_price;
                  commission = Math.max(0, orderAmount - (tierData?.price || plan.base_price));
                }
              }
            } else {
              // Regular agent pricing when Sunday not active
              const { data: agentPricing } = await supabase
                .from("agent_pricing")
                .select("agent_price")
                .eq("admin_id", adminId)
                .eq("plan_id", plan.id)
                .maybeSingle();

              if (agentPricing) {
                orderAmount = agentPricing.agent_price;
                commission = Math.max(0, orderAmount - (tierData?.price || plan.base_price));
              }
            }
          } else {
            // Non-MTN: use regular agent pricing
            const { data: agentPricing } = await supabase
              .from("agent_pricing")
              .select("agent_price")
              .eq("admin_id", adminId)
              .eq("plan_id", plan.id)
              .maybeSingle();

            if (agentPricing) {
              orderAmount = agentPricing.agent_price;
              commission = Math.max(0, orderAmount - (tierData?.price || plan.base_price));
            }
          }
        }

        const reference = order.reference || `API_BATCH_${Date.now()}_${i}_${Math.random().toString(36).substring(2, 6).toUpperCase()}`;

        // Process order
        const { data: debitResult, error: debitError } = await supabase.rpc("debit_wallet", {
          p_user_id: userId,
          p_amount: orderAmount,
          p_phone_number: order.phone_number,
          p_plan_id: plan.id,
          p_reference: reference,
          p_commission: commission,
        });

        if (debitError || !debitResult?.success) {
          const errMsg = debitResult?.error || "Transaction failed";
          if (errMsg === "Insufficient balance") {
            throw { code: "INSUFFICIENT_BALANCE", message: errMsg, available: debitResult?.available };
          }
          throw { code: "TRANSACTION_FAILED", message: errMsg };
        }

        // Mark as API source
        await supabase
          .from("transactions")
          .update({ source: "api" })
          .eq("id", debitResult.transaction_id);

        results.push({
          index: i,
          success: true,
          data: {
            orderId: debitResult.transaction_id,
            transactionReference: reference,
            network: network.name,
            size: String(requestedSize),
            price: orderAmount,
            beneficiary: order.phone_number,
            status: "pending",
            message: "Order created successfully. Awaiting fulfillment.",
            timestamp: new Date().toISOString(),
          },
        });
        successCount++;

      } catch (error: unknown) {
        failCount++;
        const err = error as { code?: string; message?: string; available?: number };
        results.push({
          index: i,
          success: false,
          error: err.message || "Unknown error",
          code: err.code || "UNKNOWN_ERROR",
        });
      }
    }

    // Log batch usage
    await supabase.rpc("log_api_usage", {
      p_api_key_id: apiKeyData.id,
      p_admin_id: adminId,
      p_endpoint: "process-order-batch",
      p_method: "POST",
      p_status_code: 200,
      p_response_time_ms: Date.now() - startTime,
      p_request_size_bytes: new TextEncoder().encode(bodyText).length,
      p_ip_address: clientIP,
    });

    console.log(`Batch processed: ${successCount} success, ${failCount} failed`);

    return new Response(JSON.stringify({
      success: true,
      total: batchRequest.orders.length,
      successful: successCount,
      failed: failCount,
      results,
      processing_time_ms: Date.now() - startTime,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Batch error:", error);
    return respond({ error: "Internal server error", code: "INTERNAL_ERROR" }, 500);
  }
});
