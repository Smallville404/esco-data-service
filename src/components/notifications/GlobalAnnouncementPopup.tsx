import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import { PlatformUserUpdateModal } from "./PlatformUserUpdateModal";

/** Merchant-facing platform update modal (replaces legacy global popup). */
export function GlobalAnnouncementPopup() {
  const { platformUserUpdate } = usePlatformDefaults();
  return <PlatformUserUpdateModal update={platformUserUpdate} />;
}
