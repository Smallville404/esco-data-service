import type { Json } from "@/integrations/supabase/types";
import {
  parsePlatformUserUpdate,
  UPDATE_AUDIENCE_OPTIONS,
  type PlatformUpdateAudience,
} from "@/lib/platformUserUpdate";

export interface PlatformLiveAnnouncement {
  enabled: boolean;
  title: string;
  message: string;
  audience: PlatformUpdateAudience;
}

export const PLATFORM_LIVE_ANNOUNCEMENT_KEY = "platform_live_announcement";

export const DEFAULT_PLATFORM_LIVE_ANNOUNCEMENT: PlatformLiveAnnouncement = {
  enabled: false,
  title: "",
  message: "",
  audience: "all_users",
};

export function parsePlatformLiveAnnouncement(raw: unknown): PlatformLiveAnnouncement {
  if (!raw || typeof raw !== "object") return { ...DEFAULT_PLATFORM_LIVE_ANNOUNCEMENT };
  const o = raw as Record<string, unknown>;
  const audience = UPDATE_AUDIENCE_OPTIONS.some((a) => a.value === o.audience)
    ? (o.audience as PlatformUpdateAudience)
    : "all_users";

  return {
    enabled: o.enabled === true || o.enabled === "true",
    title: typeof o.title === "string" ? o.title : "",
    message: typeof o.message === "string" ? o.message : "",
    audience,
  };
}

function liveAnnouncementFromLegacy(raw: Record<string, Json>): PlatformLiveAnnouncement {
  const enabled =
    raw.global_popup_enabled === true || raw.global_popup_enabled === "true";
  const title = typeof raw.global_popup_title === "string" ? raw.global_popup_title : "";
  const message = typeof raw.global_popup_message === "string" ? raw.global_popup_message : "";
  if (!enabled && !title && !message) return { ...DEFAULT_PLATFORM_LIVE_ANNOUNCEMENT };

  return { enabled, title, message, audience: "all_users" };
}

/** Resolve live bar config: dedicated key → user update bar fields → legacy popup keys */
export function resolvePlatformLiveAnnouncement(raw: Record<string, Json>): PlatformLiveAnnouncement {
  if (raw[PLATFORM_LIVE_ANNOUNCEMENT_KEY] != null) {
    return parsePlatformLiveAnnouncement(raw[PLATFORM_LIVE_ANNOUNCEMENT_KEY]);
  }

  if (raw.platform_user_update != null) {
    const update = parsePlatformUserUpdate(raw.platform_user_update);
    if (update.showLiveBar && (update.enabled || update.title || update.message)) {
      return {
        enabled: update.enabled,
        title: update.title,
        message: update.message,
        audience: update.audience,
      };
    }
  }

  return liveAnnouncementFromLegacy(raw);
}
