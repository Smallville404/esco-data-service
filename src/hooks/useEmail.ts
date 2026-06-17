import { supabase } from "@/integrations/supabase/client";
import { useState } from "react";
import { toast } from "sonner";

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

export interface UseEmailReturn {
  sendEmail: (params: SendEmailParams) => Promise<{ success: boolean; error?: string }>;
  isLoading: boolean;
}

export const useEmail = (): UseEmailReturn => {
  const [isLoading, setIsLoading] = useState(false);

  const sendEmail = async (params: SendEmailParams): Promise<{ success: boolean; error?: string }> => {
    setIsLoading(true);

    try {
      const { data, error } = await supabase.functions.invoke("send-email", {
        body: params,
      });

      if (error) {
        console.error("Email send error:", error);
        return { success: false, error: error.message };
      }

      if (!data?.success) {
        return { success: false, error: data?.error || "Failed to send email" };
      }

      return { success: true };
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Failed to send email";
      console.error("Email send exception:", err);
      return { success: false, error: errorMessage };
    } finally {
      setIsLoading(false);
    }
  };

  return { sendEmail, isLoading };
};

// Utility function for sending emails without the hook (for use in non-component contexts)
export const sendEmailDirect = async (params: SendEmailParams): Promise<{ success: boolean; error?: string; data?: unknown }> => {
  try {
    const { data, error } = await supabase.functions.invoke("send-email", {
      body: params,
    });

    if (error) {
      console.error("Email send error:", error);
      return { success: false, error: error.message };
    }

    if (!data?.success) {
      return { success: false, error: data?.error || "Failed to send email" };
    }

    return { success: true, data: data.data };
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Failed to send email";
    console.error("Email send exception:", err);
    return { success: false, error: errorMessage };
  }
};

// Helper for common notification patterns
export const emailHelpers = {
  sendWelcomeEmail: (to: string, userName: string, customMessage?: string) =>
    sendEmailDirect({
      to,
      subject: "Welcome to Rexamart GH!",
      template: "welcome",
      templateData: {
        userName,
        title: "Welcome aboard!",
        message: customMessage || "Thank you for joining Rexamart GH. We're excited to have you!",
      },
    }),

  sendAlertEmail: (to: string | string[], title: string, message: string, userName?: string) =>
    sendEmailDirect({
      to,
      subject: `Alert: ${title}`,
      template: "alert",
      templateData: { userName, title, message },
    }),

  sendNotification: (to: string | string[], subject: string, message: string, userName?: string) =>
    sendEmailDirect({
      to,
      subject,
      template: "notification",
      templateData: { userName, message },
    }),

  sendTransactional: (
    to: string,
    subject: string,
    message: string,
    options?: { userName?: string; buttonText?: string; buttonUrl?: string }
  ) =>
    sendEmailDirect({
      to,
      subject,
      template: "transactional",
      templateData: {
        userName: options?.userName,
        message,
        buttonText: options?.buttonText,
        buttonUrl: options?.buttonUrl,
      },
    }),
};
