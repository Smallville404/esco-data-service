import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Send SMS via Moolre API
async function sendSms(recipient: string, message: string): Promise<{ success: boolean; error?: string }> {
  try {
    const MOOLRE_API_KEY = Deno.env.get("MOOLRE_API_KEY");
    const MOOLRE_SENDER_ID = Deno.env.get("MOOLRE_SENDER_ID") || "Rexamart";
    
    if (!MOOLRE_API_KEY) {
      console.warn("MOOLRE_API_KEY not configured, skipping SMS");
      return { success: false, error: "SMS not configured" };
    }

    // Normalize phone number
    let phone = recipient.replace(/\s+/g, "");
    if (phone.startsWith("+")) {
      phone = phone.slice(1);
    }
    if (phone.startsWith("0")) {
      phone = "233" + phone.slice(1);
    }

    const response = await fetch("https://api.moolre.com/v1/sms/send", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${MOOLRE_API_KEY}`,
      },
      body: JSON.stringify({
        recipient: phone,
        sender_id: MOOLRE_SENDER_ID,
        message,
      }),
    });

    const data = await response.json();
    
    if (!response.ok) {
      console.error("SMS send failed:", data);
      return { success: false, error: data.message || "SMS send failed" };
    }

    console.log("SMS sent successfully to:", phone);
    return { success: true };
  } catch (error) {
    console.error("SMS send error:", error);
    return { success: false, error: String(error) };
  }
}

Deno.serve(async (req) => {
  // Handle CORS preflight requests
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

    // Verify the caller is an admin or super admin
    const authHeader = req.headers.get("Authorization");
    console.log("[create-agent] Auth header present:", !!authHeader);
    
    if (!authHeader) {
      console.error("[create-agent] Missing authorization header");
      return new Response(
        JSON.stringify({ error: "Missing authorization header. Please ensure you are logged in." }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Create client with anon key to verify the caller
    const anonClient = createClient(supabaseUrl, supabaseAnonKey, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user: callerUser }, error: userError } = await anonClient.auth.getUser();
    console.log("[create-agent] User lookup result:", callerUser?.id, userError?.message);
    
    if (userError || !callerUser) {
      console.error("[create-agent] User auth failed:", userError?.message);
      return new Response(
        JSON.stringify({ error: "Unauthorized - invalid or expired session" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check caller's role from user_roles table
    const { data: roleData, error: roleError } = await anonClient
      .from("user_roles")
      .select("role")
      .eq("user_id", callerUser.id)
      .single();

    console.log("[create-agent] Role lookup:", roleData?.role, roleError?.message);
    
    const callerRole = roleData?.role;
    if (roleError || (callerRole !== "super_admin" && callerRole !== "admin" && callerRole !== "agent")) {
      console.error("[create-agent] Insufficient permissions. Role:", callerRole);
      return new Response(
        JSON.stringify({ error: "Only admins, super admins, and agents can create agent accounts" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Create admin client with service role (needed early for agent depth check)
    const adminClient = createClient(supabaseUrl, supabaseServiceRoleKey);

    // If caller is an agent, enforce one-level depth (agents cannot be sub-sub-agents)
    if (callerRole === "agent") {
      const { data: callerProfile } = await adminClient
        .from("profiles")
        .select("parent_id")
        .eq("id", callerUser.id)
        .single();

      // Check if the calling agent is already a sub-agent (has a parent who is also an agent)
      if (callerProfile?.parent_id) {
        const { data: parentRole } = await adminClient
          .from("user_roles")
          .select("role")
          .eq("user_id", callerProfile.parent_id)
          .single();

        if (parentRole?.role === "agent") {
          return new Response(
            JSON.stringify({ error: "Sub-agents cannot create their own agents. Only top-level agents can create sub-agents." }),
            { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
          );
        }
      }
    }

    // Parse request body
    const { 
      email, 
      password, 
      full_name, 
      phone_number, 
      pricing_tier, 
      auto_approve,
      parent_id, // For super admin creating agents under a specific admin
      send_sms = true, // Whether to send SMS with credentials
    } = await req.json();

    if (!email || !password) {
      return new Response(
        JSON.stringify({ error: "Email and password are required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (!phone_number) {
      return new Response(
        JSON.stringify({ error: "Phone number is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    if (password.length < 6) {
      return new Response(
        JSON.stringify({ error: "Password must be at least 6 characters" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Determine the parent_id (admin/agent who owns this agent)
    // For admins and agents, they are the parent
    // For super admins, they can specify a parent_id or create orphan agents
    let agentParentId = (callerRole === "admin" || callerRole === "agent") ? callerUser.id : (parent_id || null);

    // adminClient already created above for agent depth check

    // Check if phone number already exists
    const normalizedPhone = phone_number.startsWith("+") 
      ? phone_number 
      : `+233${phone_number.replace(/^0/, "")}`;

    const { data: existingPhone } = await adminClient
      .from("profiles")
      .select("id")
      .or(`phone_number.eq.${normalizedPhone},phone_number.eq.${phone_number}`)
      .limit(1);

    if (existingPhone && existingPhone.length > 0) {
      return new Response(
        JSON.stringify({ error: "An account with this phone number already exists" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Create the auth user
    const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
      email,
      password,
      email_confirm: true, // Auto-confirm email
      user_metadata: {
        role: "agent",
        full_name: full_name || email,
        parent_id: agentParentId,
      },
    });

    if (createError) {
      console.error("Error creating user:", createError);
      // Provide user-friendly messages for common errors
      let userMessage = createError.message;
      if (createError.message?.includes("already been registered") || (createError as any).code === "email_exists") {
        userMessage = "This email address is already registered. Please use a different email.";
      } else if (createError.message?.includes("weak_password")) {
        userMessage = "Password is too weak. Use at least 8 characters with a mix of letters, numbers, and symbols.";
      }
      return new Response(
        JSON.stringify({ error: userMessage }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    const newUserId = newUser.user.id;

    // Insert into user_roles table (upsert to handle edge cases where role already exists)
    const { error: userRoleError } = await adminClient
      .from("user_roles")
      .upsert({
        user_id: newUserId,
        role: "agent",
      }, { onConflict: "user_id,role" });

    if (userRoleError) {
      console.error("Error creating user role:", userRoleError);
      // Cleanup: delete the auth user if role creation fails
      await adminClient.auth.admin.deleteUser(newUserId);
      return new Response(
        JSON.stringify({ error: "Failed to assign agent role" }),
        { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Update the profile with additional details
    const { error: profileError } = await adminClient
      .from("profiles")
      .update({
        full_name: full_name || email,
        phone_number: normalizedPhone,
        pricing_tier: pricing_tier || "customer",
        is_approved: auto_approve === true,
        role: "agent",
        parent_id: agentParentId,
        phone_verified: true, // Phone was verified via OTP before creation
      })
      .eq("id", newUserId);

    if (profileError) {
      console.error("Error updating profile:", profileError);
      // Don't fail completely, the user was created
    }

    // Create wallet for the new agent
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

    // Get the admin's business name for branding the SMS
    let brandName = "Rexamart";
    if (agentParentId) {
      const { data: parentProfile } = await adminClient
        .from("profiles")
        .select("business_name, full_name")
        .eq("id", agentParentId)
        .single();
      
      if (parentProfile?.business_name) {
        brandName = parentProfile.business_name;
      }
    }

    // Send SMS with login credentials
    let smsSent = false;
    if (send_sms) {
      const agentName = full_name || email.split("@")[0];
      const smsMessage = `Hi ${agentName}! Your ${brandName} agent account is ready. Login: ${email} Password: ${password}. Please change your password after first login.`;
      
      const smsResult = await sendSms(normalizedPhone, smsMessage);
      smsSent = smsResult.success;
      
      if (!smsResult.success) {
        console.warn("Failed to send credentials SMS:", smsResult.error);
      }
    }

    // Log the action
    await adminClient.from("audit_logs").insert({
      user_id: callerUser.id,
      action: "create_agent",
      entity_type: "profile",
      entity_id: newUserId,
      new_data: { 
        email, 
        full_name, 
        phone_number: normalizedPhone,
        pricing_tier, 
        auto_approve,
        parent_id: agentParentId,
        sms_sent: smsSent,
      },
    });

    console.log(`[create-agent] Agent created: ${email} by ${callerUser.email} (${callerRole}), SMS sent: ${smsSent}`);

    return new Response(
      JSON.stringify({
        success: true,
        user: {
          id: newUserId,
          email: newUser.user.email,
          full_name,
          phone_number: normalizedPhone,
        },
        sms_sent: smsSent,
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
