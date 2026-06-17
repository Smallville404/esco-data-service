import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key, x-idempotency-key",
};

interface OrderRequest {
  phone_number: string;
  network: string;
  size_gb: number;
  agent_id?: string;
}

interface ApiKeyData {
  id: string;
  admin_id: string;
  is_active: boolean;
  allowed_ips: string[] | null;
  webhook_url: string | null;
  test_mode: boolean;
}

const MAX_REQUEST_SIZE = 10 * 1024; // 10KB max request body

async function hashApiKey(apiKey: string): Promise<string> {
  const data = new TextEncoder().encode(apiKey);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function hashRequest(request: OrderRequest): Promise<string> {
  const data = new TextEncoder().encode(JSON.stringify(request));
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

async function sendMoolreSms(apiKey: string, senderId: string, recipient: string, message: string) {
  const body = {
    type: 1,
    senderid: senderId,
    messages: [{ recipient: recipient.replace(/[^\d+]/g, ""), message, ref: `sms-${crypto.randomUUID()}` }],
  };
  const response = await fetch("https://api.moolre.com/open/sms/send", {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-API-VASKEY": apiKey },
    body: JSON.stringify(body),
  });
  if (!response.ok) console.error("Moolre SMS error:", await response.text());
}

async function sendWebhook(webhookUrl: string, payload: Record<string, unknown>) {
  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "order.created", data: payload, timestamp: new Date().toISOString() }),
    });
    console.log(`Webhook sent to ${webhookUrl}: ${response.status}`);
  } catch (error) {
    console.error("Webhook failed:", error);
  }
}

serve(async (req) => {
  const startTime = Date.now();

  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const MOOLRE_SMS_API_KEY = Deno.env.get("MOOLRE_SMS_API_KEY");
  const MOOLRE_SMS_SENDER_ID = Deno.env.get("MOOLRE_SMS_SENDER_ID") || "Rexamart GH";
  const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

  const clientIP = getClientIP(req);
  let apiKeyId: string | null = null;
  let adminId: string | null = null;
  let idempotencyKey: string | null = null;

  const logUsage = async (statusCode: number, errorMessage?: string, requestSize?: number) => {
    if (apiKeyId && adminId) {
      await supabase.rpc("log_api_usage", {
        p_api_key_id: apiKeyId,
        p_admin_id: adminId,
        p_endpoint: "process-order",
        p_method: "POST",
        p_status_code: statusCode,
        p_response_time_ms: Date.now() - startTime,
        p_request_size_bytes: requestSize || null,
        p_error_message: errorMessage || null,
        p_ip_address: clientIP,
        p_idempotency_key: idempotencyKey,
      });
    }
  };

  const respond = (body: Record<string, unknown>, status: number, requestSize?: number) => {
    const isError = status >= 400;
    logUsage(status, isError ? JSON.stringify(body) : undefined, requestSize);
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

    // Get API key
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

    const keyData = apiKeyData as ApiKeyData;
    apiKeyId = keyData.id;
    adminId = keyData.admin_id;

    if (!keyData.is_active) {
      return respond({ error: "API key is inactive", code: "INACTIVE_API_KEY" }, 401);
    }

    // Origin/URL whitelist check - disabled, API key auth is sufficient

    // Database-backed rate limiting (100 requests per minute)
    const { data: rateLimitOk } = await supabase.rpc("check_action_rate_limit", {
      _user_id: adminId,
      _action: "api_request",
      _max_count: 100,
      _window_seconds: 60,
    });

    if (!rateLimitOk) {
      return respond({ 
        error: "Rate limit exceeded", 
        code: "RATE_LIMIT_EXCEEDED",
        message: "Maximum 100 requests per minute",
        retry_after: 60 
      }, 429);
    }

    // Parse body
    const bodyText = await req.text();
    const requestSize = new TextEncoder().encode(bodyText).length;
    
    if (requestSize > MAX_REQUEST_SIZE) {
      return respond({ error: "Request body too large", max_size: MAX_REQUEST_SIZE }, 413, requestSize);
    }

    let body: OrderRequest;
    try {
      body = JSON.parse(bodyText);
    } catch {
      return respond({ error: "Invalid JSON body", code: "INVALID_JSON" }, 400, requestSize);
    }

    const { phone_number, network, size_gb, agent_id } = body;

    // Idempotency check
    idempotencyKey = req.headers.get("x-idempotency-key");
    if (idempotencyKey) {
      if (idempotencyKey.length > 64) {
        return respond({ error: "Idempotency key too long (max 64 chars)", code: "INVALID_IDEMPOTENCY_KEY" }, 400, requestSize);
      }

      const requestHash = await hashRequest(body);
      const { data: idempResult } = await supabase.rpc("get_or_create_idempotency_response", {
        p_idempotency_key: idempotencyKey,
        p_admin_id: adminId,
        p_request_hash: requestHash,
      });

      if (idempResult?.error) {
        return respond({ error: idempResult.message, code: "IDEMPOTENCY_CONFLICT" }, 409, requestSize);
      }

      if (idempResult?.cached) {
        console.log(`Returning cached response for idempotency key: ${idempotencyKey}`);
        return new Response(JSON.stringify(idempResult.response_body), {
          status: idempResult.status_code,
          headers: { ...corsHeaders, "Content-Type": "application/json", "X-Idempotency-Cached": "true" },
        });
      }
    }

    // TEST MODE - Return mock response
    if (keyData.test_mode) {
      const mockOrder = {
        success: true,
        test_mode: true,
        order: {
          id: `test_${crypto.randomUUID()}`,
          reference: `TEST_${Date.now()}`,
          phone_number,
          network,
          size_gb,
          amount: 10.00,
          status: "pending",
          created_at: new Date().toISOString(),
        },
      };
      await logUsage(200, undefined, requestSize);
      return new Response(JSON.stringify(mockOrder), {
        headers: { ...corsHeaders, "Content-Type": "application/json", "X-Test-Mode": "true" },
      });
    }

    // Validate required fields
    if (!phone_number || !network || !size_gb) {
      return respond({ 
        error: "Missing required fields", 
        code: "MISSING_FIELDS",
        required: ["phone_number", "network", "size_gb"] 
      }, 400, requestSize);
    }

    if (typeof phone_number !== "string" || typeof network !== "string") {
      return respond({ error: "phone_number and network must be strings", code: "INVALID_TYPES" }, 400, requestSize);
    }

    const requestedSize = Number(size_gb);
    if (!Number.isFinite(requestedSize) || requestedSize <= 0) {
      return respond({ error: "size_gb must be a positive number", code: "INVALID_SIZE" }, 400, requestSize);
    }

    // Validate phone number (Ghana)
    const phoneRegex = /^(0|233|\+233)?[235][0-9]{8}$/;
    if (!phoneRegex.test(phone_number.replace(/\s/g, ""))) {
      return respond({ error: "Invalid phone number format", code: "INVALID_PHONE" }, 400, requestSize);
    }

    // Find network
    const { data: networkData, error: networkError } = await supabase
      .from("networks")
      .select("id, name, is_active")
      .ilike("name", `%${network}%`)
      .single();

    if (networkError || !networkData) {
      return respond({ error: `Network '${network}' not found`, code: "NETWORK_NOT_FOUND" }, 400, requestSize);
    }

    if (!networkData.is_active) {
      return respond({ error: `Network '${networkData.name}' is currently unavailable`, code: "NETWORK_INACTIVE" }, 400, requestSize);
    }

    // Find data plan
    const { data: planData, error: planError } = await supabase
      .from("data_plans")
      .select("id, base_price, size_gb")
      .eq("network_id", networkData.id)
      .eq("size_gb", requestedSize)
      .eq("is_active", true)
      .single();

    if (planError || !planData) {
      return respond({ error: `${requestedSize}GB plan not found for ${networkData.name}`, code: "PLAN_NOT_FOUND" }, 400, requestSize);
    }

    // Check Super Admin stock status
    const { data: isOutOfStock } = await supabase.rpc("is_super_admin_stock_out", {
      p_plan_id: planData.id,
    });

    if (isOutOfStock) {
      return respond({ 
        error: `${requestedSize}GB ${networkData.name} is currently out of stock`, 
        code: "OUT_OF_STOCK" 
      }, 400, requestSize);
    }

    // Determine user and pricing
    const userId = agent_id || adminId;
    let orderAmount: number;
    let agentProfile: { full_name?: string | null; email?: string | null; pricing_tier?: string | null } | null = null;
    let adminCostPrice = planData.base_price;

    // Get admin's pricing tier for their cost price
    const { data: adminProfile } = await supabase
      .from("profiles")
      .select("pricing_tier, full_name, email, phone_number")
      .eq("id", adminId)
      .single();

    if (adminProfile?.pricing_tier) {
      // Check if this is an MTN network and if Sunday pricing is active
      const isMtnNetwork = networkData.name.toLowerCase().includes("mtn");
      
      if (isMtnNetwork) {
        // Use the get_effective_mtn_price function which handles Sunday pricing
        const { data: effectivePrice } = await supabase.rpc("get_effective_mtn_price", {
          p_plan_id: planData.id,
          p_pricing_tier: adminProfile.pricing_tier,
        });
        
        if (effectivePrice !== null) {
          adminCostPrice = effectivePrice;
        }
      } else {
        // Non-MTN: use regular tier pricing
        const { data: tierPricing } = await supabase
          .from("data_plan_tier_pricing")
          .select("price")
          .eq("plan_id", planData.id)
          .eq("pricing_tier", adminProfile.pricing_tier)
          .single();
        
        if (tierPricing) {
          adminCostPrice = tierPricing.price;
        }
      }
    }

    if (agent_id) {
      // Validate agent belongs to admin
      const { data: agentData, error: agentError } = await supabase
        .from("profiles")
        .select("parent_id, pricing_tier, full_name, email")
        .eq("id", agent_id)
        .single();

      if (agentError || !agentData || agentData.parent_id !== adminId) {
        return respond({ error: "Agent not found or not linked to this admin", code: "INVALID_AGENT" }, 400, requestSize);
      }

      agentProfile = agentData;

      // Get agent-specific pricing from admin
      const { data: agentPricing } = await supabase
        .from("agent_pricing")
        .select("agent_price")
        .eq("admin_id", adminId)
        .eq("plan_id", planData.id)
        .maybeSingle();

      orderAmount = agentPricing?.agent_price || adminCostPrice;
    } else {
      orderAmount = adminCostPrice;
    }

    // Calculate commission correctly: admin earns difference between agent price and admin cost
    const commission = agent_id ? Math.max(0, orderAmount - adminCostPrice) : 0;

    const reference = `API_${Date.now()}_${Math.random().toString(36).substring(2, 8).toUpperCase()}`;

    // Process order with atomic debit
    const { data: debitResult, error: debitError } = await supabase.rpc("debit_wallet", {
      p_user_id: userId,
      p_amount: orderAmount,
      p_phone_number: phone_number,
      p_plan_id: planData.id,
      p_reference: reference,
      p_commission: commission,
    });

    if (debitError) {
      console.error("Debit wallet error:", debitError);
      return respond({ error: "Failed to process order", code: "PROCESSING_ERROR" }, 500, requestSize);
    }

    if (!debitResult?.success) {
      const errorMsg = debitResult?.error || "Transaction failed";
      if (errorMsg === "Insufficient balance") {
        return respond({ 
          error: "Insufficient balance", 
          code: "INSUFFICIENT_BALANCE",
          required: orderAmount, 
          available: debitResult?.available 
        }, 400, requestSize);
      }
      return respond({ error: errorMsg, code: "TRANSACTION_FAILED" }, 400, requestSize);
    }

    // Mark transaction source as API
    await supabase
      .from("transactions")
      .update({ source: "api" })
      .eq("id", debitResult.transaction_id);

    // Log audit event
    await supabase.rpc("log_audit_event", {
      _user_id: userId,
      _action: "order_created_via_api",
      _entity_type: "transaction",
      _entity_id: debitResult.transaction_id,
      _new_data: { phone_number, network: networkData.name, size_gb: requestedSize, amount: orderAmount, source: "api" },
    });

    // Send commission SMS
    if (agent_id && commission > 0 && MOOLRE_SMS_API_KEY && adminProfile?.phone_number) {
      const agentName = agentProfile?.full_name || agentProfile?.email || "Agent";
      const message = `Commission Alert: You've earned GHS ${commission.toFixed(2)} from agent ${agentName} sale of ${planData.size_gb}GB ${networkData.name}.`;
      await sendMoolreSms(MOOLRE_SMS_API_KEY, MOOLRE_SMS_SENDER_ID, adminProfile.phone_number, message);
    }

    const responseBody = {
      success: true,
      data: {
        orderId: debitResult.transaction_id,
        transactionReference: reference,
        network: networkData.name,
        size: String(planData.size_gb),
        price: orderAmount,
        remainingBalance: debitResult.new_balance,
        beneficiary: phone_number,
        status: "pending",
        message: "Order created successfully. Awaiting fulfillment.",
        timestamp: new Date().toISOString(),
      },
    };

    // Store idempotency response
    if (idempotencyKey) {
      const requestHash = await hashRequest(body);
      await supabase.rpc("get_or_create_idempotency_response", {
        p_idempotency_key: idempotencyKey,
        p_admin_id: adminId,
        p_request_hash: requestHash,
        p_response_body: responseBody,
        p_status_code: 200,
      });
    }

    // Send webhook
    if (keyData.webhook_url) {
      sendWebhook(keyData.webhook_url, responseBody.data);
    }

    await logUsage(200, undefined, requestSize);
    console.log(`Order created: ${reference} for ${phone_number}`);

    return new Response(JSON.stringify(responseBody), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (error) {
    console.error("Error:", error);
    await logUsage(500, error instanceof Error ? error.message : "Unknown error");
    return new Response(
      JSON.stringify({ error: "Internal server error", code: "INTERNAL_ERROR" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
