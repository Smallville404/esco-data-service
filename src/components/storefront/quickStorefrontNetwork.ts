import mtnLogo from "@/assets/networks/mtn.svg";
import telecelLogo from "@/assets/networks/telecel.svg";
import atLogo from "@/assets/networks/at.svg";

export function getNetworkLogo(networkName: string): string {
  const normalized = networkName?.toLowerCase().trim() || "";
  if (normalized.includes("mtn") || normalized.includes("afa")) return mtnLogo;
  if (normalized.includes("telecel")) return telecelLogo;
  if (
    normalized.includes("at") ||
    normalized.includes("airteltigo") ||
    normalized.includes("bigtime") ||
    normalized.includes("ishare")
  ) {
    return atLogo;
  }
  return mtnLogo;
}
