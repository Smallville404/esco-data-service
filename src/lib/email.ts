import { supabase } from "@/integrations/supabase/client";

export interface EmailResult {
  success: boolean;
  error?: string;
  data?: unknown;
}

export type EmailTemplate = "transactional" | "notification" | "welcome" | "alert";

export interface EmailTemplateData {
  userName?: string;
  title?: string;
  message?: string;
  buttonText?: string;
  buttonUrl?: string;
  footer?: string;
}

export interface SendEmailParams {
  to: string | string[];
  subject: string;
  html?: string;
  text?: string;
  template?: EmailTemplate;
  templateData?: EmailTemplateData;
}

/**
 * Send email via Resend API
 */
export async function sendEmail(params: SendEmailParams): Promise<EmailResult> {
  if (!params.to || !params.subject) {
    return { success: false, error: "Recipient and subject are required" };
  }

  try {
    const { data, error } = await supabase.functions.invoke("send-email", {
      body: params,
    });

    if (error) {
      console.error("Email send failed:", error.message);
      return { success: false, error: error.message };
    }

    if (!data?.success) {
      return { success: false, error: data?.error || "Failed to send email" };
    }

    return { success: true, data: data.data };
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    console.error("Email send failed:", message);
    return { success: false, error: message };
  }
}

/**
 * Get brand name for email messages
 */
function getBrandName(adminBusinessName?: string | null): string {
  return adminBusinessName || "Rexamart GH";
}

// ==========================================
// AUTHENTICATION & ACCOUNT EMAILS
// ==========================================

export async function sendWelcomeEmail(
  email: string,
  userName: string,
  role: "agent" | "admin" | "super_admin",
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  const roleLabel = role === "super_admin" ? "Super Admin" : role === "admin" ? "Admin" : "Agent";
  
  return sendEmail({
    to: email,
    subject: `Welcome to ${brand}!`,
    template: "welcome",
    templateData: {
      userName,
      title: "Welcome aboard!",
      message: `Your ${roleLabel} account has been created successfully. You can now log in and start using the platform.\n\n${
        role === "agent" 
          ? "Contact your administrator if you have any questions or need assistance getting started."
          : "Set up your profile and configure your settings to get the most out of the platform."
      }`,
      buttonText: "Login Now",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/auth`,
    },
  });
}

export async function sendPasswordResetEmail(
  email: string,
  userName: string
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: "Password Reset Requested",
    template: "notification",
    templateData: {
      userName,
      title: "Password Reset",
      message: "A password reset was requested for your account. If you didn't request this, you can safely ignore this email.\n\nIf you did request a password reset, check your email for the official Supabase reset link.",
    },
  });
}

export async function sendAccountApprovalEmail(
  email: string,
  userName: string,
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  return sendEmail({
    to: email,
    subject: `Your ${brand} Account Has Been Approved!`,
    template: "welcome",
    templateData: {
      userName,
      title: "Account Approved!",
      message: `Great news! Your ${brand} account has been approved. You now have full access to the platform and can start transacting.\n\nLog in now to get started!`,
      buttonText: "Login Now",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/auth`,
    },
  });
}

export async function sendAccountSuspensionEmail(
  email: string,
  userName: string,
  reason?: string,
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  return sendEmail({
    to: email,
    subject: `Your ${brand} Account Has Been Suspended`,
    template: "alert",
    templateData: {
      userName,
      title: "Account Suspended",
      message: `Your ${brand} account has been suspended.${reason ? `\n\nReason: ${reason}` : ""}\n\nPlease contact your administrator for more information or to resolve this issue.`,
    },
  });
}

export async function sendSessionRevokedEmail(
  email: string,
  userName: string
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: "Security Alert: Session Revoked",
    template: "alert",
    templateData: {
      userName,
      title: "Session Revoked",
      message: "Your session has been revoked for security reasons. This could be due to:\n\n• A password reset request\n• An administrator action\n• Suspicious activity detected\n\nIf you didn't initiate this, please secure your account immediately by resetting your password.",
      buttonText: "Secure My Account",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/auth`,
    },
  });
}

// ==========================================
// WALLET & FINANCIAL EMAILS
// ==========================================

export async function sendWalletCreditEmail(
  email: string,
  userName: string,
  amount: number,
  newBalance: number,
  reference?: string,
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  return sendEmail({
    to: email,
    subject: `Wallet Credited: GH₵ ${amount.toFixed(2)}`,
    template: "transactional",
    templateData: {
      userName,
      title: "Wallet Credited",
      message: `GH₵ ${amount.toFixed(2)} has been credited to your ${brand} wallet.\n\n• Amount: GH₵ ${amount.toFixed(2)}\n• New Balance: GH₵ ${newBalance.toFixed(2)}${reference ? `\n• Reference: ${reference}` : ""}`,
    },
  });
}

export async function sendLowBalanceEmail(
  email: string,
  userName: string,
  balance: number,
  threshold: number,
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  return sendEmail({
    to: email,
    subject: `Low Balance Alert: GH₵ ${balance.toFixed(2)}`,
    template: "alert",
    templateData: {
      userName,
      title: "Low Balance Warning",
      message: `Your ${brand} wallet balance (GH₵ ${balance.toFixed(2)}) has fallen below your alert threshold of GH₵ ${threshold.toFixed(2)}.\n\nPlease top up your wallet to continue transacting without interruption.`,
      buttonText: "Top Up Now",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/wallet`,
    },
  });
}

export async function sendLargeTransactionEmail(
  email: string,
  userName: string,
  amount: number,
  type: "credit" | "debit",
  reference?: string
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: `Large Transaction Alert: GH₵ ${amount.toFixed(2)} ${type === "credit" ? "Received" : "Sent"}`,
    template: "alert",
    templateData: {
      userName,
      title: "Large Transaction Alert",
      message: `A large transaction has occurred on your account:\n\n• Type: ${type === "credit" ? "Credit (Incoming)" : "Debit (Outgoing)"}\n• Amount: GH₵ ${amount.toFixed(2)}${reference ? `\n• Reference: ${reference}` : ""}\n\nIf you didn't authorize this transaction, please contact support immediately.`,
    },
  });
}

export async function sendCommissionEarnedEmail(
  email: string,
  adminName: string,
  amount: number,
  agentName: string,
  details: string,
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  return sendEmail({
    to: email,
    subject: `Commission Earned: GH₵ ${amount.toFixed(2)}`,
    template: "notification",
    templateData: {
      userName: adminName,
      title: "Commission Earned!",
      message: `You've earned GH₵ ${amount.toFixed(2)} commission from ${agentName}'s sale on ${brand}.\n\n• Details: ${details}\n• Amount: GH₵ ${amount.toFixed(2)}\n\nKeep growing your business!`,
    },
  });
}

// ==========================================
// ORDER EMAILS
// ==========================================

export async function sendRefundConfirmationEmail(
  email: string,
  userName: string,
  amount: number,
  orderRef: string,
  reason?: string,
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  return sendEmail({
    to: email,
    subject: `Refund Processed: GH₵ ${amount.toFixed(2)}`,
    template: "transactional",
    templateData: {
      userName,
      title: "Refund Processed",
      message: `Your refund for order ${orderRef} has been processed.\n\n• Amount: GH₵ ${amount.toFixed(2)}${reason ? `\n• Reason: ${reason}` : ""}\n\nThe amount has been credited back to your ${brand} wallet.`,
    },
  });
}

export async function sendStorefrontOrderEmail(
  agentEmail: string,
  agentName: string,
  orderId: string,
  amount: number,
  customerName: string,
  customerPhone: string,
  productDetails: string,
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  return sendEmail({
    to: agentEmail,
    subject: `New Storefront Order: GH₵ ${amount.toFixed(2)}`,
    template: "notification",
    templateData: {
      userName: agentName,
      title: "New Order Received!",
      message: `You've received a new order on your ${brand} storefront!\n\n• Order ID: ${orderId.slice(0, 8)}...\n• Customer: ${customerName}\n• Phone: ${customerPhone}\n• Product: ${productDetails}\n• Amount: GH₵ ${amount.toFixed(2)}\n\nThe order is being processed automatically.`,
    },
  });
}

// ==========================================
// ADMIN/AGENT MANAGEMENT EMAILS
// ==========================================

export async function sendNewAgentRegistrationEmail(
  adminEmail: string,
  adminName: string,
  agentName: string,
  agentEmail: string,
  agentPhone: string,
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  return sendEmail({
    to: adminEmail,
    subject: `New Agent Registered: ${agentName}`,
    template: "notification",
    templateData: {
      userName: adminName,
      title: "New Agent Registration",
      message: `A new agent has registered under your ${brand} account!\n\n• Name: ${agentName}\n• Email: ${agentEmail}\n• Phone: ${agentPhone}\n\nReview their account in your dashboard.`,
      buttonText: "View Agents",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/user-management`,
    },
  });
}

export async function sendTierChangeEmail(
  email: string,
  userName: string,
  oldTier: string,
  newTier: string,
  adminBusinessName?: string | null
): Promise<EmailResult> {
  const brand = getBrandName(adminBusinessName);
  return sendEmail({
    to: email,
    subject: `Pricing Tier Updated: ${newTier}`,
    template: "notification",
    templateData: {
      userName,
      title: "Pricing Tier Changed",
      message: `Your pricing tier on ${brand} has been updated.\n\n• Previous Tier: ${oldTier}\n• New Tier: ${newTier}\n\nThis change affects your product pricing. Log in to view your updated prices.`,
      buttonText: "View Prices",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/dashboard`,
    },
  });
}

// ==========================================
// SECURITY & GOVERNANCE EMAILS
// ==========================================

export async function sendSuspiciousLoginEmail(
  email: string,
  userName: string,
  deviceInfo: string,
  ipAddress?: string,
  location?: string
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: "Security Alert: New Login Detected",
    template: "alert",
    templateData: {
      userName,
      title: "New Login Detected",
      message: `A login was detected on your account from a new device.\n\n• Device: ${deviceInfo}${ipAddress ? `\n• IP Address: ${ipAddress}` : ""}${location ? `\n• Location: ${location}` : ""}\n\nIf this wasn't you, please secure your account immediately by changing your password.`,
      buttonText: "Secure Account",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/settings`,
    },
  });
}

export async function sendApiKeyCreatedEmail(
  email: string,
  userName: string,
  keyName: string,
  keyPrefix: string
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: "API Key Created",
    template: "notification",
    templateData: {
      userName,
      title: "New API Key Created",
      message: `A new API key has been created for your account.\n\n• Name: ${keyName}\n• Key Prefix: ${keyPrefix}...\n\nKeep your API key secure and never share it publicly. You can manage your keys in the API Settings page.`,
    },
  });
}

export async function sendApiKeyRevokedEmail(
  email: string,
  userName: string,
  keyName: string
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: "API Key Revoked",
    template: "alert",
    templateData: {
      userName,
      title: "API Key Revoked",
      message: `An API key has been revoked from your account.\n\n• Name: ${keyName}\n\nIf you didn't revoke this key, please review your account security immediately.`,
    },
  });
}

export async function send2FAEnabledEmail(
  email: string,
  userName: string
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: "Two-Factor Authentication Enabled",
    template: "notification",
    templateData: {
      userName,
      title: "2FA Enabled",
      message: "Two-factor authentication has been enabled on your account. Your account is now more secure.\n\nMake sure to keep your backup codes in a safe place. You'll need them if you lose access to your authenticator app.",
    },
  });
}

export async function send2FADisabledEmail(
  email: string,
  userName: string
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: "Security Alert: Two-Factor Authentication Disabled",
    template: "alert",
    templateData: {
      userName,
      title: "2FA Disabled",
      message: "Two-factor authentication has been disabled on your account.\n\nIf you didn't disable 2FA, please secure your account immediately by changing your password and re-enabling 2FA.",
      buttonText: "Secure Account",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/settings`,
    },
  });
}

export async function sendMaintenanceScheduledEmail(
  emails: string[],
  scheduledTime: string,
  estimatedDuration: string,
  message?: string
): Promise<EmailResult> {
  return sendEmail({
    to: emails,
    subject: "Scheduled Maintenance Notice",
    template: "notification",
    templateData: {
      title: "Scheduled Maintenance",
      message: `The platform will undergo scheduled maintenance.\n\n• Scheduled Time: ${scheduledTime}\n• Estimated Duration: ${estimatedDuration}${message ? `\n\nDetails: ${message}` : ""}\n\nSome services may be temporarily unavailable during this time. We apologize for any inconvenience.`,
    },
  });
}

// ==========================================
// SUPER ADMIN REPORTS
// ==========================================

export async function sendDailyReconciliationEmail(
  email: string,
  userName: string,
  date: string,
  totalRevenue: number,
  totalCommissions: number,
  discrepancies: number,
  ordersProcessed: number
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: `Daily Report: ${date}`,
    template: "notification",
    templateData: {
      userName,
      title: "Daily Reconciliation Summary",
      message: `Here's your daily summary for ${date}:\n\n• Orders Processed: ${ordersProcessed}\n• Total Revenue: GH₵ ${totalRevenue.toFixed(2)}\n• Total Commissions: GH₵ ${totalCommissions.toFixed(2)}\n• Discrepancies Found: ${discrepancies}\n\nView the full report in your dashboard.`,
      buttonText: "View Report",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/reconciliation`,
    },
  });
}

export async function sendFailedTransactionAlertEmail(
  email: string,
  userName: string,
  transactionId: string,
  amount: number,
  failureReason: string
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: "Failed Transaction Alert",
    template: "alert",
    templateData: {
      userName,
      title: "Transaction Failed",
      message: `A transaction has failed and requires attention.\n\n• Transaction ID: ${transactionId.slice(0, 8)}...\n• Amount: GH₵ ${amount.toFixed(2)}\n• Reason: ${failureReason}\n\nPlease review this transaction in the Order Management console.`,
      buttonText: "View Transaction",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/order-management`,
    },
  });
}

export async function sendStockDepletionEmail(
  email: string,
  userName: string,
  networkName: string,
  currentStock: number,
  threshold: number
): Promise<EmailResult> {
  return sendEmail({
    to: email,
    subject: `Low Stock Alert: ${networkName}`,
    template: "alert",
    templateData: {
      userName,
      title: "Stock Running Low",
      message: `Stock levels for ${networkName} are running low.\n\n• Current Stock: ${currentStock} units\n• Alert Threshold: ${threshold} units\n\nPlease replenish stock to avoid service interruptions.`,
      buttonText: "Manage Stock",
      buttonUrl: `${typeof window !== "undefined" ? window.location.origin : ""}/stock`,
    },
  });
}
