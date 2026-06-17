import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { verifyAuthenticatedUser, authFailureResponse } from "../_shared/jwt-auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

const MOOLRE_API_URL = "https://api.moolre.com/open/transact/";

function parseSettingString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (value == null) return "";
  return String(value).trim();
}

function parseCreditWalletResult(raw: unknown): {
  success: boolean;
  already_processed?: boolean;
  error?: string;
} {
  const data = typeof raw === "string" ? JSON.parse(raw) : raw;
  if (!data || data.success === false) {
    return { success: false, error: (data as { error?: string })?.error || "Wallet credit failed" };
  }
  return { success: true, already_processed: !!(data as { already_processed?: boolean }).already_processed };
}

async function getPaymentGateway(supabase: ReturnType<typeof createClient>): Promise<"paystack" | "moolre"> {
  const { data } = await supabase
    .from("platform_settings")
    .select("value")
    .eq("key", "storefront_payment_gateway")
    .maybeSingle();
  const gateway = parseSettingString(data?.value).toLowerCase();
  return gateway === "paystack" ? "paystack" : "moolre";
}

function getMoolreCredentials() {
  return {
    apiUser: Deno.env.get("MOOLRE_API_USER"),
    pubKey: Deno.env.get("MOOLRE_PUB_KEY"),
    apiKey: Deno.env.get("MOOLRE_API_KEY"),
    accountNumber: Deno.env.get("MOOLRE_ACCOUNT_NUMBER"),
  };
}

function assertMoolreConfigured(creds: ReturnType<typeof getMoolreCredentials>) {
  if (!creds.apiUser || !creds.apiKey || !creds.pubKey || !creds.accountNumber) {
    console.error("Missing Moolre API credentials");
    throw new Error("Moolre payment gateway is not configured. Please contact support.");
  }
}

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const moolre = getMoolreCredentials();

    const { action, phone, amount, fee, userId, externalRef, channel, otp } = await req.json();
    console.log(`Moolre action: ${action}, phone: ${phone}, amount: ${amount}, userId: ${userId}, channel: ${channel}`);

    // Paystack OTP submission for mobile money charges (e.g. MTN Ghana)
    if (action === "paystack_submit_otp") {
      const PAYSTACK_SECRET_KEY = Deno.env.get("PAYSTACK_SECRET_KEY");
      if (!PAYSTACK_SECRET_KEY) {
        return new Response(
          JSON.stringify({ success: false, message: "Paystack not configured" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
      if (!otp || !externalRef || !userId) {
        return new Response(
          JSON.stringify({ success: false, message: "otp, externalRef, and userId are required" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const authResult = await verifyAuthenticatedUser(
        req,
        SUPABASE_URL,
        SUPABASE_ANON_KEY,
        userId,
      );
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders);
      }

      const { data: pendingTx } = await supabase
        .from("transactions")
        .select("user_id, status")
        .or(`reference.eq.${externalRef},idempotency_key.eq.${externalRef}`)
        .eq("user_id", userId)
        .maybeSingle();

      if (!pendingTx) {
        return new Response(
          JSON.stringify({ success: false, message: "Payment session not found" }),
          { status: 404, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const otpRes = await fetch("https://api.paystack.co/charge/submit_otp", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
        },
        body: JSON.stringify({ otp: String(otp).trim(), reference: externalRef }),
      });
      const otpData = await otpRes.json();
      console.log("Paystack submit_otp response:", JSON.stringify(otpData));
      return new Response(
        JSON.stringify({
          success: !!otpData.status,
          message: otpData.message || "OTP submitted",
          paystackStatus: otpData.data?.status,
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } },
      );
    }

    const normalizePhone = (value: string) => value.replace(/[^0-9]/g, "");
    
    // PAYMENT endpoint channel mapping: MTN=13, Telecel=6, AirtelTigo=7
    const detectPaymentChannel = (value: string) => {
      const cleaned = normalizePhone(value);
      const local = cleaned.startsWith("233") ? `0${cleaned.slice(3)}` : cleaned;
      const prefix = local.slice(0, 3);
      const map: Record<string, number> = {
        "024": 13, // MTN
        "054": 13, // MTN
        "055": 13, // MTN
        "053": 13, // MTN
        "025": 13, // MTN
        "059": 13, // MTN
        "020": 6,  // Telecel/Voda
        "050": 6,  // Telecel/Voda
        "027": 7,  // AirtelTigo
        "026": 7,  // AirtelTigo
        "056": 7,  // AirtelTigo
        "057": 7,  // AirtelTigo
      };
      return map[prefix] ?? 13; // Default to MTN
    };
    
    // TRANSFER endpoint channel mapping per Moolre docs: 1=MTN, 6=Voda, 7=A-Tigo
    const detectTransferChannel = (value: string) => {
      const cleaned = normalizePhone(value);
      const local = cleaned.startsWith("233") ? `0${cleaned.slice(3)}` : cleaned;
      const prefix = local.slice(0, 3);
      const map: Record<string, number> = {
        "024": 1, // MTN
        "054": 1, // MTN
        "055": 1, // MTN
        "053": 1, // MTN
        "025": 1, // MTN
        "059": 1, // MTN
        "020": 6, // Telecel/Voda
        "050": 6, // Telecel/Voda
        "027": 7, // AirtelTigo
        "026": 7, // AirtelTigo
        "056": 7, // AirtelTigo
        "057": 7, // AirtelTigo
      };
      return map[prefix] ?? null;
    };
    
    // VALIDATION endpoint uses same mapping as transfer
    const detectValidationChannel = detectTransferChannel;

    if (action === "collect") {
      const authResult = await verifyAuthenticatedUser(req, SUPABASE_URL, SUPABASE_ANON_KEY, userId);
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders);
      }

      // Initiate collection (receive payment from user)
      const parsedAmount = parseFloat(amount);
      if (!Number.isFinite(parsedAmount) || parsedAmount <= 0) {
        return new Response(
          JSON.stringify({ success: false, message: "Invalid amount" }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      const { data: minTopupSetting } = await supabase
        .from("platform_settings")
        .select("value")
        .eq("key", "minimum_topup_amount")
        .maybeSingle();
      const minTopupRaw = minTopupSetting?.value;
      const minimumTopup =
        typeof minTopupRaw === "number"
          ? minTopupRaw
          : parseFloat(String(minTopupRaw ?? "50")) || 50;

      if (parsedAmount < minimumTopup) {
        return new Response(
          JSON.stringify({
            success: false,
            message: `Minimum top-up amount is GHS ${minimumTopup}`,
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      // Use Instant_ prefix for webhook/cron identification
      const reference = `Instant_${userId}_${Date.now()}`;

      // Gateway routing: read platform setting (default moolre)
      const paymentGateway = await getPaymentGateway(supabase);
      console.log(`Wallet top-up gateway: ${paymentGateway}`);

      if (paymentGateway === "paystack") {
        const PAYSTACK_SECRET_KEY = Deno.env.get("PAYSTACK_SECRET_KEY");
        if (!PAYSTACK_SECRET_KEY) {
          return new Response(
            JSON.stringify({ success: false, message: "Paystack not configured. Please contact support." }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }

        const cleaned = phone.replace(/[^0-9]/g, "");
        const normalized = cleaned.startsWith("233") ? `0${cleaned.slice(3)}` : cleaned;
        const prefix = normalized.slice(0, 3);
        let provider = "mtn";
        if (["020", "050"].includes(prefix)) provider = "vod";
        else if (["027", "026", "056", "057"].includes(prefix)) provider = "tgo";

        const dynamicEmail = `wallet_${normalized}_${Math.random().toString(36).slice(2, 8)}@rexamart.com`;

        const chargeRes = await fetch("https://api.paystack.co/charge", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${PAYSTACK_SECRET_KEY}`,
          },
          body: JSON.stringify({
            email: dynamicEmail,
            amount: Math.round(parseFloat(amount) * 100),
            currency: "GHS",
            reference,
            mobile_money: { phone: normalized, provider },
            metadata: { user_id: userId, top_up: true, payer_phone: normalized },
          }),
        });
        const chargeData = await chargeRes.json();
        console.log("Paystack charge response:", JSON.stringify(chargeData));

        if (!chargeData.status) {
          return new Response(
            JSON.stringify({ success: false, message: chargeData.message || "Paystack charge failed" }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }

        const txDescription = `Wallet top-up via Paystack from ${normalized} - Pending confirmation`;
        const { error: txError } = await supabase.from("transactions").insert({
          user_id: userId,
          amount: amount,
          type: "credit",
          status: "pending",
          reference,
          phone_number: normalized,
          description: txDescription,
        });
        if (txError) console.error("Failed to create transaction:", txError);

        return new Response(
          JSON.stringify({
            success: true,
            message: "Payment prompt sent. Please approve on your phone.",
            reference,
            paystackStatus: chargeData.data?.status,
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      assertMoolreConfigured(moolre);

      // Use provided channel or auto-detect for PAYMENT endpoint (MTN=13)
      const paymentChannelId = channel || detectPaymentChannel(phone);

      const requestBody = {
        type: 1,
        channel: paymentChannelId,
        currency: "GHS",
        payer: phone,
        amount: amount,
        externalref: reference,
        reference: "Wallet Topup",
        accountnumber: moolre.accountNumber,
      };

      console.log("Moolre collect request:", JSON.stringify(requestBody));

      const response = await fetch(`${MOOLRE_API_URL}payment`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-USER": moolre.apiUser!,
          "X-API-PUBKEY": moolre.pubKey!,
        },
        body: JSON.stringify(requestBody),
      });

      const responseText = await response.text();
      console.log("Moolre collect raw response:", responseText);

      let data;
      try {
        data = JSON.parse(responseText);
      } catch (e) {
        console.error("Failed to parse Moolre response as JSON:", responseText);
        throw new Error("Invalid response from payment gateway");
      }

      console.log("Moolre collect parsed response:", data);

      if (data.status === 1 || data.code === "TR099") {
        // Create pending transaction with description
        const txDescription = `Wallet top-up via Moolre from ${phone} - Pending confirmation`
        const { error: txError } = await supabase.from("transactions").insert({
          user_id: userId,
          amount: amount,
          type: "credit",
          status: "pending",
          reference: reference,
          phone_number: phone,
          description: txDescription,
        });

        if (txError) {
          console.error("Failed to create transaction:", txError);
        }

        return new Response(
          JSON.stringify({
            success: true,
            message: "Payment initiated. Please approve on your phone.",
            reference: reference,
            transactionId: data.data?.transactionid,
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      } else {
        return new Response(JSON.stringify({ success: false, message: data.message || "Payment initiation failed" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    if (action === "validate") {
      const authResult = await verifyAuthenticatedUser(req, SUPABASE_URL, SUPABASE_ANON_KEY);
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders);
      }

      assertMoolreConfigured(moolre);

      if (!phone) {
        return new Response(JSON.stringify({ success: false, message: "phone is required" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const cleanedPhone = normalizePhone(phone);
      if (cleanedPhone.length < 10) {
        return new Response(JSON.stringify({ success: false, message: "Invalid phone number" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const channelId = detectValidationChannel(cleanedPhone);
      if (!channelId) {
        return new Response(JSON.stringify({ success: false, message: "Unsupported mobile network" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const requestBody = {
        type: 1,
        receiver: cleanedPhone,
        channel: String(channelId), // Send as string to match Moolre API
        sublistid: "",
        currency: "GHS",
        accountnumber: moolre.accountNumber,
      };

      console.log("Moolre validate request:", JSON.stringify(requestBody));

      const response = await fetch(`${MOOLRE_API_URL}validate`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-USER": moolre.apiUser!,
          "X-API-KEY": moolre.apiKey!,
        },
        body: JSON.stringify(requestBody),
      });

      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (e) {
        console.error("Failed to parse Moolre validate response:", responseText);
        throw new Error("Invalid response from payment gateway");
      }

      if (data.status === 1) {
        return new Response(JSON.stringify({ success: true, name: data.data }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: false, message: data.message || "Receiver Validation failed" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "transfer") {
      const authResult = await verifyAuthenticatedUser(req, SUPABASE_URL, SUPABASE_ANON_KEY, userId);
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders);
      }

      assertMoolreConfigured(moolre);

      if (!phone || amount === null || amount === undefined || !userId) {
        return new Response(JSON.stringify({ success: false, message: "phone, amount, and userId are required" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const transferAmount = Number(amount);
      const feeAmount = Math.max(0, Number(fee ?? 0));

      if (Number.isNaN(transferAmount) || transferAmount <= 0) {
        return new Response(JSON.stringify({ success: false, message: "Invalid transfer amount" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const cleanedPhone = normalizePhone(phone);
      if (cleanedPhone.length < 10) {
        return new Response(JSON.stringify({ success: false, message: "Invalid phone number" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Use TRANSFER channel mapping: MTN=1, Voda=6, AirtelTigo=7
      const channelId = detectTransferChannel(cleanedPhone);
      if (!channelId) {
        return new Response(JSON.stringify({ success: false, message: "Unsupported mobile network" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const reference = externalRef || `WDR_${userId}_${Date.now()}`;
      
      // Fetch user profile for SMS notification
      const { data: userProfile } = await supabase
        .from("profiles")
        .select("full_name, phone_number")
        .eq("id", userId)
        .single();
      
      const userName = userProfile?.full_name?.split(" ")[0] || "User";
      const userPhone = userProfile?.phone_number;
      
      // STEP 1: Lock funds in escrow BEFORE calling Moolre
      console.log("Locking funds in escrow...");
      const { data: escrowResult, error: escrowError } = await supabase.rpc("lock_withdrawal_funds", {
        p_user_id: userId,
        p_amount: transferAmount,
        p_fee: feeAmount,
        p_recipient_phone: cleanedPhone,
        p_external_ref: reference,
      });

      if (escrowError) {
        console.error("Escrow lock failed:", escrowError);
        return new Response(JSON.stringify({ success: false, message: "Failed to lock funds" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (!escrowResult?.success) {
        console.error("Escrow lock rejected:", escrowResult?.error);
        return new Response(JSON.stringify({ success: false, message: escrowResult?.error || "Insufficient balance" }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const escrowId = escrowResult.escrow_id;
      console.log("Funds locked in escrow:", escrowId);

      // STEP 2: Call Moolre transfer API
      const requestBody = {
        type: 1,
        channel: channelId, // Per Moolre docs: 1=MTN, 6=Voda, 7=A-Tigo
        currency: "GHS",
        amount: transferAmount,
        receiver: cleanedPhone,
        sublistid: "", // Optional, for bank transfers
        externalref: reference,
        reference: "Withdrawal", // Optional reference message
        accountnumber: moolre.accountNumber,
      };

      console.log("Moolre transfer request:", JSON.stringify(requestBody));

      const response = await fetch(`${MOOLRE_API_URL}transfer`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-USER": moolre.apiUser!,
          "X-API-KEY": moolre.apiKey!,
        },
        body: JSON.stringify(requestBody),
      });

      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (e) {
        console.error("Failed to parse Moolre transfer response:", responseText);
        // Refund escrow on parse failure
        await supabase.rpc("complete_withdrawal", {
          p_escrow_id: escrowId,
          p_success: false,
          p_moolre_response: { error: "Invalid response from payment gateway" },
        });
        throw new Error("Invalid response from payment gateway");
      }

      console.log("Moolre transfer response status:", data.status, "code:", data.code, "message:", data.message);
      console.log("Moolre transfer full response:", JSON.stringify(data));

      // Helper function to send SMS notification
      const sendSmsNotification = async (phoneNumber: string, message: string) => {
        try {
          const smsResponse = await fetch(`${MOOLRE_API_URL}sms`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "X-API-USER": moolre.apiUser!,
              "X-API-KEY": moolre.apiKey!,
            },
            body: JSON.stringify({
              channel: 1, // SMS channel
              receiver: phoneNumber,
              message: message,
              sender: "REXAMART",
              accountnumber: moolre.accountNumber,
            }),
          });
          const smsResult = await smsResponse.text();
          console.log("SMS notification result:", smsResult);
        } catch (smsError) {
          console.error("Failed to send SMS notification:", smsError);
        }
      };

      // Per Moolre docs: txstatus values: 1=Successful, 0=Pending, 2=Failed, 3=Unknown
      // We should check data.data.txstatus for the actual transaction status
      const txStatus = data.data?.txstatus;
      const apiSuccess = data.status === "1" || data.status === 1;
      
      console.log(`Moolre transfer - API status: ${data.status}, txstatus: ${txStatus}, code: ${data.code}`);

      // Case 1: Immediate success (txstatus = 1 or code = OBGH01)
      if ((apiSuccess && txStatus === 1) || data.code === "OBGH01") {
        // STEP 3: Complete the escrow (mark as successful)
        const { error: completeError } = await supabase.rpc("complete_withdrawal", {
          p_escrow_id: escrowId,
          p_success: true,
          p_moolre_transaction_id: data.data?.transactionid,
          p_moolre_response: data,
        });

        if (completeError) {
          console.error("Failed to complete escrow:", completeError);
        }

        // Send SMS notification for successful withdrawal
        if (userPhone) {
          const smsMessage = `Hi ${userName}, your commission withdrawal of GHS ${transferAmount.toFixed(2)} has been successfully sent to ${cleanedPhone}. Thank you for using Rexamart!`;
          await sendSmsNotification(userPhone, smsMessage);
        }

        return new Response(JSON.stringify({ 
          success: true, 
          message: "Transfer successful", 
          reference,
          transactionId: data.data?.transactionid,
          txstatus: txStatus,
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Case 2: Pending (txstatus = 0) - keep escrow locked for webhook/cron to finalize
      if (apiSuccess && txStatus === 0) {
        console.log("Transfer pending, awaiting confirmation via webhook/cron");
        
        // Update escrow to processing status with response
        await supabase
          .from("withdrawal_escrow")
          .update({ 
            status: "processing",
            moolre_response: data,
            moolre_transaction_id: data.data?.transactionid,
          })
          .eq("id", escrowId);

        return new Response(JSON.stringify({ 
          success: true, 
          message: "Transfer initiated, awaiting confirmation", 
          reference,
          transactionId: data.data?.transactionid,
          txstatus: txStatus,
          pending: true,
        }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Case 3: Definite failure (txstatus = 2 or API failure)
      console.log("Transfer failed, refunding escrow...");
      const { error: refundError } = await supabase.rpc("complete_withdrawal", {
        p_escrow_id: escrowId,
        p_success: false,
        p_moolre_response: data,
      });

      if (refundError) {
        console.error("Failed to refund escrow:", refundError);
      }

      // Send SMS notification for failed withdrawal
      if (userPhone) {
        const smsMessage = `Hi ${userName}, your withdrawal of GHS ${transferAmount.toFixed(2)} could not be completed. Your funds have been returned to your wallet. Please try again.`;
        await sendSmsNotification(userPhone, smsMessage);
      }

      return new Response(JSON.stringify({ 
        success: false, 
        message: data.message || "Transfer failed",
        txstatus: txStatus,
      }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "status") {
      const authResult = await verifyAuthenticatedUser(req, SUPABASE_URL, SUPABASE_ANON_KEY);
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders);
      }

      // SECURITY: Look up the original transaction amount from the database
      // Never trust client-sent amount for crediting
      const { data: pendingTx, error: txLookupError } = await supabase
        .from("transactions")
        .select("amount, user_id")
        .eq("reference", externalRef)
        .eq("status", "pending")
        .maybeSingle();

      if (txLookupError) {
        console.error("Failed to look up pending transaction:", txLookupError);
      }

      // Use the server-stored amount, NOT the client-sent amount
      const verifiedAmount = pendingTx ? Number(pendingTx.amount) : null;
      const verifiedUserId = pendingTx ? pendingTx.user_id : userId;

      if (verifiedUserId && authResult.userId !== verifiedUserId) {
        return new Response(
          JSON.stringify({ success: false, status: "error", message: "Forbidden" }),
          { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      if (!verifiedAmount || verifiedAmount <= 0) {
        console.error(`No valid pending transaction found for ref: ${externalRef}`);
        return new Response(
          JSON.stringify({
            success: false,
            status: "error",
            message: "No pending transaction found for this reference.",
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      // Log if client-sent amount differs from stored amount (potential manipulation attempt)
      if (amount !== undefined && Number(amount) !== verifiedAmount) {
        console.warn(`⚠️ AMOUNT MISMATCH: client sent ${amount}, server has ${verifiedAmount} for ref ${externalRef}. Using server amount.`);
      }

      const paymentGateway = await getPaymentGateway(supabase);
      console.log(`Wallet status check gateway: ${paymentGateway}`);

      if (paymentGateway === "paystack") {
        const PAYSTACK_SECRET_KEY = Deno.env.get("PAYSTACK_SECRET_KEY");
        if (!PAYSTACK_SECRET_KEY) {
          return new Response(
            JSON.stringify({
              success: false,
              status: "error",
              message: "Paystack payment gateway not configured. Please contact support.",
            }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }

        const verifyResponse = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(externalRef)}`,
          {
            method: "GET",
            headers: { Authorization: `Bearer ${PAYSTACK_SECRET_KEY}` },
          },
        );
        const verifyData = await verifyResponse.json();
        console.log("Paystack verify response:", JSON.stringify(verifyData));

        if (verifyData.status === true && verifyData.data?.status === "success") {
          console.log(`Paystack payment confirmed. Crediting verified amount: ${verifiedAmount}`);

          const { data: creditResult, error: creditError } = await supabase.rpc("credit_wallet", {
            p_user_id: verifiedUserId,
            p_amount: verifiedAmount,
            p_reference: `Wallet topup via Paystack`,
            p_idempotency_key: externalRef,
          });

          const credit = parseCreditWalletResult(creditResult);
          if (creditError || !credit.success) {
            console.error("Failed to credit wallet:", creditError, creditResult);
            return new Response(
              JSON.stringify({
                success: false,
                status: "error",
                message: credit.error || creditError?.message || "Failed to credit wallet. Please contact support.",
              }),
              { headers: { ...corsHeaders, "Content-Type": "application/json" } },
            );
          }

          await supabase
            .from("transactions")
            .update({
              status: "completed",
              description: `Wallet top-up via Paystack - GHS ${verifiedAmount}`,
            })
            .eq("reference", externalRef)
            .eq("user_id", verifiedUserId);

          if (credit.already_processed) {
            return new Response(
              JSON.stringify({
                success: true,
                status: "completed",
                message: "Payment already credited.",
              }),
              { headers: { ...corsHeaders, "Content-Type": "application/json" } },
            );
          }

          return new Response(
            JSON.stringify({
              success: true,
              status: "completed",
              message: "Payment successful! Wallet credited.",
            }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }

        if (verifyData.data?.status === "failed" || verifyData.data?.status === "abandoned") {
          await supabase
            .from("transactions")
            .update({ status: "failed" })
            .eq("reference", externalRef)
            .eq("user_id", verifiedUserId);

          return new Response(
            JSON.stringify({
              success: false,
              status: "failed",
              message: verifyData.data?.gateway_response || verifyData.message || "Payment failed or was declined.",
            }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }

        return new Response(
          JSON.stringify({
            success: true,
            status: "pending",
            message: "Payment is still processing...",
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }

      assertMoolreConfigured(moolre);

      // Check transaction status using Moolre status endpoint
      // idtype: 1 = by externalref, as per Moolre API docs
      const statusRequestBody = {
        type: 1,
        idtype: 1, // 1 = external reference
        id: externalRef,
        accountnumber: moolre.accountNumber,
      };

      console.log("Moolre status request:", JSON.stringify(statusRequestBody));

      const response = await fetch(`${MOOLRE_API_URL}status`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-USER": moolre.apiUser,
          "X-API-KEY": moolre.apiKey, // Use X-API-KEY for status endpoint
        },
        body: JSON.stringify(statusRequestBody),
      });

      const responseText = await response.text();
      console.log("Moolre status raw response:", responseText);

      let data;
      try {
        data = JSON.parse(responseText);
      } catch (e) {
        console.error("Failed to parse Moolre status response:", responseText);
        throw new Error("Invalid response from payment gateway");
      }

      console.log("Moolre status parsed:", JSON.stringify(data));

      // Check if API call succeeded (status == 1) AND transaction is successful (txstatus == 1)
      // txstatus values: 1 = success, 0 = pending, 2 = failed, 3 = not found
      const apiSuccess = data.status === 1;
      const txStatus = data.data?.txstatus;

      console.log(`API success: ${apiSuccess}, txstatus: ${txStatus}`);

      if (apiSuccess && txStatus === 1) {
        // Payment confirmed successful - use atomic credit_wallet function with idempotency
        // SECURITY: Use verifiedAmount from DB, not client-sent amount
        console.log(`Payment confirmed. Crediting verified amount: ${verifiedAmount} (client sent: ${amount})`);

        const { data: creditResult, error: creditError } = await supabase.rpc("credit_wallet", {
          p_user_id: verifiedUserId,
          p_amount: verifiedAmount,
          p_reference: `Wallet topup via MoMo`,
          p_idempotency_key: externalRef,
        });

        const credit = parseCreditWalletResult(creditResult);
        if (creditError || !credit.success) {
          console.error("Failed to credit wallet:", creditError, creditResult);
          return new Response(
            JSON.stringify({
              success: false,
              status: "error",
              message: credit.error || creditError?.message || "Failed to credit wallet. Please contact support.",
            }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }

        console.log("Credit wallet result:", creditResult);

        // Update the pending transaction to completed
        await supabase
          .from("transactions")
          .update({ status: "completed", description: `Wallet top-up via Moolre MoMo - GHS ${verifiedAmount}` })
          .eq("reference", externalRef)
          .eq("user_id", verifiedUserId);

        if (credit.already_processed) {
          return new Response(
            JSON.stringify({
              success: true,
              status: "completed",
              message: "Payment already credited.",
            }),
            { headers: { ...corsHeaders, "Content-Type": "application/json" } },
          );
        }

        return new Response(
          JSON.stringify({
            success: true,
            status: "completed",
            message: "Payment successful! Wallet credited.",
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      } else if (txStatus === 2) {
        // Payment failed
        console.log("Payment failed (txstatus: 2)");

        await supabase
          .from("transactions")
          .update({ status: "failed" })
          .eq("reference", externalRef)
          .eq("user_id", verifiedUserId);

        return new Response(
          JSON.stringify({
            success: false,
            status: "failed",
            message: data.message || "Payment failed or was declined.",
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      } else if (txStatus === 3) {
        // Transaction not found - might still be processing
        console.log("Transaction not found (txstatus: 3), still pending");

        return new Response(
          JSON.stringify({
            success: true,
            status: "pending",
            message: "Payment not yet confirmed. Please wait and try again.",
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      } else {
        // Still pending (txstatus: 0 or unknown)
        console.log(`Payment still pending (txstatus: ${txStatus})`);

        return new Response(
          JSON.stringify({
            success: true,
            status: "pending",
            message: "Payment is still processing...",
          }),
          { headers: { ...corsHeaders, "Content-Type": "application/json" } },
        );
      }
    }

    return new Response(JSON.stringify({ success: false, message: "Invalid action" }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Moolre payment error:", errorMessage);
    return new Response(JSON.stringify({ success: false, message: errorMessage }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});