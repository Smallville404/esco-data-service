import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Verify the caller is a super admin
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Create client with anon key to verify the caller
    const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user: callerUser }, error: userError } = await anonClient.auth.getUser();
    if (userError || !callerUser) {
      return new Response(
        JSON.stringify({ error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check caller's role from user_roles table
    const { data: roleData, error: roleError } = await anonClient
      .from("user_roles")
      .select("role")
      .eq("user_id", callerUser.id)
      .single();

    if (roleError || roleData?.role !== "super_admin") {
      return new Response(
        JSON.stringify({ error: "Only super admins can create admin accounts" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Parse request body
    const { email, password, full_name, phone_number, pricing_tier, auto_approve } = await req.json();

    if (!email || !password) {
      return new Response(
        JSON.stringify({ error: "Email and password are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (password.length < 6) {
      return new Response(
        JSON.stringify({ error: "Password must be at least 6 characters" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Create admin client with service role
    const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey);

    // Create the auth user
    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // Auto-confirm email
      user_metadata: {
        role: "admin",
        full_name: full_name || email,
      },
    });

    if (createError) {
      console.error("Error creating user:", createError);
      return new Response(
        JSON.stringify({ error: createError.message }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const newUserId = newUser.user.id;

    // Insert into user_roles table
    const { error: userRoleError } = await adminClient
      .from("user_roles")
      .insert({
        user_id: newUserId,
        role: "admin",
      });

    if (userRoleError) {
      console.error("Error creating user role:", userRoleError);
      // Cleanup: delete the auth user if role creation fails
      await adminClient.auth.admin.deleteUser(newUserId);
      return new Response(
        JSON.stringify({ error: "Failed to assign admin role" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Upsert profile (insert if missing, update otherwise)
    const { error: profileError } = await adminClient
      .from("profiles")
      .upsert({
        id: newUserId,
        email,
        full_name: full_name || email,
        phone_number: phone_number || null,
        pricing_tier: pricing_tier || "customer",
        is_approved: auto_approve === true,
        role: "admin",
      }, { onConflict: "id" });

    if (profileError) {
      console.error("Error upserting profile:", profileError);
    }


    // Create wallet for the new admin
    const { error: walletError } = await adminClient
      .from("wallets")
      .insert({
        user_id: newUserId,
        balance: 0,
      });

    if (walletError) {
      console.error("Error creating wallet:", walletError);
      // Don't fail completely, the user was created
    }

    // Log the action
    await adminClient.from("audit_logs").insert({
      user_id: callerUser.id,
      action: "create_admin",
      entity_type: "profile",
      entity_id: newUserId,
      new_data: { email, full_name, pricing_tier, auto_approve },
    });

    return new Response(
      JSON.stringify({
        success: true,
        user: {
          id: newUserId,
          email: newUser.user.email,
          full_name,
        },
      }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error) {
    console.error("Unexpected error:", error);
    return new Response(
      JSON.stringify({ error: "An unexpected error occurred" }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
