import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { hashSync, compareSync } from "https://deno.land/x/bcrypt@v0.4.1/mod.ts";
import { verifyAuthenticatedUser, authFailureResponse } from "../_shared/jwt-auth.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { action, pin, phone_number, user_id } = await req.json();

    console.log(`[hash-pin] Action: ${action}, Phone: ${phone_number || 'N/A'}, UserID: ${user_id || 'N/A'}`);

    if (action === "hash") {
      const authResult = await verifyAuthenticatedUser(req, supabaseUrl, supabaseAnonKey, user_id);
      if (!authResult.ok) {
        return authFailureResponse(authResult, corsHeaders);
      }

      // Hash a PIN for storage
      if (!pin || !user_id) {
        return new Response(
          JSON.stringify({ error: "PIN and user_id are required" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const hash = hashSync(pin);
      
      // Update the user's profile with the hashed PIN
      const { error } = await supabase
        .from("profiles")
        .update({ pin_hash: hash })
        .eq("id", user_id);

      if (error) {
        console.error("[hash-pin] Error updating profile:", error);
        return new Response(
          JSON.stringify({ error: "Failed to save PIN" }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      console.log(`[hash-pin] PIN hashed and saved for user ${user_id}`);
      return new Response(
        JSON.stringify({ success: true }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (action === "verify") {
      // Verify a PIN for login
      if (!pin || !phone_number) {
        return new Response(
          JSON.stringify({ error: "PIN and phone_number are required" }),
          { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // Look up user by phone number - get the most recent one with a PIN set
      const { data: profiles, error: profileError } = await supabase
        .from("profiles")
        .select("id, pin_hash, email, full_name, is_approved, role")
        .eq("phone_number", phone_number)
        .not("pin_hash", "is", null)
        .order("created_at", { ascending: false })
        .limit(1);

      if (profileError) {
        console.error("[hash-pin] Error fetching profile:", profileError);
        return new Response(
          JSON.stringify({ error: "Database error", valid: false }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      const profile = profiles?.[0];
      
      if (!profile) {
        console.log(`[hash-pin] User not found for phone: ${phone_number}`);
        return new Response(
          JSON.stringify({ error: "Invalid phone number or PIN", valid: false }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      // pin_hash is guaranteed to exist due to the query filter

      // Verify the PIN
      const isValid = compareSync(pin, profile.pin_hash);

      if (!isValid) {
        console.log(`[hash-pin] Invalid PIN for user ${profile.id}`);
        return new Response(
          JSON.stringify({ error: "Invalid phone number or PIN", valid: false }),
          { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }

      console.log(`[hash-pin] PIN verified for user ${profile.id}`);
      return new Response(
        JSON.stringify({ 
          valid: true, 
          user_id: profile.id,
          email: profile.email,
          full_name: profile.full_name,
          is_approved: profile.is_approved,
          role: profile.role
        }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    return new Response(
      JSON.stringify({ error: "Invalid action" }),
      { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("[hash-pin] Unexpected error:", error);
    return new Response(
      JSON.stringify({ error: "Internal server error" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
