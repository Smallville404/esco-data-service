import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface NotificationPayload {
  type: string;
  userId: string;
  data: Record<string, unknown>;
}

// Email templates
const getEmailHtml = (template: string, data: Record<string, unknown>): string => {
  const baseStyles = `
    body { margin: 0; padding: 0; background-color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; }
    .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1); }
    .header { padding: 32px 40px; }
    .content { padding: 40px; }
    .footer { padding: 24px 40px; background-color: #f9fafb; border-top: 1px solid #e5e7eb; text-align: center; }
  `;

  const headerColors: Record<string, string> = {
    welcome: "linear-gradient(135deg, #10b981 0%, #059669 100%)",
    alert: "linear-gradient(135deg, #ef4444 0%, #dc2626 100%)",
    notification: "linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)",
  };

  const headerColor = headerColors[template] || headerColors.notification;
  const userName = data.userName as string || "";
  const title = data.title as string || "Notification";
  const message = data.message as string || "";
  const buttonText = data.buttonText as string;
  const buttonUrl = data.buttonUrl as string;

  return `
    <!DOCTYPE html>
    <html>
    <head><meta charset="utf-8"><style>${baseStyles}</style></head>
    <body>
      <div style="padding: 40px 0; background-color: #f4f4f5;">
        <div class="container" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
          <div class="header" style="padding: 32px 40px; background: ${headerColor};">
            <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">Rexamart GH</h1>
          </div>
          <div class="content" style="padding: 40px;">
            ${userName ? `<p style="margin: 0 0 16px 0; color: #374151; font-size: 16px;">Hello ${userName},</p>` : ""}
            <h2 style="margin: 0 0 16px 0; color: #111827; font-size: 20px;">${title}</h2>
            <p style="margin: 0 0 16px 0; color: #374151; font-size: 16px; line-height: 1.6; white-space: pre-line;">${message}</p>
            ${buttonText && buttonUrl ? `<a href="${buttonUrl}" style="display: inline-block; padding: 12px 24px; background-color: #3b82f6; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 500; margin-top: 16px;">${buttonText}</a>` : ""}
          </div>
          <div class="footer" style="padding: 24px 40px; background-color: #f9fafb; border-top: 1px solid #e5e7eb; text-align: center;">
            <p style="margin: 0; color: #6b7280; font-size: 14px;">This is an automated message from Rexamart GH.</p>
          </div>
        </div>
      </div>
    </body>
    </html>
  `;
};

const sendEmail = async (to: string, subject: string, html: string): Promise<boolean> => {
  const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
  if (!RESEND_API_KEY) {
    console.error("RESEND_API_KEY not configured");
    return false;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify({
        from: "Rexamart GH <onboarding@resend.dev>",
        to: [to],
        subject,
        html,
      }),
    });

    if (!response.ok) {
      const error = await response.json();
      console.error("Resend API error:", error);
      return false;
    }

    console.log(`Email sent to ${to}: ${subject}`);
    return true;
  } catch (error) {
    console.error("Failed to send email:", error);
    return false;
  }
};

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!SUPABASE_URL || !SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error("Missing Supabase configuration");
    }

    const supabase = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
    const payload: NotificationPayload = await req.json();
    const { type, userId, data } = payload;

    console.log(`Processing email notification: ${type} for user ${userId}`);

    // Fetch user profile
    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("email, full_name, phone_number, parent_id")
      .eq("id", userId)
      .maybeSingle();

    if (profileError || !profile?.email) {
      console.error("Failed to fetch user profile:", profileError);
      return new Response(JSON.stringify({ success: false, error: "User not found" }), {
        status: 404,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    let emailSent = false;

    switch (type) {
      case "commission_earned": {
        const amount = data.amount as number;
        const agentName = data.agentName as string;
        const details = data.details as string;
        
        emailSent = await sendEmail(
          profile.email,
          `Commission Earned: GH₵ ${amount.toFixed(2)}`,
          getEmailHtml("notification", {
            userName: profile.full_name,
            title: "Commission Earned!",
            message: `You've earned GH₵ ${amount.toFixed(2)} commission from ${agentName}'s sale.\n\nDetails: ${details}`,
          })
        );
        break;
      }

      case "low_balance": {
        const balance = data.balance as number;
        const threshold = data.threshold as number;
        
        emailSent = await sendEmail(
          profile.email,
          `Low Balance Alert: GH₵ ${balance.toFixed(2)}`,
          getEmailHtml("alert", {
            userName: profile.full_name,
            title: "Low Balance Warning",
            message: `Your wallet balance (GH₵ ${balance.toFixed(2)}) has fallen below your alert threshold of GH₵ ${threshold.toFixed(2)}.\n\nPlease top up your wallet to continue transacting.`,
          })
        );
        break;
      }

      case "large_transaction": {
        const txAmount = data.amount as number;
        const txType = data.type as string;
        const reference = data.reference as string;
        
        emailSent = await sendEmail(
          profile.email,
          `Large Transaction Alert: GH₵ ${txAmount.toFixed(2)}`,
          getEmailHtml("alert", {
            userName: profile.full_name,
            title: "Large Transaction Alert",
            message: `A large transaction has occurred on your account:\n\n• Type: ${txType}\n• Amount: GH₵ ${txAmount.toFixed(2)}${reference ? `\n• Reference: ${reference}` : ""}\n\nIf you didn't authorize this, please contact support.`,
          })
        );
        break;
      }

      case "refund_processed": {
        const refundAmount = data.amount as number;
        const orderRef = data.orderRef as string;
        const reason = data.reason as string;
        
        emailSent = await sendEmail(
          profile.email,
          `Refund Processed: GH₵ ${refundAmount.toFixed(2)}`,
          getEmailHtml("notification", {
            userName: profile.full_name,
            title: "Refund Processed",
            message: `Your refund for order ${orderRef} has been processed.\n\n• Amount: GH₵ ${refundAmount.toFixed(2)}${reason ? `\n• Reason: ${reason}` : ""}\n\nThe amount has been credited back to your wallet.`,
          })
        );
        break;
      }

      case "storefront_order": {
        const orderId = data.orderId as string;
        const orderAmount = data.amount as number;
        const customerName = data.customerName as string;
        const customerPhone = data.customerPhone as string;
        const productDetails = data.productDetails as string;
        
        emailSent = await sendEmail(
          profile.email,
          `New Storefront Order: GH₵ ${orderAmount.toFixed(2)}`,
          getEmailHtml("notification", {
            userName: profile.full_name,
            title: "New Order Received!",
            message: `You've received a new order on your storefront!\n\n• Order ID: ${orderId.slice(0, 8)}...\n• Customer: ${customerName}\n• Phone: ${customerPhone}\n• Product: ${productDetails}\n• Amount: GH₵ ${orderAmount.toFixed(2)}`,
          })
        );
        break;
      }

      case "session_revoked": {
        emailSent = await sendEmail(
          profile.email,
          "Security Alert: Session Revoked",
          getEmailHtml("alert", {
            userName: profile.full_name,
            title: "Session Revoked",
            message: "Your session has been revoked for security reasons. This could be due to a password reset, administrator action, or suspicious activity.\n\nIf you didn't initiate this, please secure your account immediately.",
          })
        );
        break;
      }

      case "2fa_enabled": {
        emailSent = await sendEmail(
          profile.email,
          "Two-Factor Authentication Enabled",
          getEmailHtml("notification", {
            userName: profile.full_name,
            title: "2FA Enabled",
            message: "Two-factor authentication has been enabled on your account. Your account is now more secure.\n\nMake sure to keep your backup codes in a safe place.",
          })
        );
        break;
      }

      case "2fa_disabled": {
        emailSent = await sendEmail(
          profile.email,
          "Security Alert: 2FA Disabled",
          getEmailHtml("alert", {
            userName: profile.full_name,
            title: "2FA Disabled",
            message: "Two-factor authentication has been disabled on your account.\n\nIf you didn't disable 2FA, please secure your account immediately.",
          })
        );
        break;
      }

      case "api_key_created": {
        const keyName = data.keyName as string;
        const keyPrefix = data.keyPrefix as string;
        
        emailSent = await sendEmail(
          profile.email,
          "API Key Created",
          getEmailHtml("notification", {
            userName: profile.full_name,
            title: "New API Key Created",
            message: `A new API key has been created for your account.\n\n• Name: ${keyName}\n• Key Prefix: ${keyPrefix}...\n\nKeep your API key secure and never share it publicly.`,
          })
        );
        break;
      }

      case "api_key_revoked": {
        const revokedKeyName = data.keyName as string;
        
        emailSent = await sendEmail(
          profile.email,
          "API Key Revoked",
          getEmailHtml("alert", {
            userName: profile.full_name,
            title: "API Key Revoked",
            message: `An API key has been revoked from your account.\n\n• Name: ${revokedKeyName}\n\nIf you didn't revoke this key, please review your account security.`,
          })
        );
        break;
      }

      case "failed_transaction": {
        const txId = data.transactionId as string;
        const failedAmount = data.amount as number;
        const failureReason = data.reason as string;
        
        emailSent = await sendEmail(
          profile.email,
          "Failed Transaction Alert",
          getEmailHtml("alert", {
            userName: profile.full_name,
            title: "Transaction Failed",
            message: `A transaction has failed.\n\n• Transaction ID: ${txId.slice(0, 8)}...\n• Amount: GH₵ ${failedAmount.toFixed(2)}\n• Reason: ${failureReason}`,
          })
        );
        break;
      }

      default:
        console.log(`Unknown notification type: ${type}`);
        return new Response(JSON.stringify({ success: false, error: "Unknown notification type" }), {
          status: 400,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
    }

    return new Response(JSON.stringify({ success: emailSent }), {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  } catch (error) {
    console.error("Error processing notification:", error);
    return new Response(JSON.stringify({ success: false, error: "Internal error" }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
};

serve(handler);
