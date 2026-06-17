import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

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
    const supabase = createClient(supabaseUrl, supabaseServiceKey);

    const { phone_number } = await req.json();

    if (!phone_number) {
      return new Response(
        JSON.stringify({ error: "Phone number is required", found: false }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    console.log(`[verify-phone-user] Looking up phone: ${phone_number}`);

    // Normalize phone to get all possible formats
    const digits = phone_number.replace(/\D/g, "");
    const last9 = digits.slice(-9);
    
    // Create all possible formats to search
    const phoneFormats = [
      `+233${last9}`,      // +233XXXXXXXXX
      `233${last9}`,       // 233XXXXXXXXX
      `0${last9}`,         // 0XXXXXXXXX
    ];

    console.log(`[verify-phone-user] Searching formats:`, phoneFormats);

    // Look up user by any phone number format
    const { data: profiles, error: profileError } = await supabase
      .from("profiles")
      .select("id, email, phone_number, full_name")
      .in("phone_number", phoneFormats)
      .limit(1);

    if (profileError) {
      console.error("[verify-phone-user] Database error:", profileError);
      return new Response(
        JSON.stringify({ error: "Database error", found: false }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!profiles || profiles.length === 0) {
      console.log(`[verify-phone-user] No user found for phone formats:`, phoneFormats);
      return new Response(
        JSON.stringify({ found: false, message: "No account found with this phone number" }),
        { headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const profile = profiles[0];
    console.log(`[verify-phone-user] Found user: ${profile.id}, email: ${profile.email}`);

    return new Response(
      JSON.stringify({ 
        found: true,
        email: profile.email,
        phone_number: profile.phone_number,
      }),
      { headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );

  } catch (error) {
    console.error("[verify-phone-user] Unexpected error:", error);
    return new Response(
      JSON.stringify({ error: "Internal server error", found: false }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
