import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyCronAuth, unauthorizedCronResponse, cronCorsHeaders } from "../_shared/cron-auth.ts";
import { verifyElevatedRole, authFailureResponse } from "../_shared/jwt-auth.ts";
import {
  creditStorefrontCommission,
  fallbackStorefrontCommissionFromFulfillment,
  hasStorefrontAgentCommission,
  resolveStorefrontDataBundleCommission,
} from "../_shared/storefront-commission.ts";

const corsHeaders = cronCorsHeaders;

// Helper function to send SMS alerts
async function sendSmsAlert(apiKey: string, recipient: string, message: string) {
  try {
    const formattedRecipient = recipient.replace(/^\+/, '');
    const senderId = Deno.env.get("MOOLRE_SMS_SENDER_ID") || "Rexamart GH";
    const response = await fetch("https://api.moolre.com/open/sms/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-VASKEY": apiKey,
      },
      body: JSON.stringify({
        type: 1,
        senderid: senderId,
        messages: [{ recipient: formattedRecipient, message, ref: `alert_${Date.now()}` }],
      }),
    });
    const result = await response.json();
    console.log(`Alert SMS sent to ${recipient}:`, result);
  } catch (error) {
    console.error(`Failed to send alert SMS:`, error);
  }
}

// Notify super admins of commission failures
async function notifySuperAdminsOfFailure(
  supabase: any,
  smsKey: string | undefined,
  orderId: string,
  agentId: string,
  amount: number,
  errorMessage: string
) {
  console.log(`🚨 COMMISSION FAILURE ALERT - Order: ${orderId}, Agent: ${agentId}, Amount: ${amount}`);
  
  if (!smsKey) {
    console.warn("No SMS key configured - cannot send super admin alerts");
    return;
  }

  const { data: superAdmins, error } = await supabase
    .from("profiles")
    .select("phone_number, full_name")
    .eq("role", "super_admin")
    .not("phone_number", "is", null);

  if (error || !superAdmins?.length) {
    console.error("Failed to get super admins for alert:", error);
    return;
  }

  const alertMessage = `⚠️ COMMISSION ALERT: Failed to credit GHS ${amount.toFixed(2)} for storefront order ${orderId.slice(0, 8)}. Error: ${errorMessage.slice(0, 50)}. Check reconciliation page.`;

  for (const admin of superAdmins) {
    if (admin.phone_number) {
      await sendSmsAlert(smsKey, admin.phone_number, alertMessage);
    }
  }
}

async function sendSms(apiKey: string, recipient: string, message: string) {
  try {
    // Strip + prefix for Moolre API compatibility
    const formattedRecipient = recipient.replace(/^\+/, '');
    const senderId = Deno.env.get("MOOLRE_SMS_SENDER_ID") || "Rexamart GH";
    const response = await fetch("https://api.moolre.com/open/sms/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-VASKEY": apiKey,
      },
      body: JSON.stringify({
        type: 1,
        senderid: senderId,
        messages: [{ recipient: formattedRecipient, message, ref: `sms_${Date.now()}` }],
      }),
    });
    const result = await response.json();
    console.log(`SMS sent to ${formattedRecipient}:`, result);
    return result;
  } catch (error) {
    console.error(`Failed to send SMS to ${recipient}:`, error);
    return null;
  }
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

  // Parse optional request body for single-order check mode
  let singleIntentId: string | null = null;
  let singleOrderId: string | null = null;
  let ensureFulfillmentOrderId: string | null = null;
  try {
    const body = await req.json();
    if (body?.ensureFulfillment && body?.orderId) {
      ensureFulfillmentOrderId = body.orderId;
    } else {
      singleIntentId = body?.intentId || null;
      singleOrderId = body?.orderId || null;
    }
  } catch {
    // No body = run full cron check
  }

  if (ensureFulfillmentOrderId) {
    if (!verifyCronAuth(req)) {
      return unauthorizedCronResponse();
    }
    const supabase = createClient(supabaseUrl, supabaseKey);
    const MOOLRE_SMS_KEY =
      Deno.env.get("MOOLRE_SMS_API_KEY") || Deno.env.get("MOOLRE_SMS_KEY");
    const result = await ensureSingleOrderFulfillment(
      supabase,
      ensureFulfillmentOrderId,
      MOOLRE_SMS_KEY,
    );
    return new Response(JSON.stringify({ success: true, ...result }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const isSingleCheck = !!(singleIntentId || singleOrderId);
  const isCronAuthorized = verifyCronAuth(req);

  if (!isCronAuthorized) {
    if (!isSingleCheck) {
      return unauthorizedCronResponse();
    }
    const authResult = await verifyElevatedRole(
      req,
      supabaseUrl,
      supabaseAnonKey,
      ["super_admin", "admin"],
    );
    if (!authResult.ok) {
      return authFailureResponse(authResult, corsHeaders);
    }
  }

  const supabase = createClient(supabaseUrl, supabaseKey);

  const MOOLRE_API_USER = Deno.env.get("MOOLRE_API_USER");
  const MOOLRE_PUB_KEY = Deno.env.get("MOOLRE_PUB_KEY");
  const MOOLRE_API_KEY = Deno.env.get("MOOLRE_API_KEY");
  const MOOLRE_ACCOUNT_NUMBER = Deno.env.get("MOOLRE_ACCOUNT_NUMBER");
  const MOOLRE_SMS_KEY = Deno.env.get("MOOLRE_SMS_API_KEY") || Deno.env.get("MOOLRE_SMS_KEY");
  const PAYSTACK_SECRET_KEY = Deno.env.get("PAYSTACK_SECRET_KEY");

  // Fetch payment gateway setting
  const { data: gatewaySetting } = await supabase
    .from('platform_settings')
    .select('value')
    .eq('key', 'storefront_payment_gateway')
    .single();
  
  const rawGateway = gatewaySetting?.value;
  const paymentGateway =
    (typeof rawGateway === "string" ? rawGateway.trim() : String(rawGateway ?? "")).replace(/^"|"$/g, "") ||
    "moolre";
  const usePaystack = paymentGateway.toLowerCase() === "paystack" && !!PAYSTACK_SECRET_KEY;
  console.log(`Using payment gateway: ${paymentGateway} (paystack active: ${usePaystack})`);

  console.log(isSingleCheck 
    ? `--- SINGLE CHECK: intentId=${singleIntentId}, orderId=${singleOrderId} ---`
    : "--- CRON JOB STARTED: Verifying pending storefront payments ---");

  try {
    // ============================================================
    // NEW ARCHITECTURE: Check payment_intents table for pending payments
    // Orders are only created AFTER payment confirmation
    // ALSO: Check for orphaned 'paid' intents where order was never created
    // ============================================================
    const thirtyMinutesAgo = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const oneDayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    
    // Get pending payment intents - either single or batch
    let pendingIntentsQuery = supabase
      .from("storefront_payment_intents")
      .select("*");

    if (singleIntentId) {
      // Single intent check - check regardless of expiry
      pendingIntentsQuery = pendingIntentsQuery.eq("id", singleIntentId).in("payment_status", ["pending", "expired"]);
    } else if (singleOrderId) {
      // Check by order's payment_reference - find matching intent
      const { data: order } = await supabase
        .from("storefront_orders")
        .select("payment_reference")
        .eq("id", singleOrderId)
        .maybeSingle();
      
      if (order?.payment_reference) {
        pendingIntentsQuery = pendingIntentsQuery.eq("payment_reference", order.payment_reference).in("payment_status", ["pending", "expired"]);
      } else {
        return new Response(JSON.stringify({ message: "Order not found or has no payment reference", checked: 0, confirmed: 0 }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    } else {
      // Full cron mode - only unexpired pending from last 24h
      pendingIntentsQuery = pendingIntentsQuery
        .eq("payment_status", "pending")
        .gte("created_at", oneDayAgo)
        .gte("expires_at", new Date().toISOString());
    }

    const { data: pendingIntents, error: fetchError } = await pendingIntentsQuery;

    if (fetchError) {
      console.error("Error fetching pending payment intents:", fetchError);
      return new Response(JSON.stringify({ error: fetchError.message }), {
        status: 500,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Also check for expired intents to mark them (skip in single-check mode)
    if (!isSingleCheck) {
      const { data: expiredIntents } = await supabase
        .from("storefront_payment_intents")
        .select("id")
        .eq("payment_status", "pending")
        .lt("expires_at", new Date().toISOString());

      if (expiredIntents && expiredIntents.length > 0) {
        console.log(`Marking ${expiredIntents.length} expired payment intents`);
        await supabase
          .from("storefront_payment_intents")
          .update({ payment_status: "expired" })
          .in("id", expiredIntents.map((i: any) => i.id));
      }
    }

    // ============================================================
    // CRITICAL: Check for orphaned 'paid' intents (skip in single-check mode)
    let orphanedToProcess: any[] = [];
    if (!isSingleCheck) {
      const { data: orphanedPaidIntents, error: orphanedError } = await supabase
        .from("storefront_payment_intents")
        .select("*")
        .eq("payment_status", "paid")
        .gte("created_at", oneDayAgo);

      if (!orphanedError && orphanedPaidIntents && orphanedPaidIntents.length > 0) {
        for (const intent of orphanedPaidIntents) {
          const { data: existingOrder } = await supabase
            .from("storefront_orders")
            .select("id")
            .eq("payment_reference", intent.payment_reference)
            .maybeSingle();
          
          if (!existingOrder) {
            console.log(`🚨 ORPHANED PAID INTENT FOUND: ${intent.id} - will create order`);
            orphanedToProcess.push(intent);
          }
        }
      }

      if (orphanedToProcess.length > 0) {
        console.log(`Found ${orphanedToProcess.length} orphaned paid intent(s) to process`);
      }
    }

    console.log(`Found ${pendingIntents?.length || 0} pending intent(s) and ${orphanedToProcess.length} orphaned intent(s)`);

    let processedCount = 0;
    let failedCount = 0;

    // ============================================================
    // PRIORITY 1: Process orders that missed commission/SMS ONLY
    // This runs FIRST because it's fast (no external API calls) and
    // fixes the most critical issue: orders with confirmed payment
    // but missing commission credits.
    // ============================================================
    if (!isSingleCheck) {
      const { data: unprocessedOrders, error: unprocessedError } = await supabase
        .from("storefront_orders")
        .select("*")
        .eq("commission_credited", false)
        .in("payment_status", ["paid", "completed"])
        .gte("created_at", oneDayAgo);

      if (!unprocessedError && unprocessedOrders && unprocessedOrders.length > 0) {
        console.log(`🔧 PRIORITY: Found ${unprocessedOrders.length} order(s) needing commission/SMS recovery`);
        for (const order of unprocessedOrders) {
          try {
            await ensureSingleOrderFulfillment(supabase, order.id, MOOLRE_SMS_KEY);
            processedCount++;
          } catch (err) {
            console.error(`Error processing unprocessed order ${order.id}:`, err);
            failedCount++;
          }
        }
      }

      // Recover orders incorrectly marked commission_credited without an SF_COMM credit
      const { data: staleCommissionOrders } = await supabase
        .from("storefront_orders")
        .select("*")
        .eq("commission_credited", true)
        .in("payment_status", ["paid", "completed"])
        .gte("created_at", oneDayAgo)
        .limit(100);

      if (staleCommissionOrders?.length) {
        for (const order of staleCommissionOrders) {
          const hasComm = await hasStorefrontAgentCommission(supabase, order.agent_id, order.id);
          if (!hasComm) {
            console.log(`🔧 PRIORITY: Order ${order.id} marked credited but no SF_COMM tx — recovering`);
            try {
              await processCommissionAndSmsOnly(supabase, order, MOOLRE_SMS_KEY);
              processedCount++;
            } catch (err) {
              console.error(`Error recovering stale commission for order ${order.id}:`, err);
              failedCount++;
            }
          }
        }
      }
    }

    // Check if there's nothing else to process
    if ((!pendingIntents || pendingIntents.length === 0) && orphanedToProcess.length === 0) {
      const msg = isSingleCheck ? "Payment not yet confirmed" : `Commission recovery done (${processedCount} fixed). No pending intents.`;
      console.log(msg);
      return new Response(JSON.stringify({ message: msg, checked: processedCount, confirmed: processedCount }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // SECOND: Process orphaned paid intents (no need to check Moolre - already confirmed paid)
    for (const intent of orphanedToProcess) {
      try {
        console.log(`Processing orphaned paid intent ${intent.id}...`);
        
        // Double-check no order exists (race condition protection)
        const { data: existingOrder } = await supabase
          .from("storefront_orders")
          .select("id")
          .eq("payment_reference", intent.payment_reference)
          .maybeSingle();

        if (existingOrder) {
          console.log(`Order now exists for ${intent.payment_reference}, ensuring fulfillment...`);
          await ensureSingleOrderFulfillment(supabase, existingOrder.id, MOOLRE_SMS_KEY);
          processedCount++;
          continue;
        }

        // Create the order
        const { data: newOrder, error: orderError } = await supabase
          .from("storefront_orders")
          .insert({
            agent_id: intent.agent_id,
            customer_phone: intent.customer_phone,
            customer_name: intent.customer_name,
            order_type: intent.order_type,
            product_details: intent.product_details,
            amount: intent.amount,
            status: "processing",
            payment_status: "paid",
            payment_reference: intent.payment_reference,
            moolre_transaction_id: intent.moolre_transaction_id,
          })
          .select()
          .single();

        if (orderError) {
          if (orderError.code === "23505") {
            console.log(`Order created by concurrent process for ${intent.payment_reference}`);
            processedCount++;
            continue;
          }
          console.error(`Failed to create order for orphaned intent ${intent.id}:`, orderError);
          failedCount++;
          continue;
        }

        console.log(`Order created from orphaned intent: ${newOrder.id}`);

        // Process the order (commissions, transactions, SMS)
        const mockStatusData = { data: { transactionid: intent.moolre_transaction_id } };
        await processConfirmedOrder(supabase, newOrder, mockStatusData, MOOLRE_SMS_KEY);
        processedCount++;
      } catch (err) {
        console.error(`Error processing orphaned intent ${intent.id}:`, err);
        failedCount++;
      }
    }

    // THIRD: Process pending intents (check payment status based on gateway) - SLOWEST, runs last

    for (const intent of (pendingIntents || [])) {
      const externalRef = intent.payment_reference;
      if (!externalRef) {
        console.log(`Intent ${intent.id} has no payment_reference, skipping`);
        continue;
      }

      console.log(`Checking status for intent ${intent.id}, ref: ${externalRef}, gateway: ${paymentGateway}`);

      let paymentConfirmed = false;
      let paymentFailed = false;
      let transactionId = "";

      if (usePaystack) {
        // Paystack status verification
        try {
          const verifyResponse = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(externalRef)}`, {
            method: 'GET',
            headers: {
              'Authorization': `Bearer ${PAYSTACK_SECRET_KEY}`,
            },
          });
          
          const verifyData = await verifyResponse.json();
          console.log(`Paystack status response for ${externalRef}:`, JSON.stringify(verifyData));
          
          if (verifyData.status === true && verifyData.data?.status === 'success') {
            paymentConfirmed = true;
            transactionId = verifyData.data?.reference || "";
          } else if (verifyData.data?.status === 'failed' || verifyData.data?.status === 'abandoned') {
            paymentFailed = true;
          }
        } catch (error) {
          console.error(`Paystack verification error for ${externalRef}:`, error);
        }
      } else {
        // Moolre status check (default) - use moolre_transaction_id (idtype: 2) as primary lookup
        let statusData;
        const moolreTxId = intent.moolre_transaction_id;
        const lookupId = moolreTxId || externalRef;
        const lookupIdType = moolreTxId ? 2 : 1;
        
        console.log(`Moolre status check: using ${moolreTxId ? 'moolre_transaction_id' : 'payment_reference'} (idtype: ${lookupIdType}), id: ${lookupId}`);
        
        const statusResponse = await fetch("https://api.moolre.com/open/transact/status", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-API-USER": MOOLRE_API_USER || "",
            "X-API-KEY": MOOLRE_API_KEY || "",
          },
          body: JSON.stringify({
            type: 1,
            idtype: lookupIdType,
            id: lookupId,
            accountnumber: MOOLRE_ACCOUNT_NUMBER || "",
          }),
        });

        const statusText = await statusResponse.text();
        console.log(`Moolre status response for ${lookupId}:`, statusText);
        
        try {
          statusData = JSON.parse(statusText);
        } catch (e) {
          console.error(`Failed to parse Moolre status response as JSON, skipping intent ${intent.id}`);
          continue;
        }

        // Fallback: if primary lookup fails (SS07), try the other identifier
        if (statusData.code === 'SS07' || statusData.data?.txstatus === 3) {
          const fallbackId = moolreTxId ? externalRef : null;
          const fallbackIdType = moolreTxId ? 1 : 2;
          
          if (fallbackId || (!moolreTxId && intent.moolre_transaction_id)) {
            const retryId = fallbackId || intent.moolre_transaction_id;
            console.log(`Primary lookup failed, retrying with ${moolreTxId ? 'payment_reference' : 'moolre_transaction_id'} (idtype: ${fallbackIdType}), id: ${retryId}`);
            const retryResponse = await fetch("https://api.moolre.com/open/transact/status", {
              method: "POST",
              headers: {
                "Content-Type": "application/json",
                "X-API-USER": MOOLRE_API_USER || "",
                "X-API-KEY": MOOLRE_API_KEY || "",
              },
              body: JSON.stringify({
                type: 1,
                idtype: fallbackIdType,
                id: retryId,
                accountnumber: MOOLRE_ACCOUNT_NUMBER || "",
              }),
            });
            const retryText = await retryResponse.text();
            console.log(`Moolre fallback status response:`, retryText);
            try {
              statusData = JSON.parse(retryText);
            } catch (e) {
              console.error(`Failed to parse Moolre fallback response, skipping`);
              continue;
            }
          }
        }

        if (statusData.status === 1 && statusData.data?.txstatus === 1) {
          paymentConfirmed = true;
          transactionId = statusData.data?.transactionid || "";
        } else if (statusData.data?.txstatus === 2) {
          paymentFailed = true;
        }
      }

      if (paymentConfirmed) {
        console.log(`Payment confirmed for intent ${intent.id}. Creating order and processing...`);

        // Atomic lock: Try to claim this intent (support both pending and expired for single checks)
        const { data: claimedIntent, error: claimError } = await supabase
          .from("storefront_payment_intents")
          .update({ payment_status: "paid", moolre_transaction_id: transactionId })
          .eq("id", intent.id)
          .in("payment_status", ["pending", "expired"])
          .select()
          .single();

        if (claimError || !claimedIntent) {
          console.log(`Intent ${intent.id} already claimed or processed, skipping`);
          continue;
        }

        try {
          const { data: existingOrder } = await supabase
            .from("storefront_orders")
            .select("id")
            .eq("payment_reference", externalRef)
            .maybeSingle();

          if (existingOrder) {
            console.log(`Order already exists for ${externalRef}, ensuring fulfillment...`);
            await ensureSingleOrderFulfillment(supabase, existingOrder.id, MOOLRE_SMS_KEY);
            processedCount++;
            continue;
          }

          const { data: newOrder, error: orderError } = await supabase
            .from("storefront_orders")
            .insert({
              agent_id: claimedIntent.agent_id,
              customer_phone: claimedIntent.customer_phone,
              customer_name: claimedIntent.customer_name,
              order_type: claimedIntent.order_type,
              product_details: claimedIntent.product_details,
              amount: claimedIntent.amount,
              status: "processing",
              payment_status: "paid",
              payment_reference: claimedIntent.payment_reference,
              moolre_transaction_id: transactionId,
            })
            .select()
            .single();

          if (orderError) {
            console.error(`Failed to create order for intent ${intent.id}:`, orderError);
            failedCount++;
            continue;
          }

          console.log(`Order created: ${newOrder.id}`);
          await processConfirmedOrder(supabase, newOrder, { data: { transactionid: transactionId } }, MOOLRE_SMS_KEY);
          processedCount++;
        } catch (processError) {
          console.error(`Error processing intent ${intent.id}:`, processError);
          failedCount++;
        }
      } else if (paymentFailed) {
        console.log(`Payment failed for intent ${intent.id}, marking as failed`);
        await supabase
          .from("storefront_payment_intents")
          .update({ payment_status: "failed" })
          .eq("id", intent.id);
        failedCount++;
      } else {
        console.log(`Intent ${intent.id} still pending`);
      }
    }


    // (Commission recovery already handled in PRIORITY 1 above)

    console.log(`--- ${isSingleCheck ? "SINGLE CHECK" : "CRON JOB"} FINISHED: Processed ${processedCount}, Failed ${failedCount} ---`);

    return new Response(
      JSON.stringify({ 
        message: `Verification complete: ${processedCount} confirmed, ${failedCount} failed`, 
        processed: processedCount, 
        confirmed: processedCount,
        failed: failedCount,
        checked: (pendingIntents?.length || 0) + orphanedToProcess.length,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Cron job error:", error);
    return new Response(JSON.stringify({ error: String(error) }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});

async function ensureSingleOrderFulfillment(
  supabase: any,
  orderId: string,
  smsKey: string | undefined,
) {
  const { data: order } = await supabase
    .from("storefront_orders")
    .select("*")
    .eq("id", orderId)
    .maybeSingle();

  if (!order) {
    console.log(`ensureSingleOrderFulfillment: order ${orderId} not found`);
    return { processed: false, reason: "not_found" };
  }

  if (!["paid", "completed"].includes(order.payment_status)) {
    console.log(
      `ensureSingleOrderFulfillment: order ${orderId} payment_status=${order.payment_status}, skipping`,
    );
    return { processed: false, reason: "not_paid" };
  }

  const { data: existingTx } = await supabase
    .from("transactions")
    .select("id")
    .eq("source", "storefront")
    .eq("type", "purchase")
    .or(
      `related_order_id.eq.${order.id},reference.eq.${order.payment_reference},reference.eq.storefront_${order.id}`,
    )
    .limit(1)
    .maybeSingle();

  if (existingTx) {
    const hasComm = await hasStorefrontAgentCommission(supabase, order.agent_id, order.id);
    if (!hasComm || !order.commission_credited) {
      console.log(
        `Order ${order.id} has fulfillment tx ${existingTx.id}, recovering commission/SMS (hasComm=${hasComm})...`,
      );
      await processCommissionAndSmsOnly(supabase, order, smsKey);
    }
    return { processed: true, reason: "already_fulfilled" };
  }

  console.log(`Order ${order.id} has NO fulfillment tx, running full processing...`);
  await processConfirmedOrder(
    supabase,
    order,
    { data: { transactionid: order.moolre_transaction_id } },
    smsKey,
  );
  return { processed: true, reason: "full_processing" };
}

async function processConfirmedOrder(
  supabase: any,
  order: any,
  statusData: any,
  smsKey: string | undefined
) {
  const rawProductDetails = order.product_details as any;
  const productDetails = Array.isArray(rawProductDetails) 
    ? rawProductDetails[0]?.details || rawProductDetails[0] || {} 
    : rawProductDetails || {};
  
  const agentId = order.agent_id;
  const transactionId = statusData.data?.transactionid || "";
  
  let commissionCredited = false;
  let commissionError: string | null = null;

  console.log(`Processing confirmed order ${order.id} for agent ${agentId}`);
  console.log(`Product details:`, JSON.stringify(productDetails));

  const { data: owner } = await supabase
    .from("profiles")
    .select("phone_number, pricing_tier, full_name, business_name, role, parent_id")
    .eq("id", agentId)
    .single();

  let commission = 0;
  const isAdmin = owner?.role === 'admin';
  const isAdminStorefront = owner?.role === 'admin' || owner?.role === 'super_admin';

  if (order.order_type === "data_bundle") {
    const planId = productDetails.planId || productDetails.plan_id || 
      (Array.isArray(rawProductDetails) && rawProductDetails[0]?.details?.planId);
    const paidPrice = order.amount;
    const sizeGb = productDetails.sizeGb || productDetails.size_gb || 'bundle';
    const networkName = productDetails.networkName || productDetails.network_name || '';
    const beneficiaryPhone = productDetails.phoneNumber || productDetails.phone_number || order.customer_phone;

    console.log(`Data bundle - planId: ${planId}, paidPrice: ${paidPrice}, isAdmin: ${isAdmin}`);

    // ============================================================
    // CRITICAL: Create fulfillment transaction so external-api-cron picks it up
    // ============================================================
    let ownerCostPrice = paidPrice;
    let adminCommission = 0;

    if (planId) {
      const { data: planRow } = await supabase
        .from("data_plans")
        .select("base_price")
        .eq("id", planId)
        .maybeSingle();

      const resolved = await resolveStorefrontDataBundleCommission(supabase, {
        agentId,
        planId,
        paidPrice,
        networkName,
        owner,
        planBasePrice: planRow?.base_price,
      });
      commission = resolved.commission;
      ownerCostPrice = resolved.ownerCostPrice;
      adminCommission = resolved.adminCommission;
      console.log(
        `Resolved commission: paid=${paidPrice}, cost=${ownerCostPrice}, commission=${commission}, adminComm=${adminCommission}`,
      );
    }

    // Create fulfillment transaction (so external-api-cron picks it up)
    if (planId) {
      const txRef = order.payment_reference;
      const { data: existingTx } = await supabase
        .from("transactions")
        .select("id, status")
        .eq("reference", txRef)
        .eq("source", "storefront")
        .maybeSingle();

      if (!existingTx) {
        console.log(`Creating fulfillment transaction for order ${order.id}`);
        await supabase.from("transactions").insert({
          user_id: agentId,
          amount: ownerCostPrice,
          type: "purchase",
          status: "pending",
          reference: txRef,
          phone_number: beneficiaryPhone,
          plan_id: planId,
          commission_earned_by_parent: adminCommission > 0 ? adminCommission : null,
          source: "storefront",
          related_order_id: order.id,
          description: `Storefront order: ${sizeGb}GB ${networkName} for ${beneficiaryPhone}`,
        });
      } else {
        console.log(`Fulfillment transaction already exists: ${existingTx.id} (status: ${existingTx.status})`);
      }
    } else {
      console.warn(`⚠️ No planId found for order ${order.id} - cannot create fulfillment transaction!`);
    }

    commission = await fallbackStorefrontCommissionFromFulfillment(
      supabase,
      order,
      commission,
    );

    console.log(`Final commission calculation: paid=${paidPrice}, commission=${commission}`);
  } else if (order.order_type === "afa_registration" || order.order_type === "afa") {
    const paidPrice = order.amount;

    if (isAdmin) {
      if (owner?.pricing_tier) {
        const { data: tierAfaPricing } = await supabase
          .from("afa_tier_pricing")
          .select("price")
          .eq("pricing_tier", owner.pricing_tier)
          .single();

        if (tierAfaPricing) {
          commission = paidPrice - tierAfaPricing.price;
        }
      }
    } else {
      const { data: agentAfaPricing } = await supabase
        .from("agent_afa_pricing")
        .select("price")
        .eq("agent_id", agentId)
        .single();

      if (agentAfaPricing) {
        commission = paidPrice - agentAfaPricing.price;
      } else if (owner?.pricing_tier) {
        const { data: tierAfaPricing } = await supabase
          .from("afa_tier_pricing")
          .select("price")
          .eq("pricing_tier", owner.pricing_tier)
          .single();

        if (tierAfaPricing) {
          commission = paidPrice - tierAfaPricing.price;
        }
      }
    }
  } else if (order.order_type === "result_checker") {
    const rawPDChecker = order.product_details as any;
    const pdChecker = Array.isArray(rawPDChecker) ? rawPDChecker[0]?.details || rawPDChecker[0] || {} : rawPDChecker || {};
    const examTypeChecker = (pdChecker.examType || pdChecker.exam_type || "WASSCE").toString().toUpperCase();
    const { data: checkerSettingsRows } = await supabase
      .from("admin_result_checker_settings")
      .select("admin_id, wassce_price, bece_price");
    const pinSource = checkerSettingsRows?.find((s: { admin_id: string }) => s.admin_id !== agentId) ?? checkerSettingsRows?.[0];
    if (pinSource) {
      const ownerCost = examTypeChecker === "BECE"
        ? Number(pinSource.bece_price)
        : Number(pinSource.wassce_price);
      commission = paidPrice - ownerCost;
    }
  }

  // Fulfill result checker PIN if not yet assigned
  if (order.order_type === "result_checker") {
    const rawPD = order.product_details as any;
    const pd = Array.isArray(rawPD) ? rawPD[0]?.details || rawPD[0] || {} : rawPD || {};
    if (!pd.pin) {
      const examType = (pd.examType || pd.exam_type || "WASSCE").toString().toUpperCase();
      const { data: allSettings } = await supabase
        .from("admin_result_checker_settings")
        .select("admin_id, wassce_price, bece_price");
      const pinSource = allSettings?.find((s: { admin_id: string }) => s.admin_id !== agentId) ?? allSettings?.[0];
      if (pinSource?.admin_id) {
        const ownerCost = examType === "BECE" ? Number(pinSource.bece_price) : Number(pinSource.wassce_price);
        const { data: availablePin } = await supabase
          .from("result_checker_pins")
          .select("id, pin, serial_number")
          .eq("admin_id", pinSource.admin_id)
          .eq("exam_type", examType)
          .eq("status", "available")
          .eq("price", ownerCost)
          .limit(1)
          .maybeSingle();

        if (availablePin) {
          const { data: creditResult } = await supabase.rpc("credit_wallet", {
            p_user_id: pinSource.admin_id,
            p_amount: ownerCost,
            p_reference: `Storefront Checker: ${examType} ${order.id}`,
            p_initiated_by: agentId,
          });
          const creditData = typeof creditResult === "string" ? JSON.parse(creditResult) : creditResult;
          if (creditData?.success) {
            await supabase.from("result_checker_pins").update({ status: "sold", sold_at: new Date().toISOString() }).eq("id", availablePin.id);
            await supabase.from("result_checker_sales").insert({
              pin_id: availablePin.id,
              agent_id: agentId,
              admin_id: pinSource.admin_id,
              exam_type: examType,
              amount: order.amount,
              admin_wallet_transaction_id: creditData.transaction_id,
            });
            const fulfilledDetails = { ...pd, examType, pin: availablePin.pin, serial_number: availablePin.serial_number };
            const updatedProductDetails = Array.isArray(rawPD)
              ? [{ ...(rawPD[0] || {}), details: fulfilledDetails, ...fulfilledDetails }]
              : fulfilledDetails;
            await supabase.from("storefront_orders").update({
              product_details: updatedProductDetails,
              status: "completed",
            }).eq("id", order.id);
            if (smsKey && order.customer_phone) {
              await fetch("https://api.moolre.com/open/sms/send", {
                method: "POST",
                headers: { "Content-Type": "application/json", "X-API-VASKEY": smsKey },
                body: JSON.stringify({
                  type: 1,
                  senderid: Deno.env.get("MOOLRE_SMS_SENDER_ID") || "DataVerse",
                  messages: [{
                    recipient: order.customer_phone,
                    message: `Your ${examType} Result Checker PIN: ${availablePin.pin}, Serial: ${availablePin.serial_number}. Thank you!`,
                    ref: `checker-${order.id}`,
                  }],
                }),
              });
            }
          }
        }
      }
    }
  }

  // Create AFA order record if this is an AFA order
  if (order.order_type === "afa_registration" || order.order_type === "afa") {
    const rawPD = order.product_details as any;
    const pd = Array.isArray(rawPD) ? rawPD[0]?.details || rawPD[0] || {} : rawPD || {};
    const cardId = pd.cardId || pd.card_id || 'PENDING';
    const cardType = pd.cardType || pd.card_type || 'Unknown';
    const region = pd.region || 'Unknown';
    const occupation = pd.occupation || 'Unknown';
    const customerName = pd.customerName || pd.customer_name || order.customer_name || 'Unknown';
    const customerPhone = pd.customerPhone || pd.customer_phone || order.customer_phone;

    const { data: existingAfaOrder } = await supabase
      .from('afa_orders')
      .select('id')
      .eq('card_id', cardId)
      .eq('agent_id', agentId)
      .maybeSingle();

    if (!existingAfaOrder) {
      // Resolve admin_id: admin sees own orders, regular agent -> parent admin, sub-agent -> grandparent admin
      let resolvedAdminId: string | null = null;
      if (isAdminStorefront) {
        resolvedAdminId = agentId;
      } else if (owner?.parent_id) {
        const { data: parentCheck } = await supabase
          .from('profiles')
          .select('role, parent_id')
          .eq('id', owner.parent_id)
          .maybeSingle();
        if (parentCheck?.role === 'agent' && parentCheck?.parent_id) {
          resolvedAdminId = parentCheck.parent_id;
        } else {
          resolvedAdminId = owner.parent_id;
        }
      }

      const { error: afaInsertError } = await supabase.from('afa_orders').insert({
        agent_id: agentId,
        admin_id: resolvedAdminId,
        customer_name: customerName,
        customer_phone: customerPhone,
        card_id: cardId,
        card_type: cardType,
        region: region,
        occupation: occupation,
        amount: order.amount,
        commission_earned: commission > 0 ? commission : 0,
        status: 'pending',
        source: 'storefront',
      });
      if (afaInsertError) {
        console.error(`Failed to create afa_orders record for order ${order.id}:`, afaInsertError);
      } else {
        console.log(`AFA order record created for storefront order ${order.id}`);
      }
    } else {
      console.log(`AFA order already exists for card ${cardId}, agent ${agentId}`);
    }
  }

  // Credit agent/admin commission
  // CRITICAL: Check commission_credited flag FIRST - this is the source of truth
  if (commission > 0) {
    // CRITICAL: Use order.id (UUID) as reference, NOT payment_reference
    const commissionRef = `SF_COMM_${order.id}`;
    
    // ENHANCED idempotency check - match BOTH new format AND legacy formats
    const { data: existingCommission } = await supabase
      .from("transactions")
      .select("id")
      .eq("user_id", agentId)
      .eq("type", "credit")
      .eq("source", "storefront")
      .or(`reference.eq.${commissionRef},reference.ilike.SF_COMM_%${order.id}%`)
      .maybeSingle();

    if (existingCommission) {
      console.log(`Commission already credited for order ${order.id} - skipping`);
      commissionCredited = true;
    } else {
      console.log(`Crediting ${commission} commission to ${isAdmin ? 'admin' : 'agent'} ${agentId}`);

      const { data: creditResult, error: creditError } = await creditStorefrontCommission(
        supabase,
        agentId,
        commission,
        commissionRef,
      );

      if (creditError) {
        if (creditError.message?.includes("duplicate") || creditError.message?.includes("already")) {
          console.log("Commission already credited (idempotency check)");
          commissionCredited = true;
        } else {
          console.error("🚨 CRITICAL: Error crediting commission:", creditError);
          commissionError = creditError.message || "Unknown error crediting commission";
          
          await notifySuperAdminsOfFailure(
            supabase,
            smsKey,
            order.id,
            agentId,
            commission,
            commissionError || "Unknown error"
          );
        }
      } else if (creditResult?.already_processed) {
        console.log("Commission already credited (RPC returned already_processed)");
        commissionCredited = true;
      } else {
        console.log("Commission credited successfully");
        commissionCredited = true;
      }
    }
  } else {
    commissionCredited = true;
  }

  // Credit PARENT commission (parent agent or admin margin on agent/sub-agent sales)
  // This only applies when an agent/sub-agent sells - not when admin sells from their own storefront
  // CRITICAL: Use order.id (UUID) as reference, NOT payment_reference
  if (!isAdmin && owner?.parent_id && order.order_type === "data_bundle") {
    const rawProductDetails2 = order.product_details as any;
    const productDetails2 = Array.isArray(rawProductDetails2) 
      ? rawProductDetails2[0]?.details || rawProductDetails2[0] || {} 
      : rawProductDetails2 || {};
    const planId = productDetails2.planId || productDetails2.plan_id || 
      (Array.isArray(rawProductDetails2) && rawProductDetails2[0]?.details?.planId);
    const sizeGb2 = productDetails2.sizeGb || productDetails2.size_gb || 'data';
    const networkName2 = productDetails2.networkName || productDetails2.network_name || '';
    
    if (planId) {
      // Get parent profile
      const { data: parentProfile } = await supabase
        .from("profiles")
        .select("pricing_tier, phone_number, full_name, role, parent_id")
        .eq("id", owner.parent_id)
        .maybeSingle();
      
      const isSubAgent = parentProfile?.role === 'agent';
      
      if (isSubAgent) {
        // ============================================================
        // SUB-AGENT CASE: 3-level hierarchy
        // Sub-agent -> Parent Agent -> Grandparent Admin
        // Parent agent gets SF_ADMIN_COMM_, grandparent admin gets SF_GP_COMM_
        // ============================================================
        const grandparentId = parentProfile?.parent_id;
        
        if (grandparentId) {
          const { data: grandparentProfile } = await supabase
            .from("profiles")
            .select("pricing_tier, phone_number, full_name")
            .eq("id", grandparentId)
            .maybeSingle();
          
          const agentTier = owner.pricing_tier || 'subscriber';
          const parentTier = parentProfile?.pricing_tier || 'subscriber';
          const grandparentTier = grandparentProfile?.pricing_tier || 'customer';

          // Sub-agent's cost = what they paid (ownerCostPrice already computed above as 'commission' deduction)
          // Parent agent's selling price to sub-agent = what sub-agent pays
          // We need: parent agent's cost = what parent agent pays to grandparent admin
          const { data: parentAgentPricing } = await supabase
            .from("agent_pricing")
            .select("agent_price")
            .eq("admin_id", grandparentId)
            .eq("plan_id", planId)
            .eq("pricing_tier", parentTier)
            .maybeSingle();
          
          let parentAgentCost = parentAgentPricing?.agent_price;
          if (!parentAgentCost) {
            const { data: legacyParentPricing } = await supabase
              .from("agent_pricing")
              .select("agent_price")
              .eq("admin_id", grandparentId)
              .eq("plan_id", planId)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            parentAgentCost = legacyParentPricing?.agent_price;
          }
          if (!parentAgentCost) {
            const { data: gpTierPricing } = await supabase
              .from("data_plan_tier_pricing")
              .select("price")
              .eq("plan_id", planId)
              .eq("pricing_tier", grandparentTier)
              .maybeSingle();
            parentAgentCost = gpTierPricing?.price || 0;
          }

          // Sub-agent's cost to parent agent (what sub-agent pays)
          // FIXED: Query from PARENT AGENT (owner.parent_id), not grandparentId
          const { data: subAgentPricingFromParent } = await supabase
            .from("agent_pricing")
            .select("agent_price")
            .eq("admin_id", owner.parent_id)
            .eq("plan_id", planId)
            .eq("pricing_tier", agentTier)
            .maybeSingle();
          
          let subAgentCost = subAgentPricingFromParent?.agent_price;
          if (!subAgentCost) {
            // Fallback: check grandparent's pricing for this tier
            const { data: gpSubAgentPricing } = await supabase
              .from("agent_pricing")
              .select("agent_price")
              .eq("admin_id", grandparentId)
              .eq("plan_id", planId)
              .eq("pricing_tier", agentTier)
              .maybeSingle();
            subAgentCost = gpSubAgentPricing?.agent_price;
          }
          if (!subAgentCost) {
            const { data: tierPricing } = await supabase
              .from("data_plan_tier_pricing")
              .select("price")
              .eq("plan_id", planId)
              .eq("pricing_tier", agentTier)
              .maybeSingle();
            subAgentCost = tierPricing?.price || 0;
          }

          // Parent agent margin = sub-agent cost - parent agent's own cost
          const parentAgentMargin = Math.max(0, (subAgentCost || 0) - (parentAgentCost || 0));
          
          // Grandparent admin cost = their tier price from data_plan_tier_pricing
          const { data: gpCostPricing } = await supabase
            .from("data_plan_tier_pricing")
            .select("price")
            .eq("plan_id", planId)
            .eq("pricing_tier", grandparentTier)
            .maybeSingle();
          const grandparentCost = gpCostPricing?.price || 0;
          
          // Grandparent margin = parent agent cost - grandparent cost
          const grandparentMargin = Math.max(0, (parentAgentCost || 0) - grandparentCost);
          
          console.log(`Sub-agent hierarchy: subAgentCost=${subAgentCost}, parentAgentCost=${parentAgentCost}, grandparentCost=${grandparentCost}`);
          console.log(`Margins: parentAgent=${parentAgentMargin}, grandparent=${grandparentMargin}`);

          // Credit parent agent commission (SF_ADMIN_COMM_)
          if (parentAgentMargin > 0) {
            const parentCommRef = `SF_ADMIN_COMM_${order.id}`;
            const { data: existingParentComm } = await supabase
              .from("transactions")
              .select("id")
              .eq("user_id", owner.parent_id)
              .eq("type", "credit")
              .or(`reference.eq.${parentCommRef},reference.ilike.SF_ADMIN_COMM_%${order.id}%`)
              .maybeSingle();

            if (!existingParentComm) {
              const { data: parentCreditResult, error: parentCreditError } = await creditStorefrontCommission(
                supabase,
                owner.parent_id,
                parentAgentMargin,
                parentCommRef,
              );
              if (!parentCreditError && !parentCreditResult?.already_processed) {
                console.log(`Parent agent ${owner.parent_id} credited with SF_ADMIN_COMM: ${parentAgentMargin}`);
                if (smsKey && parentProfile?.phone_number) {
                  const msg = `Commission Alert: You earned GHS ${parentAgentMargin.toFixed(2)} from your sub-agent ${owner.full_name || ''}'s ${sizeGb2}GB ${networkName2} storefront sale.`;
                  await sendSms(smsKey, parentProfile.phone_number, msg);
                }
              } else if (parentCreditError && !parentCreditError.message?.includes("duplicate") && !parentCreditError.message?.includes("already")) {
                console.error("Failed to credit parent agent commission:", parentCreditError);
              }
            } else {
              console.log(`Parent agent commission already credited: ${existingParentComm.id}`);
            }
          }

          // Credit grandparent admin commission (SF_GP_COMM_)
          if (grandparentMargin > 0) {
            const gpCommRef = `SF_GP_COMM_${order.id}`;
            const { data: existingGpComm } = await supabase
              .from("transactions")
              .select("id")
              .eq("user_id", grandparentId)
              .eq("type", "credit")
              .or(`reference.eq.${gpCommRef},reference.ilike.SF_GP_COMM_%${order.id}%`)
              .maybeSingle();

            if (!existingGpComm) {
              const { data: gpCreditResult, error: gpCreditError } = await creditStorefrontCommission(
                supabase,
                grandparentId,
                grandparentMargin,
                gpCommRef,
              );
              if (!gpCreditError && !gpCreditResult?.already_processed) {
                console.log(`Grandparent admin ${grandparentId} credited with SF_GP_COMM: ${grandparentMargin}`);
                if (smsKey && grandparentProfile?.phone_number) {
                  const msg = `Commission Alert: You earned GHS ${grandparentMargin.toFixed(2)} from sub-agent ${owner.full_name || ''}'s ${sizeGb2}GB ${networkName2} storefront sale.`;
                  await sendSms(smsKey, grandparentProfile.phone_number, msg);
                }
              } else if (gpCreditError && !gpCreditError.message?.includes("duplicate") && !gpCreditError.message?.includes("already")) {
                console.error("Failed to credit grandparent admin commission:", gpCreditError);
              }
            } else {
              console.log(`Grandparent admin commission already credited: ${existingGpComm.id}`);
            }
          }
        }
      } else {
        // ============================================================
        // REGULAR AGENT CASE: Agent -> Admin
        // Agent gets SF_COMM_, Admin gets SF_ADMIN_COMM_
        // ============================================================
        if (parentProfile?.pricing_tier) {
          const agentTier = owner.pricing_tier || 'subscriber';
          
          const { data: agentPricing } = await supabase
            .from("agent_pricing")
            .select("agent_price")
            .eq("admin_id", owner.parent_id)
            .eq("plan_id", planId)
            .eq("pricing_tier", agentTier)
            .maybeSingle();
          
          let agentCostToAdmin = agentPricing?.agent_price || 0;
          if (!agentPricing) {
            const { data: legacyPricing } = await supabase
              .from("agent_pricing")
              .select("agent_price")
              .eq("admin_id", owner.parent_id)
              .eq("plan_id", planId)
              .order("created_at", { ascending: false })
              .limit(1)
              .maybeSingle();
            agentCostToAdmin = legacyPricing?.agent_price || 0;
          }
          
          const { data: adminTierPricing } = await supabase
            .from("data_plan_tier_pricing")
            .select("price")
            .eq("plan_id", planId)
            .eq("pricing_tier", parentProfile.pricing_tier)
            .maybeSingle();
          
          const adminCostToSuperAdmin = adminTierPricing?.price || 0;
          const adminCommission = Math.max(0, agentCostToAdmin - adminCostToSuperAdmin);
          console.log(`Admin commission calc: agent cost (${agentTier}) ${agentCostToAdmin} - admin cost ${adminCostToSuperAdmin} = ${adminCommission}`);
          
          if (adminCommission > 0) {
            const adminCommRef = `SF_ADMIN_COMM_${order.id}`;
            
            const { data: existingAdminComm } = await supabase
              .from("transactions")
              .select("id")
              .eq("user_id", owner.parent_id)
              .eq("type", "credit")
              .or(`reference.eq.${adminCommRef},reference.ilike.SF_ADMIN_COMM_%${order.id}%,reference.ilike.SF_ADMIN_COMM_%${order.payment_reference}%`)
              .maybeSingle();

            if (existingAdminComm) {
              console.log(`Admin commission already credited: ${existingAdminComm.id}`);
            } else {
              const { data: adminCreditResult, error: adminCreditError } = await creditStorefrontCommission(
                supabase,
                owner.parent_id,
                adminCommission,
                adminCommRef,
              );

              if (adminCreditError) {
                if (adminCreditError.message?.includes("duplicate") || adminCreditError.message?.includes("already")) {
                  console.log("Admin commission already credited (RPC idempotency)");
                } else {
                  console.error("Failed to credit admin commission:", adminCreditError);
                }
              } else if (adminCreditResult?.already_processed) {
                console.log("Admin commission already credited (RPC returned already_processed)");
              } else {
                console.log(`Admin ${owner.parent_id} credited with commission: ${adminCommission}`);
                
                if (smsKey && parentProfile.phone_number) {
                  const adminMsg = `Commission Alert: You earned GHS ${adminCommission.toFixed(2)} from ${owner.full_name || 'agent'}'s ${sizeGb2}GB ${networkName2} sale.`;
                  await sendSms(smsKey, parentProfile.phone_number, adminMsg);
                }
              }
            }
          }
        }
      }
    }
  }

  // Credit PARENT commission for AFA orders (sub-agent -> parent agent -> grandparent admin)
  if (!isAdmin && owner?.parent_id && (order.order_type === "afa_registration" || order.order_type === "afa")) {
    const { data: afaParentProfile } = await supabase
      .from("profiles")
      .select("pricing_tier, phone_number, full_name, role, parent_id")
      .eq("id", owner.parent_id)
      .maybeSingle();
    
    const isAfaSubAgent = afaParentProfile?.role === 'agent';
    
    // Get all AFA tier pricing
    const { data: afaTierPricing } = await supabase
      .from("afa_tier_pricing")
      .select("price, pricing_tier")
      .eq("is_active", true);
    
    if (isAfaSubAgent && afaParentProfile?.parent_id) {
      const gpId = afaParentProfile.parent_id;
      
      const { data: parentAfaP } = await supabase
        .from("agent_afa_pricing").select("price")
        .eq("agent_id", owner.parent_id).eq("is_active", true).maybeSingle();
      let parentCost = parentAfaP?.price || afaTierPricing?.find((t: any) => t.pricing_tier === (afaParentProfile.pricing_tier || 'subscriber'))?.price || 20;
      
      const { data: subAfaP } = await supabase
        .from("agent_afa_pricing").select("price")
        .eq("agent_id", agentId).eq("is_active", true).maybeSingle();
      let subCost = subAfaP?.price || afaTierPricing?.find((t: any) => t.pricing_tier === (owner.pricing_tier || 'subscriber'))?.price || 20;
      
      const parentMargin = Math.max(0, subCost - parentCost);
      if (parentMargin > 0) {
        const pRef = `SF_ADMIN_COMM_AFA_${order.id}`;
        const { data: epComm } = await supabase.from("transactions").select("id")
          .eq("user_id", owner.parent_id).eq("type", "credit")
          .or(`reference.eq.${pRef},reference.ilike.SF_ADMIN_COMM_AFA_%${order.id}%`).maybeSingle();
        if (!epComm) {
          const { error: pErr } = await creditStorefrontCommission(supabase, owner.parent_id, parentMargin, pRef);
          if (!pErr || pErr.message?.includes("duplicate")) {
            console.log(`Parent agent ${owner.parent_id} credited AFA: ${parentMargin}`);
            if (smsKey && afaParentProfile.phone_number) {
              await sendSms(smsKey, afaParentProfile.phone_number, `Commission Alert: You earned GHS ${parentMargin.toFixed(2)} from sub-agent's AFA Registration sale.`);
            }
          }
        }
      }
      
      const { data: gpProf } = await supabase.from("profiles").select("pricing_tier, phone_number").eq("id", gpId).maybeSingle();
      const gpCost = afaTierPricing?.find((t: any) => t.pricing_tier === (gpProf?.pricing_tier || 'customer'))?.price || 20;
      const gpMargin = Math.max(0, parentCost - gpCost);
      if (gpMargin > 0) {
        const gRef = `SF_GP_COMM_AFA_${order.id}`;
        const { data: egComm } = await supabase.from("transactions").select("id")
          .eq("user_id", gpId).eq("type", "credit")
          .or(`reference.eq.${gRef},reference.ilike.SF_GP_COMM_AFA_%${order.id}%`).maybeSingle();
        if (!egComm) {
          const { error: gErr } = await creditStorefrontCommission(supabase, gpId, gpMargin, gRef);
          if (!gErr || gErr.message?.includes("duplicate")) {
            console.log(`Grandparent ${gpId} credited AFA: ${gpMargin}`);
            if (smsKey && gpProf?.phone_number) {
              await sendSms(smsKey, gpProf.phone_number, `Commission Alert: You earned GHS ${gpMargin.toFixed(2)} from sub-agent's AFA Registration sale.`);
            }
          }
        }
      }
    } else if (!isAfaSubAgent && afaParentProfile?.pricing_tier) {
      // Regular agent -> admin AFA commission
      const { data: agAfaP } = await supabase.from("agent_afa_pricing").select("price").eq("agent_id", agentId).eq("is_active", true).maybeSingle();
      let agCost = agAfaP?.price || afaTierPricing?.find((t: any) => t.pricing_tier === (owner.pricing_tier || 'subscriber'))?.price || 0;
      const adCost = afaTierPricing?.find((t: any) => t.pricing_tier === afaParentProfile.pricing_tier)?.price || 0;
      const adMargin = Math.max(0, agCost - adCost);
      if (adMargin > 0) {
        const aRef = `SF_ADMIN_COMM_AFA_${order.id}`;
        const { data: eaComm } = await supabase.from("transactions").select("id")
          .eq("user_id", owner.parent_id).eq("type", "credit")
          .or(`reference.eq.${aRef},reference.ilike.SF_ADMIN_COMM_AFA_%${order.id}%`).maybeSingle();
        if (!eaComm) {
          const { error: aErr } = await creditStorefrontCommission(supabase, owner.parent_id, adMargin, aRef);
          if (!aErr || aErr.message?.includes("duplicate")) {
            console.log(`Admin ${owner.parent_id} credited AFA: ${adMargin}`);
            if (smsKey && afaParentProfile.phone_number) {
              await sendSms(smsKey, afaParentProfile.phone_number, `Commission Alert: You earned GHS ${adMargin.toFixed(2)} from ${owner.full_name || 'agent'}'s AFA Registration sale.`);
            }
          }
        }
      }
    }
  }

  // Determine final status:
  // - For data_bundle orders, set 'paid' (NOT 'completed') because the order still needs
  //   fulfillment via external-api-cron. The cron will set it to 'completed' after delivery.
  // - For AFA orders, set 'completed' since they don't go through external API fulfillment.
  const isDataBundle = order.order_type === "data_bundle";
  const finalStatus = isDataBundle
    ? (commissionCredited ? "paid" : "processing")
    : (commissionCredited ? "completed" : "processing");

  await supabase
    .from("storefront_orders")
    .update({
      status: finalStatus,
      payment_status: "completed",
      moolre_transaction_id: statusData.data?.transactionid || order.moolre_transaction_id,
      commission_credited: commissionCredited,
      commission_error: commissionError,
    })
    .eq("id", order.id);

  // Send SMS notifications
  if (smsKey) {
    const productName = Array.isArray(rawProductDetails) 
      ? rawProductDetails[0]?.name || `${productDetails.sizeGb || productDetails.size_gb}GB`
      : productDetails.name || `${productDetails.sizeGb || productDetails.size_gb}GB`;
    
    const customerPhone = order.customer_phone;
    const customerMessage =
      order.order_type === "data_bundle"
        ? `Your ${productName} data order has been confirmed! Order #${order.id.slice(0, 8)}. Your bundle will be delivered shortly. Thank you!`
        : `Your AFA Registration has been confirmed! Order #${order.id.slice(0, 8)}. Your card will be processed shortly. Thank you!`;

    await sendSms(smsKey, customerPhone, customerMessage);

    if (owner?.phone_number && commission > 0) {
      const { data: wallet } = await supabase
        .from("wallets")
        .select("commission_balance")
        .eq("user_id", agentId)
        .single();

      const ownerMessage = `Commission Alert: You've earned GHC${commission.toFixed(2)} from storefront order #${order.id.slice(0, 8)}. New commission balance: GHC${wallet?.commission_balance?.toFixed(2) || "0.00"}. Share more, earn more!`;

      await sendSms(smsKey, owner.phone_number, ownerMessage);
    }
  }

  console.log(`Order ${order.id} processed successfully`);
}

// ============================================================
// Commission + SMS only processor (no fulfillment transaction creation)
// Used when a fulfillment transaction already exists but commission wasn't credited
// ============================================================
async function processCommissionAndSmsOnly(
  supabase: any,
  order: any,
  smsKey: string | undefined
) {
  const rawProductDetails = order.product_details as any;
  const productDetails = Array.isArray(rawProductDetails) 
    ? rawProductDetails[0]?.details || rawProductDetails[0] || {} 
    : rawProductDetails || {};
  
  const agentId = order.agent_id;
  let commissionCredited = false;
  let commissionNewlyCredited = false; // Track if WE credited it (vs already existed)
  let commissionError: string | null = null;

  const { data: owner } = await supabase
    .from("profiles")
    .select("phone_number, pricing_tier, full_name, business_name, role, parent_id")
    .eq("id", agentId)
    .single();

  let commission = 0;
  const isAdmin = owner?.role === 'admin';
  const isAdminStorefront = owner?.role === 'admin' || owner?.role === 'super_admin';

  if (order.order_type === "data_bundle") {
    const planId = productDetails.planId || productDetails.plan_id || 
      (Array.isArray(rawProductDetails) && rawProductDetails[0]?.details?.planId);
    const paidPrice = order.amount;
    const networkName = productDetails.networkName || productDetails.network_name || '';

    if (planId) {
      const { data: planRow } = await supabase
        .from("data_plans")
        .select("base_price")
        .eq("id", planId)
        .maybeSingle();

      const resolved = await resolveStorefrontDataBundleCommission(supabase, {
        agentId,
        planId,
        paidPrice,
        networkName,
        owner,
        planBasePrice: planRow?.base_price,
      });
      commission = resolved.commission;
      console.log(
        `[comm+sms] Order ${order.id}: paid=${paidPrice}, commission=${commission}`,
      );
    }

    commission = await fallbackStorefrontCommissionFromFulfillment(
      supabase,
      order,
      commission,
    );
  } else if (order.order_type === "afa_registration" || order.order_type === "afa") {
    const paidPrice = order.amount;
    if (isAdmin && owner?.pricing_tier) {
      const { data: tierAfaPricing } = await supabase
        .from("afa_tier_pricing").select("price")
        .eq("pricing_tier", owner.pricing_tier).single();
      if (tierAfaPricing) commission = paidPrice - tierAfaPricing.price;
    } else {
      const { data: agentAfaPricing } = await supabase
        .from("agent_afa_pricing").select("price")
        .eq("agent_id", agentId).single();
      if (agentAfaPricing) commission = paidPrice - agentAfaPricing.price;
    }
  }

  // Create AFA order record if this is an AFA order (commission+SMS only path)
  if (order.order_type === "afa_registration" || order.order_type === "afa") {
    const rawPD = order.product_details as any;
    const pd = Array.isArray(rawPD) ? rawPD[0]?.details || rawPD[0] || {} : rawPD || {};
    const cardId = pd.cardId || pd.card_id || 'PENDING';
    const cardType = pd.cardType || pd.card_type || 'Unknown';
    const region = pd.region || 'Unknown';
    const occupation = pd.occupation || 'Unknown';
    const customerName = pd.customerName || pd.customer_name || order.customer_name || 'Unknown';
    const customerPhone = pd.customerPhone || pd.customer_phone || order.customer_phone;

    const { data: existingAfaOrder } = await supabase
      .from('afa_orders')
      .select('id')
      .eq('card_id', cardId)
      .eq('agent_id', agentId)
      .maybeSingle();

    if (!existingAfaOrder) {
      // Resolve admin_id: admin sees own orders, regular agent -> parent admin, sub-agent -> grandparent admin
      let resolvedAdminId: string | null = null;
      if (isAdminStorefront) {
        resolvedAdminId = agentId;
      } else if (owner?.parent_id) {
        const { data: parentCheck } = await supabase
          .from('profiles')
          .select('role, parent_id')
          .eq('id', owner.parent_id)
          .maybeSingle();
        if (parentCheck?.role === 'agent' && parentCheck?.parent_id) {
          resolvedAdminId = parentCheck.parent_id;
        } else {
          resolvedAdminId = owner.parent_id;
        }
      }

      const { error: afaInsertError } = await supabase.from('afa_orders').insert({
        agent_id: agentId,
        admin_id: resolvedAdminId,
        customer_name: customerName,
        customer_phone: customerPhone,
        card_id: cardId,
        card_type: cardType,
        region: region,
        occupation: occupation,
        amount: order.amount,
        commission_earned: commission > 0 ? commission : 0,
        status: 'pending',
        source: 'storefront',
      });
      if (afaInsertError) {
        console.error(`Failed to create afa_orders record (comm+sms path) for order ${order.id}:`, afaInsertError);
      } else {
        console.log(`AFA order record created (comm+sms path) for storefront order ${order.id}`);
      }
    }
  }

  // Credit commission (with idempotency)
  if (commission > 0) {
    const commissionRef = `SF_COMM_${order.id}`;
    const { data: existingCommission } = await supabase
      .from("transactions").select("id")
      .eq("user_id", agentId).eq("type", "credit").eq("source", "storefront")
      .or(`reference.eq.${commissionRef},reference.ilike.SF_COMM_%${order.id}%`)
      .maybeSingle();

    if (existingCommission) {
      console.log(`Commission already credited for order ${order.id}, skipping SMS`);
      commissionCredited = true;
      // Do NOT set commissionNewlyCredited — SMS was already sent by webhook
    } else {
      const { error: creditError, data: creditResult } = await creditStorefrontCommission(
        supabase,
        agentId,
        commission,
        commissionRef,
      );
      if (creditError) {
        if (creditError.message?.includes("duplicate") || creditError.message?.includes("already")) {
          commissionCredited = true;
        } else {
          commissionError = creditError.message;
        }
      } else {
        commissionCredited = true;
        commissionNewlyCredited = true;
      }
    }
  } else {
    commissionCredited = true;
  }

  // Credit PARENT commission (admin margin on agent sales)
  // This mirrors the logic in the main processing path
  if (!isAdmin && owner?.parent_id && order.order_type === "data_bundle") {
    const planId = productDetails.planId || productDetails.plan_id || 
      (Array.isArray(rawProductDetails) && rawProductDetails[0]?.details?.planId);
    const sizeGb2 = productDetails.sizeGb || productDetails.size_gb || 'data';
    const networkName2 = productDetails.networkName || productDetails.network_name || '';
    
    if (planId) {
      const { data: parentProfile } = await supabase
        .from("profiles")
        .select("pricing_tier, phone_number, full_name, role, parent_id")
        .eq("id", owner.parent_id)
        .maybeSingle();
      
      const isSubAgent = parentProfile?.role === 'agent';
      
      if (isSubAgent) {
        // SUB-AGENT CASE: 3-level hierarchy
        const grandparentId = parentProfile?.parent_id;
        
        if (grandparentId) {
          const { data: grandparentProfile } = await supabase
            .from("profiles")
            .select("pricing_tier, phone_number, full_name")
            .eq("id", grandparentId)
            .maybeSingle();
          
          if (grandparentProfile?.pricing_tier) {
            const parentAgentTier = parentProfile.pricing_tier || 'subscriber';
            const { data: parentAgentPricing } = await supabase
              .from("agent_pricing").select("agent_price")
              .eq("admin_id", grandparentId).eq("plan_id", planId)
              .eq("pricing_tier", parentAgentTier).maybeSingle();
            
            let parentAgentCost = parentAgentPricing?.agent_price || 0;
            if (!parentAgentPricing) {
              const { data: legacyParentPricing } = await supabase
                .from("agent_pricing").select("agent_price")
                .eq("admin_id", grandparentId).eq("plan_id", planId)
                .order("created_at", { ascending: false }).limit(1).maybeSingle();
              parentAgentCost = legacyParentPricing?.agent_price || 0;
            }
            
            const agentTier = owner.pricing_tier || 'subscriber';
            const { data: agentPricingData } = await supabase
              .from("agent_pricing").select("agent_price")
              .eq("admin_id", owner.parent_id).eq("plan_id", planId)
              .eq("pricing_tier", agentTier).maybeSingle();
            
            let agentCostToParent = agentPricingData?.agent_price || 0;
            if (!agentPricingData) {
              const { data: legacyAgentPricing } = await supabase
                .from("agent_pricing").select("agent_price")
                .eq("admin_id", owner.parent_id).eq("plan_id", planId)
                .order("created_at", { ascending: false }).limit(1).maybeSingle();
              agentCostToParent = legacyAgentPricing?.agent_price || 0;
            }
            
            const parentAgentMargin = Math.max(0, agentCostToParent - parentAgentCost);
            
            const { data: gpTierPricing } = await supabase
              .from("data_plan_tier_pricing").select("price")
              .eq("plan_id", planId).eq("pricing_tier", grandparentProfile.pricing_tier).maybeSingle();
            
            const grandparentCost = gpTierPricing?.price || 0;
            const grandparentMargin = Math.max(0, parentAgentCost - grandparentCost);
            
            console.log(`[Recovery] Sub-agent margins: parent=${parentAgentMargin}, grandparent=${grandparentMargin}`);
            
            // Credit parent agent commission (SF_ADMIN_COMM_)
            if (parentAgentMargin > 0) {
              const parentCommRef = `SF_ADMIN_COMM_${order.id}`;
              const { data: existingParentComm } = await supabase
                .from("transactions").select("id")
                .eq("user_id", owner.parent_id).eq("type", "credit")
                .or(`reference.eq.${parentCommRef},reference.ilike.SF_ADMIN_COMM_%${order.id}%`)
                .maybeSingle();
              
              if (!existingParentComm) {
                const { error: parentCreditError } = await creditStorefrontCommission(
                  supabase,
                  owner.parent_id,
                  parentAgentMargin,
                  parentCommRef,
                );
                if (parentCreditError && !parentCreditError.message?.includes("duplicate")) {
                  console.error("[Recovery] Failed parent agent commission:", parentCreditError);
                } else {
                  console.log(`[Recovery] Parent agent ${owner.parent_id} credited: ${parentAgentMargin}`);
                  if (smsKey && parentProfile.phone_number) {
                    const msg = `Commission Alert: You earned GHS ${parentAgentMargin.toFixed(2)} from ${owner.full_name || 'sub-agent'}'s ${sizeGb2}GB ${networkName2} sale.`;
                    await sendSms(smsKey, parentProfile.phone_number, msg);
                  }
                }
              }
            }
            
            // Credit grandparent admin commission (SF_GP_COMM_)
            if (grandparentMargin > 0) {
              const gpCommRef = `SF_GP_COMM_${order.id}`;
              const { data: existingGpComm } = await supabase
                .from("transactions").select("id")
                .eq("user_id", grandparentId).eq("type", "credit")
                .or(`reference.eq.${gpCommRef},reference.ilike.SF_GP_COMM_%${order.id}%`)
                .maybeSingle();
              
              if (!existingGpComm) {
                const { error: gpCreditError } = await creditStorefrontCommission(
                  supabase,
                  grandparentId,
                  grandparentMargin,
                  gpCommRef,
                );
                if (gpCreditError && !gpCreditError.message?.includes("duplicate")) {
                  console.error("[Recovery] Failed grandparent commission:", gpCreditError);
                } else {
                  console.log(`[Recovery] Grandparent ${grandparentId} credited: ${grandparentMargin}`);
                  if (smsKey && grandparentProfile.phone_number) {
                    const msg = `Commission Alert: You earned GHS ${grandparentMargin.toFixed(2)} from ${parentProfile.full_name || 'agent'}'s network sale (${sizeGb2}GB ${networkName2}).`;
                    await sendSms(smsKey, grandparentProfile.phone_number, msg);
                  }
                }
              }
            }
          }
        }
      } else {
        // REGULAR AGENT CASE: Agent -> Admin
        if (parentProfile?.pricing_tier) {
          const agentTier = owner.pricing_tier || 'subscriber';
          const { data: agentPricing } = await supabase
            .from("agent_pricing").select("agent_price")
            .eq("admin_id", owner.parent_id).eq("plan_id", planId)
            .eq("pricing_tier", agentTier).maybeSingle();
          
          let agentCostToAdmin = agentPricing?.agent_price || 0;
          if (!agentPricing) {
            const { data: legacyPricing } = await supabase
              .from("agent_pricing").select("agent_price")
              .eq("admin_id", owner.parent_id).eq("plan_id", planId)
              .order("created_at", { ascending: false }).limit(1).maybeSingle();
            agentCostToAdmin = legacyPricing?.agent_price || 0;
          }
          
          const { data: adminTierPricing } = await supabase
            .from("data_plan_tier_pricing").select("price")
            .eq("plan_id", planId).eq("pricing_tier", parentProfile.pricing_tier).maybeSingle();
          
          const adminCostToSuperAdmin = adminTierPricing?.price || 0;
          const adminCommission = Math.max(0, agentCostToAdmin - adminCostToSuperAdmin);
          console.log(`[Recovery] Admin commission: agent cost ${agentCostToAdmin} - admin cost ${adminCostToSuperAdmin} = ${adminCommission}`);
          
          if (adminCommission > 0) {
            const adminCommRef = `SF_ADMIN_COMM_${order.id}`;
            const { data: existingAdminComm } = await supabase
              .from("transactions").select("id")
              .eq("user_id", owner.parent_id).eq("type", "credit")
              .or(`reference.eq.${adminCommRef},reference.ilike.SF_ADMIN_COMM_%${order.id}%`)
              .maybeSingle();
            
            if (!existingAdminComm) {
              const { error: adminCreditError } = await creditStorefrontCommission(
                supabase,
                owner.parent_id,
                adminCommission,
                adminCommRef,
              );
              if (adminCreditError && !adminCreditError.message?.includes("duplicate")) {
                console.error("[Recovery] Failed admin commission:", adminCreditError);
              } else {
                console.log(`[Recovery] Admin ${owner.parent_id} credited: ${adminCommission}`);
                if (smsKey && parentProfile.phone_number) {
                  const adminMsg = `Commission Alert: You earned GHS ${adminCommission.toFixed(2)} from ${owner.full_name || 'agent'}'s ${sizeGb2}GB ${networkName2} sale.`;
                  await sendSms(smsKey, parentProfile.phone_number, adminMsg);
                }
              }
            }
          }
        }
      }
    }
  }

  // Credit PARENT commission for AFA orders in recovery path
  if (!isAdmin && owner?.parent_id && (order.order_type === "afa_registration" || order.order_type === "afa")) {
    const { data: afaParProf } = await supabase.from("profiles").select("pricing_tier, phone_number, full_name, role, parent_id").eq("id", owner.parent_id).maybeSingle();
    const { data: afaTiers } = await supabase.from("afa_tier_pricing").select("price, pricing_tier").eq("is_active", true);
    const isAfaSub = afaParProf?.role === 'agent';
    
    if (isAfaSub && afaParProf?.parent_id) {
      const gpId = afaParProf.parent_id;
      const { data: pAfaP } = await supabase.from("agent_afa_pricing").select("price").eq("agent_id", owner.parent_id).eq("is_active", true).maybeSingle();
      const pCost = pAfaP?.price || afaTiers?.find((t: any) => t.pricing_tier === (afaParProf.pricing_tier || 'subscriber'))?.price || 20;
      const { data: sAfaP } = await supabase.from("agent_afa_pricing").select("price").eq("agent_id", agentId).eq("is_active", true).maybeSingle();
      const sCost = sAfaP?.price || afaTiers?.find((t: any) => t.pricing_tier === (owner.pricing_tier || 'subscriber'))?.price || 20;
      const pMarg = Math.max(0, sCost - pCost);
      if (pMarg > 0) {
        const pR = `SF_ADMIN_COMM_AFA_${order.id}`;
        const { data: ep } = await supabase.from("transactions").select("id").eq("user_id", owner.parent_id).eq("type", "credit").or(`reference.eq.${pR},reference.ilike.SF_ADMIN_COMM_AFA_%${order.id}%`).maybeSingle();
        if (!ep) { await creditStorefrontCommission(supabase, owner.parent_id, pMarg, pR); console.log(`[Recovery] Parent AFA comm: ${pMarg}`); }
      }
      const { data: gpPr } = await supabase.from("profiles").select("pricing_tier, phone_number").eq("id", gpId).maybeSingle();
      const gCost = afaTiers?.find((t: any) => t.pricing_tier === (gpPr?.pricing_tier || 'customer'))?.price || 20;
      const gMarg = Math.max(0, pCost - gCost);
      if (gMarg > 0) {
        const gR = `SF_GP_COMM_AFA_${order.id}`;
        const { data: eg } = await supabase.from("transactions").select("id").eq("user_id", gpId).eq("type", "credit").or(`reference.eq.${gR},reference.ilike.SF_GP_COMM_AFA_%${order.id}%`).maybeSingle();
        if (!eg) { await creditStorefrontCommission(supabase, gpId, gMarg, gR); console.log(`[Recovery] GP AFA comm: ${gMarg}`); }
      }
    } else if (!isAfaSub && afaParProf?.pricing_tier) {
      const { data: agAfaP } = await supabase.from("agent_afa_pricing").select("price").eq("agent_id", agentId).eq("is_active", true).maybeSingle();
      const agC = agAfaP?.price || afaTiers?.find((t: any) => t.pricing_tier === (owner.pricing_tier || 'subscriber'))?.price || 0;
      const adC = afaTiers?.find((t: any) => t.pricing_tier === afaParProf.pricing_tier)?.price || 0;
      const adM = Math.max(0, agC - adC);
      if (adM > 0) {
        const aR = `SF_ADMIN_COMM_AFA_${order.id}`;
        const { data: ea } = await supabase.from("transactions").select("id").eq("user_id", owner.parent_id).eq("type", "credit").or(`reference.eq.${aR},reference.ilike.SF_ADMIN_COMM_AFA_%${order.id}%`).maybeSingle();
        if (!ea) { await creditStorefrontCommission(supabase, owner.parent_id, adM, aR); console.log(`[Recovery] Admin AFA comm: ${adM}`); }
      }
    }
  }

  // Update order — also update status to 'paid' so it's no longer stuck on 'processing'
  const isDataBundle = order.order_type === "data_bundle";
  const finalStatus = isDataBundle
    ? (commissionCredited ? "paid" : "processing")
    : (commissionCredited ? "completed" : "processing");

  await supabase.from("storefront_orders").update({
    status: finalStatus,
    commission_credited: commissionCredited,
    commission_error: commissionError,
  }).eq("id", order.id);

  // Only send SMS if commission was NEWLY credited by this recovery run
  // If it was already credited by the webhook, SMS was already sent there
  if (smsKey && commission > 0 && commissionNewlyCredited && owner?.phone_number) {
    const { data: wallet } = await supabase
      .from("wallets").select("commission_balance").eq("user_id", agentId).single();
    const ownerMessage = `Commission Alert: You've earned GHC${commission.toFixed(2)} from storefront order #${order.id.slice(0, 8)}. New commission balance: GHC${wallet?.commission_balance?.toFixed(2) || "0.00"}. Share more, earn more!`;
    await sendSms(smsKey, owner.phone_number, ownerMessage);
  }

  console.log(`Commission/SMS processed for order ${order.id} (commission: ${commission})`);
}
