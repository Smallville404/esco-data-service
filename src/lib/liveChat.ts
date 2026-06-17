import { supabase } from "@/integrations/supabase/client";

export type LiveChatRole = "super_admin" | "admin" | "agent";

/** Platform user = merchant account that contacts support admins */
export function isPlatformChatUser(role: string | null | undefined) {
  return role === "admin" || role === "agent";
}

export function isPlatformChatAdmin(role: string | null | undefined) {
  return role === "super_admin";
}

export interface LiveChatTopic {
  id: string;
  label: string;
  starter: string;
}

export interface SupportFaqItem {
  id: string;
  question: string;
  answer: string;
}

export const SUPPORT_FAQ: SupportFaqItem[] = [
  {
    id: "topup",
    question: "How do I top up my wallet?",
    answer: "Go to Top Up Wallet, choose manual MoMo or online payment, and follow the steps. Credits usually reflect within a few minutes.",
  },
  {
    id: "order-pending",
    question: "Why is my order still pending?",
    answer: "Most bundles deliver in seconds. If it stays pending for long, open live chat with your topic “Order problem” and share the order reference.",
  },
  {
    id: "approval",
    question: "How long does account approval take?",
    answer: "Approval is reviewed by platform admins. You can message support with topic “Account approval” for an update.",
  },
  {
    id: "store",
    question: "How do I set up my store or API?",
    answer: "Open Store Settings for your storefront link, or API Management for keys and documentation.",
  },
  {
    id: "commission",
    question: "When do I receive commissions?",
    answer: "Commissions accrue on qualifying orders. Check Commissions in the sidebar for balances and payout status.",
  },
];

export const LIVE_CHAT_TOPICS: LiveChatTopic[] = [
  {
    id: "wallet",
    label: "Wallet / Top-up",
    starter: "I need help with a wallet top-up or balance issue.",
  },
  {
    id: "order",
    label: "Order problem",
    starter: "I have an issue with a data order (failed, pending, or wrong bundle).",
  },
  {
    id: "approval",
    label: "Account approval",
    starter: "I need help with my account approval or activation status.",
  },
  {
    id: "pricing",
    label: "Pricing / packages",
    starter: "I have a question about data package pricing.",
  },
  {
    id: "storefront",
    label: "Store / API",
    starter: "I need help with my storefront or API integration.",
  },
  {
    id: "login",
    label: "Login / password",
    starter: "I cannot log in or need to reset my password.",
  },
  {
    id: "commission",
    label: "Commission / profits",
    starter: "I need help with commissions or profit reports.",
  },
  {
    id: "other",
    label: "Something else",
    starter: "I need help with something else on the platform.",
  },
];

export const CHAT_ATTACHMENT_BUCKET = "chat-attachments";
export const CHAT_ATTACHMENT_MAX_BYTES = 5 * 1024 * 1024;
export const CHAT_ATTACHMENT_ACCEPT =
  "image/jpeg,image/png,image/webp,image/gif,application/pdf";

export function formatTopicMessage(topic: LiveChatTopic, detail?: string) {
  const body = detail?.trim() || topic.starter;
  return `[${topic.label}] ${body}`;
}

export function isImageAttachment(url: string) {
  return /\.(jpe?g|png|gif|webp)(\?|$)/i.test(url);
}

export async function uploadChatAttachment(file: File, userId: string): Promise<string> {
  if (file.size > CHAT_ATTACHMENT_MAX_BYTES) {
    throw new Error("File must be 5 MB or smaller.");
  }

  const safeName = file.name.replace(/[^\w.\-]+/g, "_").slice(0, 80);
  const path = `${userId}/${Date.now()}-${safeName}`;

  const { error } = await supabase.storage.from(CHAT_ATTACHMENT_BUCKET).upload(path, file, {
    cacheControl: "3600",
    upsert: false,
  });
  if (error) throw error;

  const { data } = supabase.storage.from(CHAT_ATTACHMENT_BUCKET).getPublicUrl(path);
  return data.publicUrl;
}
