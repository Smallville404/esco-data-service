import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-api-key",
};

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

function getStatusDescription(status: string): string {
  const descriptions: Record<string, string> = {
    pending: "Order is pending and awaiting processing",
    processing: "Order is currently being processed",
    in_progress: "Order is in progress",
    initiated: "Order has been initiated",
    completed: "Order has been successfully delivered",
    failed: "Order failed to process",
    refunded: "Order has been refunded",
    cancelled: "Order has been cancelled",
    on_hold: "Order is on hold",
  };
  return descriptions[status] || "Unknown status";
}

Deno.serve(async (req) => {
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
    // Get API key
    const apiKey = req.headers.get("x-api-key");
    if (!apiKey) {
      return respond({ success: false, error: "API key is required", code: "MISSING_API_KEY" }, 401);
    }

    const apiKeyHash = await hashApiKey(apiKey);

    // Validate API key
    const { data: apiKeyData, error: keyError } = await supabase
      .from("admin_api_keys")
      .select("id, admin_id, is_active, allowed_ips, test_mode")
      .eq("api_key_hash", apiKeyHash)
      .single();

    if (keyError || !apiKeyData) {
      return respond({ success: false, error: "Invalid API key", code: "INVALID_API_KEY" }, 401);
    }

    if (!apiKeyData.is_active) {
      return respond({ success: false, error: "API key is inactive", code: "INACTIVE_API_KEY" }, 401);
    }

    const adminId = apiKeyData.admin_id;

    // Origin/URL whitelist check - disabled, API key auth is sufficient

    // Get order_id from query params
    const url = new URL(req.url);
    const orderId = url.searchParams.get("order_id");

    if (!orderId) {
      return respond({ 
        success: false, 
        error: "order_id query parameter is required", 
        code: "MISSING_ORDER_ID" 
      }, 400);
    }

    // TEST MODE - Return mock response
    if (apiKeyData.test_mode) {
      return respond({
        success: true,
        order: {
          order_id: orderId,
          external_transaction_id: `TEST_TXN_${orderId}`,
          status: "completed",
          package_size: "5GB",
          amount: 23.00,
          beneficiary_number: "0551234567",
          timestamp: new Date().toISOString(),
          status_description: "Test order - Order has been successfully delivered",
        },
      }, 200);
    }

    // Fetch order from transactions table
    const { data: transaction, error: txError } = await supabase
      .from("transactions")
      .select(`
        id,
        reference,
        status,
        amount,
        phone_number,
        created_at,
        user_id,
        source,
        plan_id,
        data_plans (
          size_gb,
          network_id,
          networks (
            name
          )
        )
      `)
      .eq("id", orderId)
      .eq("type", "purchase")
      .single();

    if (txError || !transaction) {
      return respond({ 
        success: false, 
        error: "Order not found", 
        code: "ORDER_NOT_FOUND" 
      }, 404);
    }

    // Verify the order belongs to this admin or their agents
    const { data: profile } = await supabase
      .from("profiles")
      .select("parent_id")
      .eq("id", transaction.user_id)
      .single();

    const isOwnOrder = transaction.user_id === adminId;
    const isAgentOrder = profile?.parent_id === adminId;

    if (!isOwnOrder && !isAgentOrder) {
      return respond({ 
        success: false, 
        error: "Order not found", 
        code: "ORDER_NOT_FOUND" 
      }, 404);
    }

    // Build response
    const planData = transaction.data_plans as unknown as { 
      size_gb: number; 
      network_id: string;
      networks: { name: string } | null;
    } | null;

    const networkName = planData?.networks?.name || "Unknown";
    const packageSize = planData?.size_gb ? `${planData.size_gb}GB` : "Unknown";

    return respond({
      success: true,
      order: {
        order_id: transaction.id,
        external_transaction_id: transaction.reference || null,
        status: transaction.status,
        network: networkName,
        package_size: packageSize,
        amount: transaction.amount,
        beneficiary_number: transaction.phone_number,
        timestamp: transaction.created_at,
        status_description: getStatusDescription(transaction.status),
      },
    }, 200);

  } catch (error) {
    console.error("Check status error:", error);
    return respond({ 
      success: false, 
      error: "Internal server error", 
      code: "INTERNAL_ERROR" 
    }, 500);
  }
});
