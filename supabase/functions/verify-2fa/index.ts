import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as OTPAuth from "https://esm.sh/otpauth@9.1.3";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
      auth: { persistSession: false },
    });

    const { data: authData, error: authError } = await supabaseAuth.auth.getUser();
    if (authError || !authData?.user) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid session" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const { code } = await req.json();
    const token = String(code || "").trim().toUpperCase();
    if (!token) {
      return new Response(
        JSON.stringify({ success: false, error: "Code is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const supabaseAdmin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, {
      auth: { persistSession: false },
    });

    const { data: settings, error: settingsError } = await supabaseAdmin
      .from("user_2fa_settings")
      .select("is_enabled, secret, backup_codes")
      .eq("user_id", authData.user.id)
      .maybeSingle();

    if (settingsError || !settings?.is_enabled || !settings.secret) {
      return new Response(
        JSON.stringify({ success: false, error: "2FA is not enabled" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const backupCodes = settings.backup_codes || [];
    const backupMatch = backupCodes.find((c: string) => c.toUpperCase() === token);
    if (backupMatch) {
      const updatedCodes = backupCodes.filter((c: string) => c.toUpperCase() !== token);
      await supabaseAdmin
        .from("user_2fa_settings")
        .update({ backup_codes: updatedCodes, last_verified_at: new Date().toISOString() })
        .eq("user_id", authData.user.id);

      return new Response(
        JSON.stringify({ success: true, method: "backup" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const totp = new OTPAuth.TOTP({
      issuer: "Rexamart",
      label: authData.user.email || "user",
      algorithm: "SHA1",
      digits: 6,
      period: 30,
      secret: OTPAuth.Secret.fromBase32(settings.secret),
    });

    const delta = totp.validate({ token, window: 1 });
    if (delta === null) {
      return new Response(
        JSON.stringify({ success: false, error: "Invalid code" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    await supabaseAdmin
      .from("user_2fa_settings")
      .update({ last_verified_at: new Date().toISOString() })
      .eq("user_id", authData.user.id);

    return new Response(
      JSON.stringify({ success: true, method: "totp" }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected error";
    return new Response(
      JSON.stringify({ success: false, error: message }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
