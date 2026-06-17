import { supabase } from "@/integrations/supabase/client";

export interface SmsResult {
  success: boolean;
  error?: string;
  data?: unknown;
}

/**
 * Send SMS via Moolre API
 */
export async function sendSms(recipient: string, message: string): Promise<SmsResult> {
  if (!recipient || !message) {
    return { success: false, error: "Recipient and message are required" };
  }

  try {
    const { data, error } = await supabase.functions.invoke("send-sms", {
      body: { recipient, message },
    });
    
    if (error) {
      console.error("SMS send failed:", error.message);
      return { success: false, error: error.message };
    }
    
    return { success: true, data };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("SMS send failed:", message);
    return { success: false, error: message };
  }
}

/**
 * Send SMS to multiple recipients in a single API call via Moolre bulk endpoint
 */
export async function sendBulkSms(
  recipients: { phone: string; name?: string }[],
  messageTemplate: string
): Promise<{ sent: number; failed: number; errors: string[] }> {
  if (recipients.length === 0) {
    return { sent: 0, failed: 0, errors: ["No recipients provided"] };
  }

  try {
    // Prepare messages with personalization
    const messages = recipients.map((recipient) => {
      const personalizedMessage = recipient.name
        ? messageTemplate.replace(/\{\{name\}\}/gi, recipient.name)
        : messageTemplate;
      
      return {
        recipient: recipient.phone,
        message: personalizedMessage,
      };
    });

    const { data, error } = await supabase.functions.invoke("send-sms", {
      body: {
        bulk: true,
        messages,
        notification_type: "bulk",
      },
    });

    if (error) {
      console.error("Bulk SMS send failed:", error.message);
      return { sent: 0, failed: recipients.length, errors: [error.message] };
    }

    return {
      sent: data?.sent || 0,
      failed: data?.failed || 0,
      errors: data?.error ? [data.error] : [],
    };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";
    console.error("Bulk SMS send failed:", errorMessage);
    return { sent: 0, failed: recipients.length, errors: [errorMessage] };
  }
}

// ==========================================
// SMS Notification Templates
// ==========================================

/**
 * Get the brand name for SMS messages.
 * For agents, use their admin's business name; otherwise use platform name.
 */
function getBrandName(adminBusinessName?: string | null): string {
  return adminBusinessName || "Rexamart";
}

export async function sendUserApprovalSms(
  phone: string,
  userName: string,
  role: string,
  adminBusinessName?: string | null
): Promise<SmsResult> {
  const brand = getBrandName(adminBusinessName);
  const roleLabel = role === "admin" ? "Admin" : "Agent";
  const message = `Hi ${userName}, your ${brand} ${roleLabel} account has been approved! You can now login and start transacting. Welcome aboard!`;
  return sendSms(phone, message);
}

export async function sendAgentApprovalSms(
  phone: string,
  agentName: string,
  adminBusinessName?: string | null
): Promise<SmsResult> {
  const brand = getBrandName(adminBusinessName);
  const message = `Hi ${agentName}, your ${brand} account has been approved! You can now login and start transacting. Welcome aboard!`;
  return sendSms(phone, message);
}

export async function sendAgentSuspensionSms(
  phone: string,
  agentName: string,
  adminBusinessName?: string | null
): Promise<SmsResult> {
  const brand = getBrandName(adminBusinessName);
  const message = `Hi ${agentName}, your ${brand} account has been suspended. Please contact your admin for more information.`;
  return sendSms(phone, message);
}

export async function sendWalletCreditSms(
  phone: string,
  agentName: string,
  amount: number,
  newBalance: number,
  adminBusinessName?: string | null
): Promise<SmsResult> {
  const brand = getBrandName(adminBusinessName);
  const message = `Hi ${agentName}, GHS ${amount.toFixed(2)} has been credited to your ${brand} wallet. New balance: GHS ${newBalance.toFixed(2)}`;
  return sendSms(phone, message);
}

export async function sendWalletDebitSms(
  phone: string,
  agentName: string,
  amount: number,
  newBalance: number,
  adminBusinessName?: string | null
): Promise<SmsResult> {
  const brand = getBrandName(adminBusinessName);
  const message = `Hi ${agentName}, GHS ${amount.toFixed(2)} has been debited from your ${brand} wallet. New balance: GHS ${newBalance.toFixed(2)}`;
  return sendSms(phone, message);
}

export async function sendCommissionCreditSms(
  phone: string,
  adminName: string,
  amount: number,
  agentName: string,
  details: string,
  adminBusinessName?: string | null
): Promise<SmsResult> {
  const brand = getBrandName(adminBusinessName);
  const message = `Hi ${adminName}, you earned GHS ${amount.toFixed(2)} commission from ${agentName}'s ${details} on ${brand}. Keep growing!`;
  return sendSms(phone, message);
}

export async function sendLowBalanceAlertSms(
  phone: string,
  name: string,
  balance: number,
  threshold: number,
  adminBusinessName?: string | null
): Promise<SmsResult> {
  const brand = getBrandName(adminBusinessName);
  const message = `Hi ${name}, your ${brand} wallet balance (GHS ${balance.toFixed(2)}) is below GHS ${threshold.toFixed(2)}. Please top up to continue transacting.`;
  return sendSms(phone, message);
}

export async function sendTierUpgradeSms(
  phone: string,
  userName: string,
  oldTier: string,
  newTier: string,
  adminBusinessName?: string | null
): Promise<SmsResult> {
  const brand = getBrandName(adminBusinessName);
  const message = `Hi ${userName}, congratulations! Your ${brand} pricing tier has been upgraded from ${oldTier} to ${newTier}. Enjoy your new benefits!`;
  return sendSms(phone, message);
}
