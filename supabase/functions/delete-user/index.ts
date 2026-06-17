import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  // Handle CORS preflight
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    
    // Create admin client with service role key
    const supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Get authorization header
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(
        JSON.stringify({ success: false, error: "Missing authorization header" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Create client with user's token to verify their identity
    const supabaseClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    // Get the calling user
    const { data: { user: callingUser }, error: authError } = await supabaseClient.auth.getUser();
    if (authError || !callingUser) {
      return new Response(
        JSON.stringify({ success: false, error: "Unauthorized" }),
        { status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Check if calling user is a super_admin using user_roles table
    const { data: roleData, error: roleError } = await supabaseAdmin
      .from("user_roles")
      .select("role")
      .eq("user_id", callingUser.id)
      .single();

    if (roleError || roleData?.role !== "super_admin") {
      return new Response(
        JSON.stringify({ success: false, error: "Only Super Admins can delete users" }),
        { status: 403, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Parse request body
    const { userId } = await req.json();
    if (!userId) {
      return new Response(
        JSON.stringify({ success: false, error: "User ID is required" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Prevent self-deletion
    if (userId === callingUser.id) {
      return new Response(
        JSON.stringify({ success: false, error: "Cannot delete your own account" }),
        { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } }
      );
    }

    // Get user info before deletion for audit log
    const { data: userProfile } = await supabaseAdmin
      .from("profiles")
      .select("email, full_name, role")
      .eq("id", userId)
      .single();

    // Delete ALL related data first to avoid foreign key constraint errors
    // Order matters - delete child records before parent records
    
    // Delete audit_logs first (has FK to users)
    await supabaseAdmin.from("audit_logs").delete().eq("user_id", userId);
    
    // Delete action_rate_limits
    await supabaseAdmin.from("action_rate_limits").delete().eq("user_id", userId);
    
    // Delete ticket_messages (before support_tickets due to FK)
    const { data: userTickets } = await supabaseAdmin
      .from("support_tickets")
      .select("id")
      .or(`user_id.eq.${userId},assigned_to.eq.${userId}`);
    
    if (userTickets && userTickets.length > 0) {
      for (const ticket of userTickets) {
        await supabaseAdmin.from("ticket_messages").delete().eq("ticket_id", ticket.id);
      }
    }
    
    // Delete support_tickets
    await supabaseAdmin.from("support_tickets").delete().eq("user_id", userId);
    await supabaseAdmin.from("support_tickets").delete().eq("assigned_to", userId);
    
    // Get all transactions for this user to delete external_api_logs first
    const { data: userTransactions } = await supabaseAdmin
      .from("transactions")
      .select("id")
      .eq("user_id", userId);
    
    if (userTransactions && userTransactions.length > 0) {
      for (const tx of userTransactions) {
        // Delete external_api_logs referencing these transactions
        await supabaseAdmin.from("external_api_logs").delete().eq("transaction_id", tx.id);
        // Delete order notes for these transactions
        await supabaseAdmin.from("order_notes").delete().eq("transaction_id", tx.id);
      }
    }
    
    // Delete transactions (also delete where user initiated or refunded)
    await supabaseAdmin.from("transactions").delete().eq("user_id", userId);
    await supabaseAdmin.from("transactions").update({ initiated_by: null }).eq("initiated_by", userId);
    await supabaseAdmin.from("transactions").update({ refunded_by: null }).eq("refunded_by", userId);
    await supabaseAdmin.from("transactions").update({ trashed_by: null }).eq("trashed_by", userId);
    
    // Delete storefront_orders
    await supabaseAdmin.from("storefront_orders").delete().eq("agent_id", userId);
    
    // Delete storefront_payment_intents
    await supabaseAdmin.from("storefront_payment_intents").delete().eq("agent_id", userId);
    
    // Delete wallet_transactions
    await supabaseAdmin.from("wallet_transactions").delete().eq("user_id", userId);
    
    // Delete pending_manual_topups
    await supabaseAdmin.from("pending_manual_topups").delete().eq("user_id", userId);
    
    // Delete withdrawal_escrow
    await supabaseAdmin.from("withdrawal_escrow").delete().eq("user_id", userId);
    
    // Delete chat messages (both sent and received)
    await supabaseAdmin.from("chat_messages").delete().eq("sender_id", userId);
    await supabaseAdmin.from("chat_messages").delete().eq("recipient_id", userId);
    
    // Delete chat conversations
    await supabaseAdmin.from("chat_conversations").delete().eq("participant_1", userId);
    await supabaseAdmin.from("chat_conversations").delete().eq("participant_2", userId);
    
    // Delete order notes (any remaining)
    await supabaseAdmin.from("order_notes").delete().eq("user_id", userId);
    
    // Delete login history
    await supabaseAdmin.from("login_history").delete().eq("user_id", userId);
    
    // Delete user_sessions
    await supabaseAdmin.from("user_sessions").delete().eq("user_id", userId);
    
    // Delete user_2fa_settings
    await supabaseAdmin.from("user_2fa_settings").delete().eq("user_id", userId);
    
    // Delete push subscriptions
    await supabaseAdmin.from("push_subscriptions").delete().eq("user_id", userId);
    
    // Delete notification preferences
    await supabaseAdmin.from("notification_preferences").delete().eq("user_id", userId);
    
    // Delete low balance alerts
    await supabaseAdmin.from("low_balance_alerts").delete().eq("user_id", userId);
    
    // Delete sms_delivery_logs
    await supabaseAdmin.from("sms_delivery_logs").delete().eq("user_id", userId);
    
    // Delete agent reports (as agent or admin)
    await supabaseAdmin.from("agent_reports").delete().eq("agent_id", userId);
    await supabaseAdmin.from("agent_reports").delete().eq("admin_id", userId);
    
    // Delete agent store pricing
    await supabaseAdmin.from("agent_store_pricing").delete().eq("agent_id", userId);
    
    // Delete agent store stock
    await supabaseAdmin.from("agent_store_stock").delete().eq("agent_id", userId);
    
    // Delete agent store sunday pricing
    await supabaseAdmin.from("agent_store_sunday_pricing").delete().eq("agent_id", userId);
    
    // Delete agent AFA pricing
    await supabaseAdmin.from("agent_afa_pricing").delete().eq("agent_id", userId);
    
    // Delete agent pricing
    await supabaseAdmin.from("agent_pricing").delete().eq("admin_id", userId);
    
    // Delete admin stock settings
    await supabaseAdmin.from("admin_stock_settings").delete().eq("admin_id", userId);
    
    // Delete admin result checker settings
    await supabaseAdmin.from("admin_result_checker_settings").delete().eq("admin_id", userId);
    
    // Delete admin sunday agent pricing
    await supabaseAdmin.from("admin_sunday_agent_pricing").delete().eq("admin_id", userId);
    
    // Delete results_checker_pricing
    await supabaseAdmin.from("results_checker_pricing").delete().eq("admin_id", userId);
    
    // Delete result checker pins and sales
    await supabaseAdmin.from("result_checker_sales").delete().eq("agent_id", userId);
    await supabaseAdmin.from("result_checker_sales").delete().eq("admin_id", userId);
    await supabaseAdmin.from("result_checker_pins").delete().eq("admin_id", userId);
    await supabaseAdmin.from("result_checker_pins").delete().eq("sold_to", userId);
    
    // Delete streaming subscriptions
    await supabaseAdmin.from("streaming_subscriptions").delete().eq("agent_id", userId);
    await supabaseAdmin.from("streaming_subscriptions").delete().eq("admin_id", userId);
    
    // Delete streaming product pricing
    await supabaseAdmin.from("streaming_product_pricing").delete().eq("admin_id", userId);
    
    // Delete admin referral codes
    await supabaseAdmin.from("admin_referral_codes").delete().eq("admin_id", userId);
    
    // Delete admin promotion codes
    await supabaseAdmin.from("admin_promotion_codes").delete().eq("created_by", userId);
    
    // Delete admin announcements
    await supabaseAdmin.from("admin_announcements").delete().eq("sender_id", userId);
    
    // Delete referral conversions
    await supabaseAdmin.from("referral_conversions").delete().eq("referrer_id", userId);
    await supabaseAdmin.from("referral_conversions").delete().eq("referred_id", userId);
    
    // Delete customer carts
    await supabaseAdmin.from("customer_carts").delete().eq("agent_id", userId);
    
    // Delete api_idempotency_keys
    await supabaseAdmin.from("api_idempotency_keys").delete().eq("admin_id", userId);
    
    // Delete API usage metrics
    await supabaseAdmin.from("api_usage_metrics").delete().eq("admin_id", userId);
    
    // Delete API key audit logs (for keys owned by this user)
    const { data: apiKeys } = await supabaseAdmin.from("admin_api_keys").select("id").eq("admin_id", userId);
    if (apiKeys && apiKeys.length > 0) {
      for (const key of apiKeys) {
        await supabaseAdmin.from("api_key_audit_logs").delete().eq("api_key_id", key.id);
      }
    }
    await supabaseAdmin.from("api_key_audit_logs").delete().eq("performed_by", userId);
    
    // Delete admin API keys
    await supabaseAdmin.from("admin_api_keys").delete().eq("admin_id", userId);
    await supabaseAdmin.from("admin_api_keys").delete().eq("created_by_admin_id", userId);
    await supabaseAdmin.from("admin_api_keys").delete().eq("created_for_agent_id", userId);
    await supabaseAdmin.from("admin_api_keys").update({ blacklisted_by: null }).eq("blacklisted_by", userId);
    await supabaseAdmin.from("admin_api_keys").update({ suspended_by: null }).eq("suspended_by", userId);
    
    // Delete AFA orders
    await supabaseAdmin.from("afa_orders").delete().eq("agent_id", userId);
    await supabaseAdmin.from("afa_orders").delete().eq("admin_id", userId);
    
    // Delete product categories
    await supabaseAdmin.from("product_categories").delete().eq("owner_id", userId);
    
    // Delete webhook_logs
    await supabaseAdmin.from("webhook_logs").delete().eq("user_id", userId);
    
    // Nullify references in other tables
    await supabaseAdmin.from("operation_gates").update({ disabled_by: null }).eq("disabled_by", userId);
    await supabaseAdmin.from("external_api_providers").update({ created_by: null }).eq("created_by", userId);
    
    // Delete user_roles
    await supabaseAdmin.from("user_roles").delete().eq("user_id", userId);
    
    // Delete wallets
    await supabaseAdmin.from("wallets").delete().eq("user_id", userId);
    
    // Delete notifications
    await supabaseAdmin.from("notifications").delete().eq("user_id", userId);
    
    // Update profiles where this user is parent (set parent_id to null)
    await supabaseAdmin.from("profiles").update({ parent_id: null }).eq("parent_id", userId);
    
    // Delete profile
    await supabaseAdmin.from("profiles").delete().eq("id", userId);

    // Delete the user from auth.users using admin API
    // Handle case where user might already be deleted from auth but profile still exists
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (deleteError) {
      // If user not found in auth, that's okay - they may have already been deleted
      // Continue with cleanup and report success
      if (deleteError.message?.includes("User not found") || (deleteError as any).code === "user_not_found") {
        console.log(`User ${userId} not found in auth.users - may already be deleted, continuing cleanup`);
      } else {
        console.error("Error deleting user from auth:", deleteError);
        return new Response(
          JSON.stringify({ success: false, error: deleteError.message }),
          { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
        );
      }
    }

    // Log the deletion in audit_logs
    await supabaseAdmin.from("audit_logs").insert({
      user_id: callingUser.id,
      action: "delete",
      entity_type: "user",
      entity_id: userId,
      old_data: userProfile ? { email: userProfile.email, full_name: userProfile.full_name, role: userProfile.role } : null,
      new_data: null,
    });

    console.log(`User ${userId} permanently deleted by super_admin ${callingUser.id}`);

    return new Response(
      JSON.stringify({ success: true, message: "User permanently deleted" }),
      { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  } catch (error: unknown) {
    console.error("Error in delete-user function:", error);
    const errorMessage = error instanceof Error ? error.message : "An unexpected error occurred";
    return new Response(
      JSON.stringify({ success: false, error: errorMessage }),
      { status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" } }
    );
  }
});
