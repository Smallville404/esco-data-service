import { serve } from "https://deno.land/std@0.190.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface EmailRequest {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  template?: "transactional" | "notification" | "welcome" | "alert";
  templateData?: {
    userName?: string;
    title?: string;
    message?: string;
    buttonText?: string;
    buttonUrl?: string;
    footer?: string;
  };
}

// Email templates
const getEmailTemplate = (
  template: string,
  data: EmailRequest["templateData"] = {}
): string => {
  const { userName, title, message, buttonText, buttonUrl, footer } = data;

  const baseStyles = `
    body { margin: 0; padding: 0; background-color: #f4f4f5; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; }
    .container { max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1); }
    .header { padding: 32px 40px; background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%); }
    .header h1 { margin: 0; color: #ffffff; font-size: 24px; font-weight: 600; }
    .content { padding: 40px; }
    .content p { margin: 0 0 16px 0; color: #374151; font-size: 16px; line-height: 1.6; }
    .button { display: inline-block; padding: 12px 24px; background-color: #3b82f6; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 500; margin-top: 16px; }
    .footer { padding: 24px 40px; background-color: #f9fafb; border-top: 1px solid #e5e7eb; text-align: center; }
    .footer p { margin: 0; color: #6b7280; font-size: 14px; }
  `;

  const greeting = userName ? `<p>Hello ${escapeHtml(userName)},</p>` : "";
  const titleHtml = title ? `<h2 style="margin: 0 0 16px 0; color: #111827; font-size: 20px;">${escapeHtml(title)}</h2>` : "";
  const messageHtml = message ? `<p>${escapeHtml(message).replace(/\n/g, "<br>")}</p>` : "";
  const buttonHtml = buttonText && buttonUrl 
    ? `<a href="${escapeHtml(buttonUrl)}" class="button" style="display: inline-block; padding: 12px 24px; background-color: #3b82f6; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 500; margin-top: 16px;">${escapeHtml(buttonText)}</a>` 
    : "";
  const footerText = footer || "This is an automated message from Rexamart GH. Please do not reply to this email.";

  switch (template) {
    case "welcome":
      return `
        <!DOCTYPE html>
        <html>
        <head><meta charset="utf-8"><style>${baseStyles}</style></head>
        <body>
          <div style="padding: 40px 0; background-color: #f4f4f5;">
            <div class="container" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
              <div class="header" style="padding: 32px 40px; background: linear-gradient(135deg, #10b981 0%, #059669 100%);">
                <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">Welcome to Rexamart GH! 🎉</h1>
              </div>
              <div class="content" style="padding: 40px;">
                ${greeting}
                ${titleHtml}
                ${messageHtml}
                ${buttonHtml}
              </div>
              <div class="footer" style="padding: 24px 40px; background-color: #f9fafb; border-top: 1px solid #e5e7eb; text-align: center;">
                <p style="margin: 0; color: #6b7280; font-size: 14px;">${escapeHtml(footerText)}</p>
              </div>
            </div>
          </div>
        </body>
        </html>
      `;

    case "alert":
      return `
        <!DOCTYPE html>
        <html>
        <head><meta charset="utf-8"><style>${baseStyles}</style></head>
        <body>
          <div style="padding: 40px 0; background-color: #f4f4f5;">
            <div class="container" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
              <div class="header" style="padding: 32px 40px; background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);">
                <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">⚠️ Important Alert</h1>
              </div>
              <div class="content" style="padding: 40px;">
                ${greeting}
                ${titleHtml}
                ${messageHtml}
                ${buttonHtml}
              </div>
              <div class="footer" style="padding: 24px 40px; background-color: #f9fafb; border-top: 1px solid #e5e7eb; text-align: center;">
                <p style="margin: 0; color: #6b7280; font-size: 14px;">${escapeHtml(footerText)}</p>
              </div>
            </div>
          </div>
        </body>
        </html>
      `;

    case "transactional":
    case "notification":
    default:
      return `
        <!DOCTYPE html>
        <html>
        <head><meta charset="utf-8"><style>${baseStyles}</style></head>
        <body>
          <div style="padding: 40px 0; background-color: #f4f4f5;">
            <div class="container" style="max-width: 600px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0, 0, 0, 0.1);">
              <div class="header" style="padding: 32px 40px; background: linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%);">
                <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: 600;">Rexamart GH</h1>
              </div>
              <div class="content" style="padding: 40px;">
                ${greeting}
                ${titleHtml}
                ${messageHtml}
                ${buttonHtml}
              </div>
              <div class="footer" style="padding: 24px 40px; background-color: #f9fafb; border-top: 1px solid #e5e7eb; text-align: center;">
                <p style="margin: 0; color: #6b7280; font-size: 14px;">${escapeHtml(footerText)}</p>
              </div>
            </div>
          </div>
        </body>
        </html>
      `;
  }
};

// Sanitize HTML content
const escapeHtml = (text: string): string => {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
};

const handler = async (req: Request): Promise<Response> => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  console.log("Received send-email request");

  try {
    const RESEND_API_KEY = Deno.env.get("RESEND_API_KEY");
    if (!RESEND_API_KEY) {
      console.error("RESEND_API_KEY not configured");
      return new Response(
        JSON.stringify({ error: "Email service not configured" }),
        { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Optional: Validate caller (can be called internally or with auth)
    const authHeader = req.headers.get("Authorization");
    let userId: string | null = null;

    if (authHeader) {
      const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
      const SUPABASE_ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");

      if (SUPABASE_URL && SUPABASE_ANON_KEY) {
        const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
          global: { headers: { Authorization: authHeader } },
        });
        const { data: { user } } = await supabase.auth.getUser();
        userId = user?.id || null;
      }
    }

    const body: EmailRequest = await req.json();
    const { to, subject, html, text, template, templateData } = body;

    // Validate required fields
    if (!to || !subject) {
      return new Response(
        JSON.stringify({ error: "Missing required fields: to, subject" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    // Validate email(s)
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const recipients = Array.isArray(to) ? to : [to];
    
    for (const email of recipients) {
      if (!emailRegex.test(email)) {
        return new Response(
          JSON.stringify({ error: `Invalid email format: ${email}` }),
          { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
        );
      }
    }

    // Build email content
    let emailHtml = html;
    if (!emailHtml && template) {
      emailHtml = getEmailTemplate(template, templateData);
    } else if (!emailHtml && templateData?.message) {
      emailHtml = getEmailTemplate("notification", templateData);
    }

    if (!emailHtml && !text) {
      return new Response(
        JSON.stringify({ error: "Either html, text, or template with templateData is required" }),
        { status: 400, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    console.log(`Sending email to: ${recipients.join(", ")}`);

    const emailPayload: Record<string, unknown> = {
      from: "Rexamart GH <onboarding@resend.dev>",
      to: recipients,
      subject: subject,
    };

    if (emailHtml) emailPayload.html = emailHtml;
    if (text) emailPayload.text = text;

    const emailResponse = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${RESEND_API_KEY}`,
      },
      body: JSON.stringify(emailPayload),
    });

    const emailData = await emailResponse.json();

    if (!emailResponse.ok) {
      console.error("Resend API error:", emailData);
      return new Response(
        JSON.stringify({ error: emailData.message || "Failed to send email" }),
        { status: emailResponse.status, headers: { "Content-Type": "application/json", ...corsHeaders } }
      );
    }

    console.log("Email sent successfully:", emailData);

    // Log audit event if user is authenticated
    if (userId) {
      try {
        const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
        const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
        
        if (SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY) {
          const adminClient = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY);
          await adminClient.rpc("log_audit_event", {
            _user_id: userId,
            _action: "email_sent",
            _entity_type: "email",
            _new_data: { 
              to: recipients, 
              subject, 
              template: template || "custom",
              sent_at: new Date().toISOString() 
            },
          });
        }
      } catch (auditError) {
        console.error("Failed to log audit event:", auditError);
      }
    }

    return new Response(
      JSON.stringify({ success: true, data: emailData }),
      { status: 200, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  } catch (error: unknown) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";
    console.error("Error in send-email function:", errorMessage);
    return new Response(
      JSON.stringify({ error: "An error occurred processing your request" }),
      { status: 500, headers: { "Content-Type": "application/json", ...corsHeaders } }
    );
  }
};

serve(handler);
