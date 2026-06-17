import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key, x-idempotency-key",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
};

interface OrderRequest {
  network: string;
  plan: string;
  phone_number: string;
  reference?: string;
}

interface BatchOrderRequest {
  orders: OrderRequest[];
}

async function hashApiKey(apiKey: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(apiKey);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function getClientIP(req: Request): string {
  // In Supabase Edge Functions behind Cloudflare:
  // cf-connecting-ip = Cloudflare edge IP (same for all requests)
  // x-forwarded-for = "cloudflare_ip, cloudflare_ip, actual_caller_ip"
  // The LAST IP in x-forwarded-for before Supabase infra is the real caller
  
  const xff = req.headers.get("x-forwarded-for");
  if (xff) {
    const parts = xff.split(",").map(s => s.trim()).filter(Boolean);
    // Get unique IPs, the last one that differs from the CF edge IP is the real caller
    const cfIP = req.headers.get("cf-connecting-ip")?.trim();
    // Find the last IP that is NOT the cloudflare proxy
    for (let i = parts.length - 1; i >= 0; i--) {
      if (parts[i] !== cfIP) {
        console.log("Resolved real caller IP:", parts[i], "from XFF:", xff);
        return parts[i];
      }
    }
  }

  // Fallback to cf-connecting-ip (will be the proxy IP)
  const cfIP = req.headers.get("cf-connecting-ip");
  if (cfIP) return cfIP.trim();

  const realIP = req.headers.get("x-real-ip");
  if (realIP) return realIP.trim();

  return "unknown";
}

function isOriginAllowed(req: Request, allowedUrls: string[] | null): boolean {
  if (!allowedUrls || allowedUrls.length === 0) return true;
  if (allowedUrls.includes("*")) return true;
  const origin = req.headers.get("origin") || req.headers.get("referer") || "";
  // Normalize: extract origin (protocol + host) from full URLs
  const normalize = (url: string): string => {
    try {
      const u = new URL(url.trim());
      return u.origin.toLowerCase();
    } catch {
      return url.trim().toLowerCase().replace(/\/+$/, "");
    }
  };
  const reqOrigin = normalize(origin);
  if (!reqOrigin) return true; // Server-to-server calls may not send Origin
  return allowedUrls.some(url => normalize(url) === reqOrigin);
}

function getRequestOrigin(req: Request): string | null {
  return req.headers.get("origin") || req.headers.get("referer") || null;
}

// Check for pending orders with same phone number (only debit/data orders, not wallet topups)
async function checkPendingOrder(
  supabase: any,
  phoneNumber: string
): Promise<{ hasPending: boolean; status?: string }> {
  const pendingStatuses = ['pending', 'processing', 'initiated', 'in_progress'];
  
  // Only check for debit transactions (data bundle orders), not credit (wallet topups)
  // Also only check recent orders (last 10 minutes) to avoid blocking on very old stuck orders
  const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  
  const { data, error } = await supabase
    .from("transactions")
    .select("id, status")
    .eq("phone_number", phoneNumber)
    .eq("type", "debit")
    .in("status", pendingStatuses)
    .gte("created_at", tenMinutesAgo)
    .limit(1);
  
  if (error || !data || data.length === 0) {
    return { hasPending: false };
  }
  return { hasPending: true, status: data[0].status };
}

// Check multiple phone numbers for pending orders (only debit/data orders)
async function checkPendingOrdersBatch(
  supabase: any,
  phoneNumbers: string[]
): Promise<Map<string, string>> {
  const pendingStatuses = ['pending', 'processing', 'initiated', 'in_progress'];
  const uniquePhones = [...new Set(phoneNumbers)];
  const pendingMap = new Map<string, string>();
  
  // Only check for debit transactions (data bundle orders), not credit (wallet topups)
  // Also only check recent orders (last 10 minutes)
  const tenMinutesAgo = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  
  const { data, error } = await supabase
    .from("transactions")
    .select("id, status, phone_number")
    .in("phone_number", uniquePhones)
    .eq("type", "debit")
    .in("status", pendingStatuses)
    .gte("created_at", tenMinutesAgo);
  
  if (error || !data) return pendingMap;
  
  data.forEach((tx: any) => {
    if (!pendingMap.has(tx.phone_number)) {
      pendingMap.set(tx.phone_number, tx.status);
    }
  });
  
  return pendingMap;
}

function getStatusDescription(status: string): string {
  const descriptions: Record<string, string> = {
    pending: "Order is being processed",
    processing: "Order is currently being fulfilled",
    completed: "Order has been successfully delivered",
    failed: "Order processing failed",
    refunded: "Order has been refunded",
  };
  return descriptions[status] || "Unknown status";
}

function getStatusCode(status: string): number {
  const codes: Record<string, number> = {
    pending: 0,
    processing: 1,
    completed: 2,
    failed: 3,
    refunded: 4,
  };
  return codes[status] ?? -1;
}

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabase = createClient(supabaseUrl, supabaseServiceKey);

  const startTime = Date.now();
  const url = new URL(req.url);
  const pathParts = url.pathname.split("/").filter(Boolean);
  
  // Route patterns:
  // GET /orders/{order_id} - Get order details
  // GET /orders/status/{order_id} - Check order status (DataBundlesHub style)
  // GET /orders/balance - Check wallet balance
  // POST /orders - Create single order
  // POST /orders/batch - Create batch orders
  
  const isStatusCheck = pathParts.includes("status");
  const isBalanceCheck = pathParts.includes("balance");
  const isBatch = pathParts.includes("batch");
  const isAfa = pathParts.includes("afa");
  
  // Extract order_id from various positions
  let orderId: string | null = null;
  if (isStatusCheck) {
    // /orders/status/{order_id}
    const statusIndex = pathParts.indexOf("status");
    orderId = pathParts[statusIndex + 1] || url.searchParams.get("order_id") || url.searchParams.get("id");
  } else if (!isBalanceCheck && !isBatch) {
    // /orders/{order_id}
    orderId = pathParts.length > 1 ? pathParts[1] : url.searchParams.get("order_id");
  }

  try {
    // Validate API key
    const apiKey = req.headers.get("x-api-key");
    if (!apiKey) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing API key", error_code: "AUTH_001" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const apiKeyHash = await hashApiKey(apiKey);
    const { data: apiKeyData, error: apiKeyError } = await supabase
      .from("admin_api_keys")
      .select("*")
      .eq("api_key_hash", apiKeyHash)
      .single();

    if (apiKeyError || !apiKeyData) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid API key", error_code: "AUTH_002" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!apiKeyData.is_active) {
      return new Response(
        JSON.stringify({ success: false, error: "API key is inactive", error_code: "AUTH_003" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (apiKeyData.is_suspended) {
      return new Response(
        JSON.stringify({ success: false, error: "API key is suspended", reason: apiKeyData.suspended_reason, error_code: "AUTH_004" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (apiKeyData.is_blacklisted) {
      return new Response(
        JSON.stringify({ success: false, error: "API key is blacklisted", reason: apiKeyData.blacklisted_reason, error_code: "AUTH_005" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check expiry
    if (apiKeyData.expires_at && new Date(apiKeyData.expires_at) < new Date()) {
      return new Response(
        JSON.stringify({ success: false, error: "API key has expired", error_code: "AUTH_006" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Origin/URL whitelist check - disabled, API key auth is sufficient

    // Rate limiting - general API calls
    const rateLimit = apiKeyData.rate_limit_per_minute || 60;
    const { data: rateLimitResult } = await supabase.rpc("check_api_rate_limit", {
      p_admin_id: apiKeyData.admin_id,
      p_action: "api_call",
      p_max_requests: rateLimit,
      p_window_seconds: 60,
    });

    if (rateLimitResult === false) {
      return new Response(
        JSON.stringify({ success: false, error: "Rate limit exceeded", error_code: "RATE_001" }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check for excessive auth failures (anti-abuse protection)
    const { data: failureMetrics } = await supabase
      .from("api_usage_metrics")
      .select("id")
      .eq("api_key_id", apiKeyData.id)
      .eq("status_code", 403)
      .gte("created_at", new Date(Date.now() - 60 * 60 * 1000).toISOString());

    const recentFailures = failureMetrics?.length || 0;
    
    // If more than 100 auth failures in the last hour, temporarily block
    if (recentFailures > 100) {
      console.warn(`[SECURITY] API key ${apiKeyData.api_key_prefix} blocked due to ${recentFailures} auth failures in last hour`);
      
      // Auto-suspend the key if failures are excessive
      if (recentFailures > 500 && !apiKeyData.is_suspended) {
        await supabase
          .from("admin_api_keys")
          .update({ 
            is_suspended: true, 
            suspended_at: new Date().toISOString(),
            suspended_reason: `Auto-suspended: ${recentFailures} authorization failures detected. Please review your integration.`
          })
          .eq("id", apiKeyData.id);
        
        return new Response(
          JSON.stringify({ 
            success: false, 
            error: "API key suspended due to excessive authorization failures. Please contact support.",
            error_code: "AUTH_009",
            failures_detected: recentFailures
          }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      return new Response(
        JSON.stringify({ 
          success: false, 
          error: "Too many authorization failures. Please check your integration and ensure you are only querying orders that belong to you or your agents.",
          error_code: "RATE_002",
          failures_detected: recentFailures
        }),
        { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update last used
    await supabase
      .from("admin_api_keys")
      .update({ last_used_at: new Date().toISOString(), request_count: (apiKeyData.request_count || 0) + 1 })
      .eq("id", apiKeyData.id);

    // Determine the effective user ID for operations
    // For admin keys: use admin_id
    // For agent keys: use created_for_agent_id (the agent placing the order)
    const effectiveUserId = apiKeyData.key_type === 'agent' && apiKeyData.created_for_agent_id 
      ? apiKeyData.created_for_agent_id 
      : apiKeyData.admin_id;

    // Route based on method and path
    if (req.method === "GET") {
      // GET /orders/balance - Check wallet balance
      if (isBalanceCheck) {
        return await handleBalanceCheck(supabase, apiKeyData, effectiveUserId, startTime, corsHeaders);
      }

      // GET /orders/status/{order_id} - Status check endpoint (DataBundlesHub style)
      if (isStatusCheck) {
        return await handleStatusCheck(supabase, apiKeyData, effectiveUserId, orderId, startTime, corsHeaders);
      }

      // GET /orders/{order_id} - Full order details
      if (!orderId) {
        return new Response(
          JSON.stringify({ success: false, error: "Missing order_id parameter", error_code: "REQ_001" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      return await handleGetOrder(supabase, apiKeyData, effectiveUserId, orderId, startTime, corsHeaders);
    }

    if (req.method === "POST") {
      const body = await req.json();

      if (isAfa) {
        return await handleAfaOrder(supabase, apiKeyData, effectiveUserId, body, req, startTime, corsHeaders);
      } else if (isBatch) {
        return await handleBatchOrder(supabase, apiKeyData, effectiveUserId, body, req, startTime, corsHeaders);
      } else {
        return await handleSingleOrder(supabase, apiKeyData, effectiveUserId, body, req, startTime, corsHeaders);
      }
    }

    return new Response(
      JSON.stringify({ success: false, error: "Method not allowed", error_code: "REQ_002" }),
      { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("API Error:", error);
    return new Response(
      JSON.stringify({ success: false, error: "Internal server error", error_code: "SYS_001" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});

// Handle balance check
async function handleBalanceCheck(
  supabase: any,
  apiKeyData: any,
  effectiveUserId: string,
  startTime: number,
  corsHeaders: Record<string, string>
) {
  if (apiKeyData.test_mode) {
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          balance: 1000.00,
          currency: "GHS",
          test_mode: true,
          key_type: apiKeyData.key_type,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  const { data: wallet } = await supabase
    .from("wallets")
    .select("balance")
    .eq("user_id", effectiveUserId)
    .single();

  await logApiUsage(supabase, apiKeyData, "GET", 200, startTime);

  return new Response(
    JSON.stringify({
      success: true,
      data: {
        balance: wallet?.balance || 0,
        currency: "GHS",
        key_type: apiKeyData.key_type,
      },
    }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}

// Handle status check (DataBundlesHub style)
async function handleStatusCheck(
  supabase: any,
  apiKeyData: any,
  effectiveUserId: string,
  orderId: string | null,
  startTime: number,
  corsHeaders: Record<string, string>
) {
  if (!orderId) {
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: "Missing order_id or id parameter",
        error_code: "REQ_001"
      }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Test mode response
  if (apiKeyData.test_mode) {
    return new Response(
      JSON.stringify({
        success: true,
        status: "completed",
        status_code: 2,
        message: "Order has been successfully delivered (TEST MODE)",
        order_id: orderId,
        test_mode: true,
        key_type: apiKeyData.key_type,
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // First try to find by order ID
  let order = null;
  let orderError = null;

  // Try UUID match first
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (uuidRegex.test(orderId)) {
    const result = await supabase
      .from("transactions")
      .select(`id, status, phone_number, amount, reference, created_at, user_id, data_plans(size_gb, networks(name))`)
      .eq("id", orderId)
      .single();
    order = result.data;
    orderError = result.error;
  }

  // If not found by UUID, try by reference
  if (!order) {
    const result = await supabase
      .from("transactions")
      .select(`id, status, phone_number, amount, reference, created_at, user_id, data_plans(size_gb, networks(name))`)
      .eq("reference", orderId)
      .single();
    order = result.data;
    orderError = result.error;
  }

  if (orderError || !order) {
    await logApiUsage(supabase, apiKeyData, "GET", 404, startTime, "Order not found");
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: "Order not found",
        error_code: "ORD_001"
      }),
      { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Authorization check based on key type
  let isAuthorized = false;
  
  if (apiKeyData.key_type === 'agent') {
    // Agent can only see their own orders
    isAuthorized = order.user_id === effectiveUserId;
  } else {
    // Admin can see their own orders and their agents' orders
    if (order.user_id === apiKeyData.admin_id) {
      isAuthorized = true;
    } else {
      // Check if order belongs to one of admin's agents
      const { data: orderUserProfile } = await supabase
        .from("profiles")
        .select("parent_id")
        .eq("id", order.user_id)
        .single();
      
      isAuthorized = orderUserProfile?.parent_id === apiKeyData.admin_id;
    }
  }

  if (!isAuthorized) {
    await logApiUsage(supabase, apiKeyData, "GET", 403, startTime, "Not authorized");
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: "Not authorized to view this order",
        error_code: "AUTH_008"
      }),
      { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  await logApiUsage(supabase, apiKeyData, "GET", 200, startTime);

  // DataBundlesHub style response
  return new Response(
    JSON.stringify({
      success: true,
      status: order.status,
      status_code: getStatusCode(order.status),
      message: getStatusDescription(order.status),
      order_id: order.id,
      reference: order.reference,
      network: order.data_plans?.networks?.name || null,
      plan: order.data_plans ? `${order.data_plans.size_gb}GB` : null,
      phone_number: order.phone_number,
      amount: order.amount,
      created_at: order.created_at,
      key_type: apiKeyData.key_type,
    }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}

// Handle full order details
async function handleGetOrder(
  supabase: any,
  apiKeyData: any,
  effectiveUserId: string,
  orderId: string,
  startTime: number,
  corsHeaders: Record<string, string>
) {
  // Test mode response
  if (apiKeyData.test_mode) {
    const mockResponse = {
      success: true,
      data: {
        order_id: orderId,
        status: "completed",
        status_code: 2,
        status_description: "Order has been successfully delivered (TEST MODE)",
        network: "MTN",
        plan: "1GB",
        phone_number: "0551234567",
        amount: 5.0,
        reference: "TEST-REF-123",
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        test_mode: true,
        key_type: apiKeyData.key_type,
      },
    };
    return new Response(JSON.stringify(mockResponse), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  // Fetch order
  const { data: order, error: orderError } = await supabase
    .from("transactions")
    .select(`*, data_plans(size_gb, networks(name))`)
    .eq("id", orderId)
    .single();

  if (orderError || !order) {
    await logApiUsage(supabase, apiKeyData, "GET", 404, startTime, "Order not found");
    return new Response(
      JSON.stringify({ success: false, error: "Order not found", error_code: "ORD_001" }),
      { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Authorization check based on key type
  let isAuthorized = false;
  
  if (apiKeyData.key_type === 'agent') {
    // Agent can only see their own orders
    isAuthorized = order.user_id === effectiveUserId;
  } else {
    // Admin can see their own orders and their agents' orders
    if (order.user_id === apiKeyData.admin_id) {
      isAuthorized = true;
    } else {
      const { data: agentProfile } = await supabase
        .from("profiles")
        .select("parent_id")
        .eq("id", order.user_id)
        .single();
      isAuthorized = agentProfile?.parent_id === apiKeyData.admin_id;
    }
  }

  if (!isAuthorized) {
    await logApiUsage(supabase, apiKeyData, "GET", 403, startTime, "Not authorized");
    return new Response(
      JSON.stringify({ success: false, error: "Not authorized to view this order", error_code: "AUTH_008" }),
      { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  await logApiUsage(supabase, apiKeyData, "GET", 200, startTime);

  return new Response(
    JSON.stringify({
      success: true,
      data: {
        order_id: order.id,
        status: order.status,
        status_code: getStatusCode(order.status),
        status_description: getStatusDescription(order.status),
        network: order.data_plans?.networks?.name || "Unknown",
        plan: order.data_plans ? `${order.data_plans.size_gb}GB` : "Unknown",
        phone_number: order.phone_number,
        amount: order.amount,
        reference: order.reference,
        created_at: order.created_at,
        updated_at: order.created_at,
        key_type: apiKeyData.key_type,
      },
    }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}

async function logApiUsage(
  supabase: any,
  apiKeyData: any,
  method: string,
  statusCode: number,
  startTime: number,
  errorMessage?: string,
  ipAddress?: string
) {
  const responseTime = Date.now() - startTime;
  await supabase.from("api_usage_metrics").insert({
    admin_id: apiKeyData.admin_id,
    api_key_id: apiKeyData.id,
    endpoint: "/orders",
    method,
    status_code: statusCode,
    response_time_ms: responseTime,
    error_message: errorMessage,
    ip_address: ipAddress || null,
  });
}

async function handleSingleOrder(
  supabase: any,
  apiKeyData: any,
  effectiveUserId: string,
  body: OrderRequest,
  req: Request,
  startTime: number,
  corsHeaders: Record<string, string>
) {
  const { network, plan, phone_number, reference } = body;

  // Validate required fields
  if (!network || !plan || !phone_number) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Missing required fields");
    return new Response(
      JSON.stringify({ success: false, error: "Missing required fields: network, plan, phone_number" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Validate phone number format
  const phoneRegex = /^0[235]\d{8}$/;
  if (!phoneRegex.test(phone_number)) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Invalid phone number");
    return new Response(
      JSON.stringify({ success: false, error: "Invalid phone number format. Must be 10 digits starting with 02, 03, or 05" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Test mode response
  if (apiKeyData.test_mode) {
    const mockOrderId = `test-${Date.now()}`;
    await logApiUsage(supabase, apiKeyData, "POST", 200, startTime);
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          order_id: mockOrderId,
          transaction_reference: `TEST-${mockOrderId}`,
          status: "pending",
          message: "Order received (TEST MODE)",
          remaining_balance: 1000.0,
          key_type: apiKeyData.key_type,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Check for pending order with same phone number
  const pendingCheck = await checkPendingOrder(supabase, phone_number);
  if (pendingCheck.hasPending) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Duplicate pending order");
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: `This phone number already has an order that is ${pendingCheck.status}. Please wait for it to complete before placing a new order.`,
        error_code: "ORD_002"
      }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Find network - use wildcard pattern to handle spaces and partial matches
  const networkPattern = `%${network.trim()}%`;
  const { data: networkData, error: networkError } = await supabase
    .from("networks")
    .select("id, name")
    .ilike("name", networkPattern)
    .eq("is_active", true)
    .limit(1)
    .maybeSingle();

  if (networkError || !networkData) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Invalid network");
    return new Response(
      JSON.stringify({ success: false, error: `Invalid network: ${network}. Valid networks: mtn, telecel, ishare, bigtime` }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Find plan
  const planSize = parseFloat(plan.replace(/[^0-9.]/g, ""));
  const { data: planData, error: planError } = await supabase
    .from("data_plans")
    .select("id, size_gb, base_price")
    .eq("network_id", networkData.id)
    .eq("size_gb", planSize)
    .eq("is_active", true)
    .single();

  if (planError || !planData) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Invalid plan");
    return new Response(
      JSON.stringify({ success: false, error: `Invalid plan: ${plan} for network ${network}` }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Check stock based on key type
  const stockAdminId = apiKeyData.key_type === 'agent' ? apiKeyData.admin_id : effectiveUserId;
  const { data: stockData } = await supabase
    .from("admin_stock_settings")
    .select("is_out_of_stock")
    .eq("admin_id", stockAdminId)
    .eq("network_id", networkData.id)
    .single();

  if (stockData?.is_out_of_stock) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Out of stock");
    return new Response(
      JSON.stringify({ success: false, error: `${network} is currently out of stock` }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Get pricing based on key type
  let price = planData.base_price;
  
  // Check if this is an MTN network for Sunday pricing
  const isMtnNetwork = networkData.name.toLowerCase().includes("mtn");
  
  if (apiKeyData.key_type === 'agent') {
    // For agent keys, check if there's Sunday agent pricing first for MTN
    if (isMtnNetwork) {
      // Check if Sunday pricing is active
      const { data: sundayActive } = await supabase.rpc("is_sunday_pricing_active");
      
      if (sundayActive) {
        // Try to get Sunday agent pricing from admin
        const { data: sundayAgentPricing } = await supabase
          .from("admin_sunday_agent_pricing")
          .select("sunday_price")
          .eq("admin_id", apiKeyData.admin_id)
          .eq("plan_id", planData.id)
          .maybeSingle();
        
        if (sundayAgentPricing?.sunday_price) {
          price = sundayAgentPricing.sunday_price;
          console.log(`[Pricing] Using Sunday agent price: ${price}`);
        } else {
          // Fallback to regular agent pricing
          const { data: agentPricing } = await supabase
            .from("agent_pricing")
            .select("agent_price")
            .eq("admin_id", apiKeyData.admin_id)
            .eq("plan_id", planData.id)
            .maybeSingle();
          
          if (agentPricing?.agent_price) {
            price = agentPricing.agent_price;
          }
        }
      } else {
        // Regular pricing for MTN when Sunday not active
        const { data: agentPricing } = await supabase
          .from("agent_pricing")
          .select("agent_price")
          .eq("admin_id", apiKeyData.admin_id)
          .eq("plan_id", planData.id)
          .maybeSingle();
        
        if (agentPricing?.agent_price) {
          price = agentPricing.agent_price;
        }
      }
    } else {
      // Non-MTN: use regular agent pricing
      const { data: agentPricing } = await supabase
        .from("agent_pricing")
        .select("agent_price")
        .eq("admin_id", apiKeyData.admin_id)
        .eq("plan_id", planData.id)
        .maybeSingle();
      
      if (agentPricing?.agent_price) {
        price = agentPricing.agent_price;
      } else {
        // Fallback to tier pricing for agents
        const { data: profile } = await supabase
          .from("profiles")
          .select("pricing_tier")
          .eq("id", effectiveUserId)
          .single();
        
        const tier = profile?.pricing_tier || 'agent';
        const { data: tierPricing } = await supabase
          .from("data_plan_tier_pricing")
          .select("price")
          .eq("plan_id", planData.id)
          .eq("pricing_tier", tier)
          .maybeSingle();
        
        if (tierPricing?.price) {
          price = tierPricing.price;
        }
      }
    }
  } else {
    // For admin keys, get admin's pricing tier and use that
    const { data: adminProfile, error: profileError } = await supabase
      .from("profiles")
      .select("pricing_tier")
      .eq("id", effectiveUserId)
      .single();
    
    const adminTier = adminProfile?.pricing_tier || 'customer';
    console.log(`[Pricing] Admin ${effectiveUserId} tier: ${adminTier}, plan: ${planData.id}`);
    
    // Check if this is an MTN network for Sunday pricing
    const isMtnNetwork = networkData.name.toLowerCase().includes("mtn");
    
    if (isMtnNetwork) {
      // Use get_effective_mtn_price which handles Sunday pricing
      const { data: effectivePrice, error: effectivePriceError } = await supabase.rpc("get_effective_mtn_price", {
        p_plan_id: planData.id,
        p_pricing_tier: adminTier,
      });
      
      if (effectivePriceError) {
        console.error(`[Pricing] Error fetching effective MTN price: ${effectivePriceError.message}`);
      }
      
      if (effectivePrice !== null) {
        price = effectivePrice;
        console.log(`[Pricing] Using effective MTN price (may include Sunday): ${price}`);
      } else {
        console.log(`[Pricing] No effective MTN price found for tier '${adminTier}', using base_price: ${planData.base_price}`);
      }
    } else {
      // Non-MTN: use regular tier pricing
      const { data: pricingData, error: pricingError } = await supabase
        .from("data_plan_tier_pricing")
        .select("price")
        .eq("plan_id", planData.id)
        .eq("pricing_tier", adminTier)
        .maybeSingle();

      if (pricingError) {
        console.error(`[Pricing] Error fetching tier pricing: ${pricingError.message}`);
      }
      
      if (pricingData?.price) {
        price = pricingData.price;
        console.log(`[Pricing] Using tier price: ${price}`);
      } else {
        console.log(`[Pricing] No tier pricing found for tier '${adminTier}', using base_price: ${planData.base_price}`);
      }
    }
  }

  // Process order via debit_wallet RPC
  const orderRef = reference || `API-${Date.now()}`;
  const { data: debitResult, error: debitError } = await supabase.rpc("debit_wallet", {
    p_user_id: effectiveUserId,
    p_amount: price,
    p_plan_id: planData.id,
    p_phone_number: phone_number,
    p_reference: orderRef,
    p_description: `API order for ${phone_number}`,
    p_source: "api",
  });

  if (debitError || !debitResult?.success) {
    const errorMsg = debitError?.message || debitResult?.error || "Failed to process order";
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, errorMsg);
    return new Response(
      JSON.stringify({ success: false, error: errorMsg }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Store the API key name, origin, and IP in metadata
  const requestOrigin = getRequestOrigin(req);
  const clientIP = getClientIP(req);
  if (debitResult.transaction_id) {
    const meta: Record<string, string> = { api_key_name: apiKeyData.name, api_ip: clientIP };
    if (requestOrigin) meta.api_origin = requestOrigin;
    await supabase
      .from("transactions")
      .update({ metadata: meta })
      .eq("id", debitResult.transaction_id);
  }

  await logApiUsage(supabase, apiKeyData, "POST", 200, startTime);

  // Return shortened order_id (first 8 chars) for cleaner display
  const shortOrderId = String(debitResult.transaction_id).split('-')[0];
  
  return new Response(
    JSON.stringify({
      success: true,
      data: {
        order_id: shortOrderId,
        full_order_id: debitResult.transaction_id,
        transaction_reference: debitResult.reference,
        status: "pending",
        message: "Order received and is being processed",
        remaining_balance: debitResult.new_balance,
        key_type: apiKeyData.key_type,
      },
    }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}

// Handle AFA registration order
async function handleAfaOrder(
  supabase: any,
  apiKeyData: any,
  effectiveUserId: string,
  body: any,
  req: Request,
  startTime: number,
  corsHeaders: Record<string, string>
) {
  const { customer_name, customer_phone, region, occupation, card_type, card_id } = body;

  // Validate required fields
  if (!customer_name || !customer_phone || !region || !occupation || !card_type || !card_id) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Missing AFA fields");
    return new Response(
      JSON.stringify({
        success: false,
        error: "Missing required fields: customer_name, customer_phone, region, occupation, card_type, card_id",
        error_code: "AFA_001",
      }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Validate card_type
  const validCardTypes = ["gha-card", "voters-id"];
  if (!validCardTypes.includes(card_type.toLowerCase())) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Invalid card type");
    return new Response(
      JSON.stringify({
        success: false,
        error: `Invalid card_type. Valid types: ${validCardTypes.join(", ")}`,
        error_code: "AFA_002",
      }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Validate phone number
  const phoneRegex = /^0[235]\d{8}$/;
  if (!phoneRegex.test(customer_phone)) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Invalid AFA phone");
    return new Response(
      JSON.stringify({
        success: false,
        error: "Invalid phone number format. Must be 10 digits starting with 02, 03, or 05",
        error_code: "AFA_003",
      }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Test mode response
  if (apiKeyData.test_mode) {
    await logApiUsage(supabase, apiKeyData, "POST", 200, startTime);
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          afa_order_id: `test-afa-${Date.now()}`,
          status: "pending",
          amount: 5.0,
          message: "AFA registration received (TEST MODE)",
          remaining_balance: 1000.0,
          test_mode: true,
          key_type: apiKeyData.key_type,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Resolve AFA pricing based on user role
  let price = 0;
  const { data: userProfile } = await supabase
    .from("profiles")
    .select("pricing_tier, parent_id, role")
    .eq("id", effectiveUserId)
    .single();

  const isAgent = userProfile?.role === "agent";
  const isAdmin = userProfile?.role === "admin";
  const parentId = userProfile?.parent_id;

  if (isAgent && parentId) {
    // 1. Check agent-specific custom pricing
    const { data: agentCustom } = await supabase
      .from("agent_afa_pricing")
      .select("price")
      .eq("agent_id", effectiveUserId)
      .eq("is_active", true)
      .maybeSingle();

    if (agentCustom?.price) {
      price = Number(agentCustom.price);
    } else {
      // 2. Check parent admin's default AFA pricing
      const { data: parentDefault } = await supabase
        .from("agent_afa_pricing")
        .select("price")
        .eq("agent_id", parentId)
        .eq("is_active", true)
        .maybeSingle();

      if (parentDefault?.price) {
        price = Number(parentDefault.price);
      } else {
        // 3. Fallback to base pricing
        const { data: base } = await supabase
          .from("afa_pricing")
          .select("base_price")
          .eq("is_active", true)
          .maybeSingle();
        price = Number(base?.base_price ?? 0);
      }
    }
  } else if (isAdmin) {
    // Admin: use tier pricing
    const tier = userProfile?.pricing_tier || "customer";
    const { data: tierPricing } = await supabase
      .from("afa_tier_pricing")
      .select("price")
      .eq("pricing_tier", tier)
      .eq("is_active", true)
      .maybeSingle();

    if (tierPricing?.price) {
      price = Number(tierPricing.price);
    } else {
      const { data: base } = await supabase
        .from("afa_pricing")
        .select("base_price")
        .eq("is_active", true)
        .maybeSingle();
      price = Number(base?.base_price ?? 0);
    }
  } else {
    // Fallback
    const { data: base } = await supabase
      .from("afa_pricing")
      .select("base_price")
      .eq("is_active", true)
      .maybeSingle();
    price = Number(base?.base_price ?? 0);
  }

  if (price <= 0) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "AFA pricing not configured");
    return new Response(
      JSON.stringify({ success: false, error: "AFA pricing not configured", error_code: "AFA_004" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Calculate commission for agents
  let commission = 0;
  if (isAgent && parentId) {
    // Get admin's cost price
    let adminCost = price;
    const { data: parentAfaPricing } = await supabase
      .from("agent_afa_pricing")
      .select("price")
      .eq("agent_id", parentId)
      .eq("is_active", true)
      .maybeSingle();

    if (parentAfaPricing?.price) {
      adminCost = Number(parentAfaPricing.price);
    } else {
      const { data: parentProfile } = await supabase
        .from("profiles")
        .select("pricing_tier")
        .eq("id", parentId)
        .single();

      if (parentProfile?.pricing_tier) {
        const { data: tierPricing } = await supabase
          .from("afa_tier_pricing")
          .select("price")
          .eq("pricing_tier", parentProfile.pricing_tier)
          .eq("is_active", true)
          .maybeSingle();

        if (tierPricing?.price) {
          adminCost = Number(tierPricing.price);
        }
      }
    }
    commission = Math.max(0, price - adminCost);
  }

  // Debit wallet
  const afaRef = `AFA-API-${card_id.replace(/[^a-zA-Z0-9]/g, "")}-${Date.now()}`;
  const { data: debitResult, error: debitError } = await supabase.rpc("debit_wallet", {
    p_user_id: effectiveUserId,
    p_amount: price,
    p_plan_id: null,
    p_phone_number: customer_phone,
    p_reference: afaRef,
    p_description: `AFA Registration - ${customer_name}`,
    p_source: "api",
    p_commission: commission,
    p_initiated_by: effectiveUserId,
  });

  if (debitError || !debitResult?.success) {
    const errorMsg = debitError?.message || debitResult?.error || "Failed to process AFA order";
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, errorMsg);
    return new Response(
      JSON.stringify({ success: false, error: errorMsg, error_code: "AFA_005" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Store the API key name, origin, and IP in metadata
  const requestOrigin = getRequestOrigin(req);
  const clientIP = getClientIP(req);
  if (debitResult.transaction_id) {
    const meta: Record<string, string> = { api_key_name: apiKeyData.name, api_ip: clientIP };
    if (requestOrigin) meta.api_origin = requestOrigin;
    await supabase
      .from("transactions")
      .update({ metadata: meta })
      .eq("id", debitResult.transaction_id);
  }

  // Create AFA order record
  const { data: afaOrder, error: afaError } = await supabase
    .from("afa_orders")
    .insert({
      agent_id: effectiveUserId,
      customer_name,
      customer_phone,
      region,
      occupation,
      card_type: card_type.toLowerCase(),
      card_id,
      amount: price,
      commission_earned: commission,
      admin_id: parentId || (isAdmin ? effectiveUserId : null),
      status: "pending",
    })
    .select("id")
    .single();

  if (afaError) {
    console.error("AFA order creation error:", afaError);
    // Wallet already debited, log the error but still return success since payment went through
  }

  // Credit parent admin's commission balance if there's a margin
  if (commission > 0 && parentId && afaOrder?.id) {
    const commRef = `AFA_COMM_${afaOrder.id}`;
    try {
      await supabase.rpc("credit_wallet_commission", {
        p_user_id: parentId,
        p_amount: commission,
        p_reference: commRef,
      });
      console.log(`AFA commission GH₵${commission} credited to admin ${parentId} for order ${afaOrder.id}`);
    } catch (commErr) {
      console.error("Failed to credit AFA commission:", commErr);
    }
  }

  await logApiUsage(supabase, apiKeyData, "POST", 200, startTime);

  return new Response(
    JSON.stringify({
      success: true,
      data: {
        afa_order_id: afaOrder?.id || null,
        transaction_id: debitResult.transaction_id,
        reference: afaRef,
        customer_name,
        customer_phone,
        card_type: card_type.toLowerCase(),
        card_id,
        region,
        amount: price,
        commission: commission,
        status: "pending",
        message: "AFA registration submitted successfully",
        remaining_balance: debitResult.new_balance,
        key_type: apiKeyData.key_type,
      },
    }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}

async function handleBatchOrder(
  supabase: any,
  apiKeyData: any,
  effectiveUserId: string,
  body: BatchOrderRequest,
  req: Request,
  startTime: number,
  corsHeaders: Record<string, string>
) {
  const { orders } = body;

  if (!orders || !Array.isArray(orders) || orders.length === 0) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Invalid orders array");
    return new Response(
      JSON.stringify({ success: false, error: "Invalid or empty orders array" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  if (orders.length > 50) {
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Too many orders");
    return new Response(
      JSON.stringify({ success: false, error: "Maximum 50 orders per batch" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Test mode response
  if (apiKeyData.test_mode) {
    const mockResults = orders.map((order, index) => ({
      index,
      success: true,
      order_id: `test-batch-${Date.now()}-${index}`,
      status: "pending",
      message: "Order received (TEST MODE)",
    }));

    await logApiUsage(supabase, apiKeyData, "POST", 200, startTime);
    return new Response(
      JSON.stringify({
        success: true,
        data: {
          total: orders.length,
          successful: orders.length,
          failed: 0,
          results: mockResults,
          remaining_balance: 1000.0,
          key_type: apiKeyData.key_type,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Check for pending orders with same phone numbers (batch check)
  const phoneNumbers = orders.map((o: OrderRequest) => o.phone_number).filter(Boolean);
  const pendingOrdersMap = await checkPendingOrdersBatch(supabase, phoneNumbers);
  
  if (pendingOrdersMap.size > 0) {
    const pendingPhones = Array.from(pendingOrdersMap.entries())
      .map(([phone, status]) => `${phone} (${status})`)
      .slice(0, 5) // Limit to first 5 for readability
      .join(", ");
    const moreCount = pendingOrdersMap.size > 5 ? ` and ${pendingOrdersMap.size - 5} more` : "";
    
    await logApiUsage(supabase, apiKeyData, "POST", 400, startTime, "Duplicate pending orders");
    return new Response(
      JSON.stringify({ 
        success: false, 
        error: `The following phone numbers have pending orders: ${pendingPhones}${moreCount}. Please wait for them to complete.`,
        error_code: "ORD_002",
        pending_phones: Array.from(pendingOrdersMap.keys())
      }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }

  // Fetch networks and plans
  const { data: networks } = await supabase.from("networks").select("id, name").eq("is_active", true);
  const { data: plans } = await supabase.from("data_plans").select("id, network_id, size_gb, base_price").eq("is_active", true);

  // Get user's pricing tier
  let userTier = 'customer';
  if (apiKeyData.key_type === 'agent') {
    const { data: profile } = await supabase
      .from("profiles")
      .select("pricing_tier")
      .eq("id", effectiveUserId)
      .single();
    userTier = profile?.pricing_tier || 'agent';
  } else {
    // For admin keys, get the admin's actual pricing tier
    const { data: adminProfile } = await supabase
      .from("profiles")
      .select("pricing_tier")
      .eq("id", effectiveUserId)
      .single();
    userTier = adminProfile?.pricing_tier || 'customer';
    console.log(`[Batch Pricing] Admin ${effectiveUserId} tier: ${userTier}`);
  }

  const results: any[] = [];
  let successCount = 0;
  let totalDeducted = 0;

  for (let i = 0; i < orders.length; i++) {
    const order = orders[i];
    const { network, plan, phone_number, reference } = order;

    // Validate
    if (!network || !plan || !phone_number) {
      results.push({ index: i, success: false, error: "Missing required fields" });
      continue;
    }

    const phoneRegex = /^0[235]\d{8}$/;
    if (!phoneRegex.test(phone_number)) {
      results.push({ index: i, success: false, error: "Invalid phone number format" });
      continue;
    }

    // Use partial/contains match to handle variations like "Ishare" matching "AT Ishare"
    const networkLower = network.toLowerCase().trim();
    const networkData = networks?.find((n: any) => {
      const dbName = n.name.toLowerCase().trim();
      // Exact match or contains match (e.g., "ishare" matches "at ishare")
      return dbName === networkLower || dbName.includes(networkLower) || networkLower.includes(dbName);
    });
    if (!networkData) {
      results.push({ index: i, success: false, error: `Invalid network: ${network}. Valid networks: mtn, telecel, ishare, bigtime` });
      continue;
    }

    const planSize = parseFloat(plan.replace(/[^0-9.]/g, ""));
    const planData = plans?.find((p: any) => p.network_id === networkData.id && p.size_gb === planSize);
    if (!planData) {
      results.push({ index: i, success: false, error: `Invalid plan: ${plan}` });
      continue;
    }

    // Get pricing based on key type
    let price = planData.base_price;
    
    // Check if this is an MTN network for Sunday pricing
    const isMtnNetwork = networkData.name.toLowerCase().includes("mtn");
    
    if (apiKeyData.key_type === 'agent') {
      // For agent keys, check Sunday pricing for MTN
      if (isMtnNetwork) {
        // Check if Sunday pricing is active
        const { data: sundayActive } = await supabase.rpc("is_sunday_pricing_active");
        
        if (sundayActive) {
          // Try to get Sunday agent pricing from admin
          const { data: sundayAgentPricing } = await supabase
            .from("admin_sunday_agent_pricing")
            .select("sunday_price")
            .eq("admin_id", apiKeyData.admin_id)
            .eq("plan_id", planData.id)
            .maybeSingle();
          
          if (sundayAgentPricing?.sunday_price) {
            price = sundayAgentPricing.sunday_price;
            console.log(`[Batch Pricing] Using Sunday agent price: ${price}`);
          } else {
            // Fallback to regular agent pricing
            const { data: agentPricing } = await supabase
              .from("agent_pricing")
              .select("agent_price")
              .eq("admin_id", apiKeyData.admin_id)
              .eq("plan_id", planData.id)
              .maybeSingle();
            
            if (agentPricing?.agent_price) {
              price = agentPricing.agent_price;
            }
          }
        } else {
          // Regular pricing when Sunday not active
          const { data: agentPricing } = await supabase
            .from("agent_pricing")
            .select("agent_price")
            .eq("admin_id", apiKeyData.admin_id)
            .eq("plan_id", planData.id)
            .maybeSingle();
          
          if (agentPricing?.agent_price) {
            price = agentPricing.agent_price;
          }
        }
      } else {
        // Non-MTN: use regular agent pricing
        const { data: agentPricing } = await supabase
          .from("agent_pricing")
          .select("agent_price")
          .eq("admin_id", apiKeyData.admin_id)
          .eq("plan_id", planData.id)
          .maybeSingle();
        
        if (agentPricing?.agent_price) {
          price = agentPricing.agent_price;
        } else {
          // Fallback to tier pricing
          const { data: tierPricing } = await supabase
            .from("data_plan_tier_pricing")
            .select("price")
            .eq("plan_id", planData.id)
            .eq("pricing_tier", userTier)
            .maybeSingle();
          
          if (tierPricing?.price) {
            price = tierPricing.price;
          }
        }
      }
    } else {
      // For admin keys, use admin's tier pricing with Sunday pricing support for MTN
      const isMtnNetwork = networkData.name.toLowerCase().includes("mtn");
      console.log(`[Batch Pricing] Looking up tier pricing: plan_id=${planData.id}, tier=${userTier}, isMtn=${isMtnNetwork}`);
      
      if (isMtnNetwork) {
        // Use get_effective_mtn_price which handles Sunday pricing
        const { data: effectivePrice, error: effectivePriceError } = await supabase.rpc("get_effective_mtn_price", {
          p_plan_id: planData.id,
          p_pricing_tier: userTier,
        });

        if (effectivePriceError) {
          console.error(`[Batch Pricing] Query error: ${effectivePriceError.message}`);
        }
        
        console.log(`[Batch Pricing] Effective MTN price result: ${effectivePrice}`);

        if (effectivePrice !== null) {
          price = effectivePrice;
          console.log(`[Batch Pricing] Using effective MTN price (may include Sunday): ${price} for plan ${planData.id}`);
        } else {
          console.log(`[Batch Pricing] No effective MTN price found for tier '${userTier}', falling back to base_price: ${planData.base_price}`);
        }
      } else {
        // Non-MTN: use regular tier pricing
        const { data: pricingData, error: pricingError } = await supabase
          .from("data_plan_tier_pricing")
          .select("price")
          .eq("plan_id", planData.id)
          .eq("pricing_tier", userTier)
          .maybeSingle();

        if (pricingError) {
          console.error(`[Batch Pricing] Query error: ${pricingError.message}`);
        }
        
        console.log(`[Batch Pricing] Query result: ${JSON.stringify(pricingData)}`);

        if (pricingData?.price) {
          price = pricingData.price;
          console.log(`[Batch Pricing] Using tier price: ${price} for plan ${planData.id}`);
        } else {
          console.log(`[Batch Pricing] No tier pricing found for tier '${userTier}', falling back to base_price: ${planData.base_price}`);
        }
      }
    }

    // Process order
    const { data: debitResult, error: debitError } = await supabase.rpc("debit_wallet", {
      p_user_id: effectiveUserId,
      p_amount: price,
      p_plan_id: planData.id,
      p_phone_number: phone_number,
      p_reference: reference || `API-BATCH-${Date.now()}-${i}`,
      p_source: "api",
    });

    if (debitError || !debitResult?.success) {
      results.push({ index: i, success: false, error: debitResult?.error || "Processing failed" });
      continue;
    }

    // Store the API key name, origin, and IP in metadata
    const requestOrigin = getRequestOrigin(req);
    const clientIP = getClientIP(req);
    if (debitResult.transaction_id) {
      const meta: Record<string, string> = { api_key_name: apiKeyData.name, api_ip: clientIP };
      if (requestOrigin) meta.api_origin = requestOrigin;
      await supabase
        .from("transactions")
        .update({ metadata: meta })
        .eq("id", debitResult.transaction_id);
    }

    results.push({
      index: i,
      success: true,
      order_id: debitResult.transaction_id,
      status: "pending",
    });
    successCount++;
    totalDeducted += price;
  }

  // Get final balance
  const { data: wallet } = await supabase
    .from("wallets")
    .select("balance")
    .eq("user_id", effectiveUserId)
    .single();

  await logApiUsage(supabase, apiKeyData, "POST", 200, startTime);

  return new Response(
    JSON.stringify({
      success: true,
      data: {
        total: orders.length,
        successful: successCount,
        failed: orders.length - successCount,
        total_amount: totalDeducted,
        results,
        remaining_balance: wallet?.balance || 0,
        key_type: apiKeyData.key_type,
      },
    }),
    { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
  );
}
