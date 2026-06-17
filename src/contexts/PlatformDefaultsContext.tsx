import React, { createContext, useContext } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  fetchPlatformSettingsMap,
  mapToPlatformDefaults,
  PLATFORM_DEFAULTS_QUERY_KEY,
  type PlatformDefaults,
} from "@/lib/platformSettings";
import { APP_NAME } from "@/lib/branding";
import { DEFAULT_PLATFORM_LIVE_ANNOUNCEMENT } from "@/lib/platformLiveAnnouncement";
import { DEFAULT_PLATFORM_USER_UPDATE } from "@/lib/platformUserUpdate";

const FALLBACK_DEFAULTS: PlatformDefaults = {
  platformName: APP_NAME,
  supportPhone: "",
  whatsappGroupLink: "",
  adminApprovalRequired: true,
  minimumTopupAmount: 50,
  minimumCommissionPayout: 20,
  paymentGateway: "moolre",
  paystackFeePercentage: 1.95,
  manualTopupMomo: null,
  globalPopupEnabled: false,
  globalPopupTitle: "System Announcement",
  globalPopupMessage: "",
  platformUserUpdate: DEFAULT_PLATFORM_USER_UPDATE,
  platformLiveAnnouncement: DEFAULT_PLATFORM_LIVE_ANNOUNCEMENT,
  supportChatName: "Rexamart GH",
  supportChatAvatar: "",
};

const PlatformDefaultsContext = createContext<PlatformDefaults>(FALLBACK_DEFAULTS);

export function PlatformDefaultsProvider({ children }: { children: React.ReactNode }) {
  const { data = FALLBACK_DEFAULTS } = useQuery({
    queryKey: PLATFORM_DEFAULTS_QUERY_KEY,
    queryFn: async () => mapToPlatformDefaults(await fetchPlatformSettingsMap()),
    staleTime: 2 * 60 * 1000,
  });

  return (
    <PlatformDefaultsContext.Provider value={data}>{children}</PlatformDefaultsContext.Provider>
  );
}

export function usePlatformDefaults() {
  return useContext(PlatformDefaultsContext);
}
