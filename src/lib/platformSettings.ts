import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { APP_NAME } from "@/lib/branding";
import {
  resolvePlatformLiveAnnouncement,
  type PlatformLiveAnnouncement,
} from "@/lib/platformLiveAnnouncement";
import { resolvePlatformUserUpdate, type PlatformUserUpdate } from "@/lib/platformUserUpdate";

/** Settings exposed to the app (UI + runtime). Super admins can read/write all keys. */
export const WIRED_PLATFORM_SETTING_KEYS = [
  "admin_approval_required",
  "registration_code_required",
  "storefront_payment_gateway",
  "paystack_fee_percentage",
  "manual_topup_momo",
  "minimum_topup_amount",
  "minimum_commission_payout",
  "global_popup_enabled",
  "global_popup_title",
  "global_popup_message",
  "platform_user_update",
  "platform_live_announcement",
  "super_admin_support_name",
  "super_admin_support_avatar",
  "whatsapp_group_link",
  "default_platform_name",
  "default_support_phone",
  "maintenance_mode",
  "maintenance_message",
] as const;

export type WiredPlatformSettingKey = (typeof WIRED_PLATFORM_SETTING_KEYS)[number];

export const PLATFORM_DEFAULTS_QUERY_KEY = ["platform-defaults"] as const;

export function parseSettingBoolean(value: unknown, fallback = false): boolean {
  if (value === true || value === "true") return true;
  if (value === false || value === "false") return false;
  return fallback;
}

export async function fetchRegistrationCodeRequired(): Promise<boolean> {
  const { data, error } = await supabase
    .from("platform_settings")
    .select("value")
    .eq("key", "registration_code_required")
    .maybeSingle();

  if (error) throw error;
  return parseSettingBoolean(data?.value, true);
}

export async function savePlatformSetting(
  key: string,
  value: Json,
  description?: string,
): Promise<void> {
  const row: { key: string; value: Json; description?: string } = { key, value };
  if (description) row.description = description;

  const { data, error } = await supabase
    .from("platform_settings")
    .upsert(row, { onConflict: "key" })
    .select("key, value")
    .single();

  if (error) throw error;
  if (!data) throw new Error("Setting was not saved. Check that you have super admin access.");
}

export function parseSettingNumber(value: unknown, fallback: number): number {
  if (typeof value === "number" && !Number.isNaN(value)) return value;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

export function parseSettingString(value: unknown, fallback = ""): string {
  if (typeof value === "string") return value;
  if (value == null) return fallback;
  const s = String(value);
  return s === "undefined" || s === "null" ? fallback : s;
}

export function parseMomoAccount(value: unknown): { name: string; number: string } | null {
  if (!value || typeof value !== "object") return null;
  const o = value as Record<string, unknown>;
  if ("number" in o && "name" in o) {
    return { number: String(o.number), name: String(o.name) };
  }
  return null;
}

export async function fetchPlatformSettingsMap(
  keys: readonly string[] = WIRED_PLATFORM_SETTING_KEYS
): Promise<Record<string, Json>> {
  const { data, error } = await supabase
    .from("platform_settings")
    .select("key, value")
    .in("key", [...keys]);
  if (error) throw error;
  const map: Record<string, Json> = {};
  data?.forEach((row) => {
    map[row.key] = row.value;
  });
  return map;
}

export interface PlatformDefaults {
  platformName: string;
  supportPhone: string;
  whatsappGroupLink: string;
  adminApprovalRequired: boolean;
  registrationCodeRequired: boolean;
  minimumTopupAmount: number;
  paymentGateway: string;
  paystackFeePercentage: number;
  manualTopupMomo: { name: string; number: string } | null;
  globalPopupEnabled: boolean;
  globalPopupTitle: string;
  globalPopupMessage: string;
  platformUserUpdate: PlatformUserUpdate;
  platformLiveAnnouncement: PlatformLiveAnnouncement;
  supportChatName: string;
  supportChatAvatar: string;
}

export function mapToPlatformDefaults(raw: Record<string, Json>): PlatformDefaults {
  const platformUserUpdate = resolvePlatformUserUpdate(raw);
  const platformLiveAnnouncement = resolvePlatformLiveAnnouncement(raw);
  return {
    platformName: parseSettingString(raw.default_platform_name, APP_NAME) || APP_NAME,
    supportPhone: parseSettingString(raw.default_support_phone, ""),
    whatsappGroupLink: parseSettingString(raw.whatsapp_group_link, ""),
    adminApprovalRequired: parseSettingBoolean(raw.admin_approval_required, true),
    registrationCodeRequired: parseSettingBoolean(raw.registration_code_required, true),
    minimumTopupAmount: parseSettingNumber(raw.minimum_topup_amount, 50),
    minimumCommissionPayout: parseSettingNumber(raw.minimum_commission_payout, 20),
    paymentGateway: parseSettingString(raw.storefront_payment_gateway, "moolre") || "moolre",
    paystackFeePercentage: parseSettingNumber(raw.paystack_fee_percentage, 1.95),
    manualTopupMomo: parseMomoAccount(raw.manual_topup_momo),
    globalPopupEnabled:
      (platformUserUpdate.enabled && platformUserUpdate.showModal) ||
      (platformLiveAnnouncement.enabled && platformLiveAnnouncement.message.trim().length > 0),
    globalPopupTitle:
      platformLiveAnnouncement.title ||
      platformUserUpdate.title ||
      parseSettingString(raw.global_popup_title, "System Announcement"),
    globalPopupMessage:
      platformLiveAnnouncement.message ||
      platformUserUpdate.message ||
      parseSettingString(raw.global_popup_message, ""),
    platformUserUpdate,
    platformLiveAnnouncement,
    supportChatName: parseSettingString(raw.super_admin_support_name, "Rexamart GH"),
    supportChatAvatar: parseSettingString(raw.super_admin_support_avatar, ""),
  };
}
