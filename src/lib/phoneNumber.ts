import type { SupabaseClient } from "@supabase/supabase-js";

/** Normalize Ghana mobile numbers to +233XXXXXXXXX. */
export function normalizeGhanaPhone(value: string): string {
  const digits = value.replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("233")) return `+${digits}`;
  if (digits.startsWith("0")) return `+233${digits.slice(1)}`;
  if (digits.length === 9) return `+233${digits}`;
  return `+233${digits.slice(-9)}`;
}

export function isValidGhanaPhone(value: string): boolean {
  return /^\+233[0-9]{9}$/.test(normalizeGhanaPhone(value));
}

/** International digits for wa.me links (e.g. 233241234567). */
export function toWhatsAppWaMeDigits(value: string): string {
  if (!value.trim()) return "";
  const normalized = normalizeGhanaPhone(value);
  return normalized.replace(/\D/g, "");
}

export function buildWhatsAppChatUrl(phone: string, message?: string): string | null {
  const digits = toWhatsAppWaMeDigits(phone);
  if (digits.length < 11) return null;
  const base = `https://wa.me/${digits}`;
  if (message?.trim()) {
    return `${base}?text=${encodeURIComponent(message)}`;
  }
  return base;
}

/** Ensure community invite links open externally, not as site-relative paths. */
export function normalizeWhatsAppCommunityLink(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^(chat\.whatsapp\.com|wa\.me|api\.whatsapp\.com|www\.)/i.test(trimmed)) {
    return `https://${trimmed.replace(/^www\./i, "")}`;
  }
  if (trimmed.includes("whatsapp.com") || trimmed.includes("wa.me")) {
    return `https://${trimmed}`;
  }
  return null;
}

export function openWhatsAppChat(phone: string, message?: string): boolean {
  const url = buildWhatsAppChatUrl(phone, message);
  if (!url) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}

export function openWhatsAppCommunityLink(link: string): boolean {
  const url = normalizeWhatsAppCommunityLink(link);
  if (!url) return false;
  window.open(url, "_blank", "noopener,noreferrer");
  return true;
}

export async function assertPhoneNumberAvailable(
  supabase: SupabaseClient,
  phone: string,
  userId: string,
): Promise<void> {
  const normalized = normalizeGhanaPhone(phone);
  if (!normalized) return;

  const { data, error } = await supabase.rpc("check_phone_number_available", {
    p_phone: normalized,
    p_user_id: userId,
  });

  if (error) throw error;
  if (!data) {
    throw new Error("This phone number is already registered to another account.");
  }
}

/** Sign-up check — works for anonymous users (bypasses profiles RLS). */
export async function isPhoneNumberRegistered(
  supabase: SupabaseClient,
  phone: string,
): Promise<boolean> {
  const { data, error } = await supabase.rpc("resolve_login_email_by_phone", {
    p_phone: phone,
  });

  if (error) {
    throw new Error(error.message || "Unable to verify phone number.");
  }

  const result = data as { found?: boolean; error?: string } | null;
  if (result?.error) {
    throw new Error(result.error);
  }

  return Boolean(result?.found);
}
