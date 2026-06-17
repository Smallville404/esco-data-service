import type { Json } from "@/integrations/supabase/types";

export type PlatformUpdateType = "info" | "promo" | "warning" | "maintenance" | "feature";

export type PlatformUpdateAudience = "all_users" | "admins_only" | "pending_only";

export type PlatformUpdateButtonAction =
  | "dismiss"
  | "external_link"
  | "internal_page"
  | "whatsapp"
  | "topup";

export interface PlatformUpdateButton {
  enabled: boolean;
  label: string;
  action: PlatformUpdateButtonAction;
  target: string;
}

export interface PlatformUserUpdate {
  enabled: boolean;
  revision: string;
  type: PlatformUpdateType;
  title: string;
  message: string;
  showLiveBar: boolean;
  showModal: boolean;
  audience: PlatformUpdateAudience;
  dismissible: boolean;
  primaryButton: PlatformUpdateButton;
  secondaryButton: PlatformUpdateButton;
}

export const PLATFORM_USER_UPDATE_KEY = "platform_user_update";

export const UPDATE_TYPE_OPTIONS: { value: PlatformUpdateType; label: string; hint: string }[] = [
  { value: "info", label: "Info", hint: "General news" },
  { value: "promo", label: "Promotion", hint: "Offers & deals" },
  { value: "feature", label: "New feature", hint: "Product updates" },
  { value: "warning", label: "Warning", hint: "Important notice" },
  { value: "maintenance", label: "Maintenance", hint: "Downtime or changes" },
];

export const UPDATE_AUDIENCE_OPTIONS: { value: PlatformUpdateAudience; label: string }[] = [
  { value: "all_users", label: "All merchants" },
  { value: "admins_only", label: "Approved merchants only" },
  { value: "pending_only", label: "Pending approval only" },
];

export const BUTTON_ACTION_OPTIONS: { value: PlatformUpdateButtonAction; label: string; hint: string }[] = [
  { value: "dismiss", label: "Dismiss only", hint: "Closes the update" },
  { value: "internal_page", label: "Open app page", hint: "Navigate inside the app" },
  { value: "external_link", label: "Open external link", hint: "Opens in a new tab" },
  { value: "whatsapp", label: "Open WhatsApp", hint: "Uses support WhatsApp link from settings" },
  { value: "topup", label: "Go to wallet top-up", hint: "Shortcut to /deposits" },
];

export const INTERNAL_PAGE_OPTIONS = [
  { value: "/purchase", label: "Buy Data (/purchase)" },
  { value: "/deposits", label: "Top Up Wallet (/deposits)" },
  { value: "/wallet", label: "My Wallet (/wallet)" },
  { value: "/history", label: "Order History (/history)" },
  { value: "/my-storefront", label: "Store Settings (/my-storefront)" },
  { value: "/admin-commissions", label: "Commissions (/admin-commissions)" },
  { value: "/settings", label: "Account Settings (/settings)" },
  { value: "/products/afa", label: "AFA Registration (/products/afa)" },
  { value: "/results-checker", label: "Results Checker (/results-checker)" },
];

export const UPDATE_TYPE_STYLES: Record<
  PlatformUpdateType,
  { badge: string; accent: string; iconBg: string }
> = {
  info: {
    badge: "bg-sky-500/15 text-sky-700 dark:text-sky-300",
    accent: "text-sky-600",
    iconBg: "bg-sky-500",
  },
  promo: {
    badge: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
    accent: "text-emerald-600",
    iconBg: "bg-emerald-500",
  },
  feature: {
    badge: "bg-[#f97316]/15 text-[#f97316]",
    accent: "text-[#f97316]",
    iconBg: "bg-[#f97316]",
  },
  warning: {
    badge: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
    accent: "text-amber-600",
    iconBg: "bg-amber-500",
  },
  maintenance: {
    badge: "bg-rose-500/15 text-rose-700 dark:text-rose-300",
    accent: "text-rose-600",
    iconBg: "bg-rose-500",
  },
};

const defaultButton = (label: string, action: PlatformUpdateButtonAction, target = ""): PlatformUpdateButton => ({
  enabled: true,
  label,
  action,
  target,
});

export const DEFAULT_PLATFORM_USER_UPDATE: PlatformUserUpdate = {
  enabled: false,
  revision: "",
  type: "info",
  title: "",
  message: "",
  showLiveBar: false,
  showModal: true,
  audience: "all_users",
  dismissible: true,
  primaryButton: defaultButton("Got it", "dismiss"),
  secondaryButton: { enabled: false, label: "Learn more", action: "internal_page", target: "/purchase" },
};

function parseButton(raw: unknown, fallback: PlatformUpdateButton): PlatformUpdateButton {
  if (!raw || typeof raw !== "object") return fallback;
  const o = raw as Record<string, unknown>;
  const action = BUTTON_ACTION_OPTIONS.some((a) => a.value === o.action)
    ? (o.action as PlatformUpdateButtonAction)
    : fallback.action;
  return {
    enabled: o.enabled === true || o.enabled === "true",
    label: typeof o.label === "string" ? o.label : fallback.label,
    action,
    target: typeof o.target === "string" ? o.target : fallback.target,
  };
}

export function parsePlatformUserUpdate(raw: unknown): PlatformUserUpdate {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PLATFORM_USER_UPDATE };
  const o = raw as Record<string, unknown>;
  const type = UPDATE_TYPE_OPTIONS.some((t) => t.value === o.type)
    ? (o.type as PlatformUpdateType)
    : "info";
  const audience = UPDATE_AUDIENCE_OPTIONS.some((a) => a.value === o.audience)
    ? (o.audience as PlatformUpdateAudience)
    : "all_users";

  return {
    enabled: o.enabled === true || o.enabled === "true",
    revision: typeof o.revision === "string" ? o.revision : "",
    type,
    title: typeof o.title === "string" ? o.title : "",
    message: typeof o.message === "string" ? o.message : "",
    showLiveBar: o.showLiveBar !== false && o.showLiveBar !== "false",
    showModal: o.showModal !== false && o.showModal !== "false",
    audience,
    dismissible: o.dismissible !== false && o.dismissible !== "false",
    primaryButton: parseButton(o.primaryButton, DEFAULT_PLATFORM_USER_UPDATE.primaryButton),
    secondaryButton: parseButton(o.secondaryButton, DEFAULT_PLATFORM_USER_UPDATE.secondaryButton),
  };
}

/** Legacy global_popup_* keys → unified update shape */
export function platformUserUpdateFromLegacy(raw: Record<string, Json>): PlatformUserUpdate {
  const enabled =
    raw.global_popup_enabled === true || raw.global_popup_enabled === "true";
  const title = typeof raw.global_popup_title === "string" ? raw.global_popup_title : "";
  const message = typeof raw.global_popup_message === "string" ? raw.global_popup_message : "";
  if (!enabled && !title && !message) return { ...DEFAULT_PLATFORM_USER_UPDATE };

  return {
    ...DEFAULT_PLATFORM_USER_UPDATE,
    enabled,
    title,
    message,
    revision: "legacy",
  };
}

export function resolvePlatformUserUpdate(raw: Record<string, Json>): PlatformUserUpdate {
  if (raw[PLATFORM_USER_UPDATE_KEY] != null) {
    return parsePlatformUserUpdate(raw[PLATFORM_USER_UPDATE_KEY]);
  }
  return platformUserUpdateFromLegacy(raw);
}

export function serializePlatformUserUpdate(update: PlatformUserUpdate): PlatformUserUpdate {
  return {
    ...update,
    revision: update.revision || new Date().toISOString(),
  };
}

export function userMatchesUpdateAudience(
  audience: PlatformUpdateAudience,
  role: string | null | undefined,
  isApproved: boolean | null | undefined
): boolean {
  if (role === "super_admin") return false;
  if (audience === "all_users") return role === "admin";
  if (audience === "admins_only") return role === "admin" && isApproved === true;
  if (audience === "pending_only") return role === "admin" && isApproved !== true;
  return false;
}

export function getDismissStorageKey(revision: string) {
  return `platform-user-update-dismissed:${revision || "none"}`;
}

export function resolveButtonTarget(
  button: PlatformUpdateButton,
  whatsappGroupLink?: string
): string | null {
  switch (button.action) {
    case "dismiss":
      return null;
    case "topup":
      return "/deposits";
    case "whatsapp":
      return button.target.trim() || whatsappGroupLink || "";
    case "internal_page":
      return button.target.trim() || "/dashboard";
    case "external_link":
      return button.target.trim();
    default:
      return null;
  }
}
