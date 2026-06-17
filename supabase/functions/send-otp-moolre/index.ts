import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import * as bcrypt from "https://deno.land/x/bcrypt@v0.4.1/mod.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface OtpRequest {
  phone: string;
  action: "send" | "verify";
  code?: string;
}

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const MOOLRE_SMS_API_KEY = Deno.env.get("MOOLRE_SMS_API_KEY");
    const MOOLRE_SMS_SENDER_ID = Deno.env.get("MOOLRE_SMS_SENDER_ID");
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!MOOLRE_SMS_API_KEY || !MOOLRE_SMS_SENDER_ID) {
      console.error("Missing Moolre SMS credentials");
      return new Response(
        JSON.stringify({ error: "SMS service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      console.error("Missing Supabase credentials");
      return new Response(
        JSON.stringify({ error: "Database service not configured" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);

    const { phone, action, code } = await req.json() as OtpRequest;
    
    if (!phone) {
      return new Response(
        JSON.stringify({ error: "Phone number is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Normalize phone number - assume Ghana format
    const normalizedPhone = phone.startsWith("+") ? phone : `+233${phone.replace(/^0/, "")}`;
    
    // Clean up expired OTPs periodically
    try {
      await supabase.rpc('cleanup_expired_otps');
    } catch {
      // Ignore cleanup errors, non-critical
    }

    if (action === "send") {
      // Check rate limit before sending
      const { data: rateLimitResult, error: rateLimitError } = await supabase.rpc('check_otp_rate_limit', {
        p_phone_number: normalizedPhone
      });

      if (rateLimitError) {
        console.error("Rate limit check failed:", rateLimitError);
        return new Response(
          JSON.stringify({ error: "Service temporarily unavailable" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      if (!rateLimitResult.allowed) {
        console.log(`Rate limit exceeded for ${normalizedPhone}: ${rateLimitResult.reason}`);
        return new Response(
          JSON.stringify({ 
            error: rateLimitResult.reason,
            retry_after_seconds: rateLimitResult.retry_after_seconds || 900
          }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Generate 6-digit OTP
      const otp = Math.floor(100000 + Math.random() * 900000).toString();
      const expiresAt = new Date(Date.now() + 5 * 60 * 1000); // 5 minutes
      
      // Hash the OTP before storing
      const codeHash = bcrypt.hashSync(otp);
      
      // Delete any existing unverified OTPs for this phone to prevent duplicates
      await supabase
        .from('otp_codes')
        .delete()
        .eq('phone_number', normalizedPhone)
        .eq('is_verified', false);
      
      // Store OTP in database
      const { error: insertError } = await supabase
        .from('otp_codes')
        .insert({
          phone_number: normalizedPhone,
          code_hash: codeHash,
          expires_at: expiresAt.toISOString(),
          attempt_count: 0,
          is_verified: false
        });

      if (insertError) {
        console.error("Failed to store OTP:", insertError);
        return new Response(
          JSON.stringify({ error: "Failed to generate OTP" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      // Send via Moolre SMS API
      const message = `Your Rexamart verification code is: ${otp}. Valid for 5 minutes.`;
      const smsRef = `otp-${crypto.randomUUID()}`;
      const cleanedRecipient = normalizedPhone.replace("+", "");
      
      const moolreResponse = await fetch("https://api.moolre.com/open/sms/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-VASKEY": MOOLRE_SMS_API_KEY,
        },
        body: JSON.stringify({
          type: 1,
          senderid: MOOLRE_SMS_SENDER_ID,
          messages: [
            {
              recipient: cleanedRecipient,
              message: message,
              ref: smsRef,
            },
          ],
        }),
      });
      
      const moolreResult = await moolreResponse.json();
      console.log("[send-otp-moolre] Moolre response:", JSON.stringify(moolreResult));
      
      if (!moolreResponse.ok || moolreResult.status === "error") {
        console.error("Moolre SMS error:", moolreResult);
        
        // Clean up the stored OTP since SMS failed
        await supabase
          .from('otp_codes')
          .delete()
          .eq('phone_number', normalizedPhone)
          .eq('code_hash', codeHash);
        
        return new Response(
          JSON.stringify({ error: "Failed to send SMS" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      console.log(`[send-otp-moolre] OTP sent to ${normalizedPhone}`);
      
      return new Response(
        JSON.stringify({ success: true, message: "OTP sent successfully" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    if (action === "verify") {
      if (!code) {
        return new Response(
          JSON.stringify({ error: "OTP code is required" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Validate code format (6 digits only)
      if (!/^\d{6}$/.test(code)) {
        return new Response(
          JSON.stringify({ error: "Invalid OTP format" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      // Get the most recent unexpired, unverified OTP for this phone
      const { data: otpRecord, error: fetchError } = await supabase
        .from('otp_codes')
        .select('*')
        .eq('phone_number', normalizedPhone)
        .eq('is_verified', false)
        .gt('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      if (fetchError || !otpRecord) {
        console.log(`[send-otp-moolre] No valid OTP found for ${normalizedPhone}`);
        return new Response(
          JSON.stringify({ error: "No OTP found. Please request a new code." }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      // Check attempt count (max 5 attempts per OTP)
      if (otpRecord.attempt_count >= 5) {
        await supabase
          .from('otp_codes')
          .update({ is_verified: true })
          .eq('id', otpRecord.id);

        console.log(`[send-otp-moolre] Max attempts exceeded for OTP: ${otpRecord.id}`);
        return new Response(
          JSON.stringify({ error: "Too many attempts. Please request a new code." }),
          { status: 429, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Increment attempt count first
      await supabase
        .from('otp_codes')
        .update({ attempt_count: otpRecord.attempt_count + 1 })
        .eq('id', otpRecord.id);
      
      // Verify the OTP using bcrypt comparison
      const isValid = bcrypt.compareSync(code, otpRecord.code_hash);
      
      if (!isValid) {
        const remainingAttempts = 4 - otpRecord.attempt_count;
        console.log(`[send-otp-moolre] Invalid OTP attempt for ${normalizedPhone}, ${remainingAttempts} remaining`);
        return new Response(
          JSON.stringify({ 
            error: `Invalid OTP code. ${remainingAttempts > 0 ? `${remainingAttempts} attempts remaining.` : 'Please request a new code.'}`
          }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
      
      // OTP verified successfully - mark as verified
      await supabase
        .from('otp_codes')
        .update({ is_verified: true })
        .eq('id', otpRecord.id);

      console.log(`[send-otp-moolre] OTP verified successfully for ${normalizedPhone}`);
      
      return new Response(
        JSON.stringify({ success: true, verified: true }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }
    
    return new Response(
      JSON.stringify({ error: "Invalid action" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
    
  } catch (error) {
    console.error("[send-otp-moolre] Error:", error);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
