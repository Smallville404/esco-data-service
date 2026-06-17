import mtnIcon from "@/assets/networks/mtn.svg";
import telecelIcon from "@/assets/networks/telecel.svg";
import atIcon from "@/assets/networks/at.svg";

export interface DataPlanWithNetwork {
  id: string;
  network_id: string;
  size_gb: number;
  base_price: number;
  is_active: boolean;
  networks: {
    id: string;
    name: string;
    is_active: boolean;
  };
}

export interface BulkOrder {
  id: string;
  phoneNumber: string;
  sizeGb: number;
  price: number;
  planId: string;
  networkId: string;
  status: "pending" | "valid" | "invalid";
  error?: string;
}

export interface CostBreakdown {
  price: number;
  fee: number;
  total: number;
}

export interface NetworkTab {
  id: string;
  name: string;
  icon: string;
}

export interface MismatchWarning {
  phone: string;
  detected: string;
  target: string;
}

// Network icons mapping
export const networkIcons: Record<string, string> = {
  mtn: mtnIcon,
  telecel: telecelIcon,
  at: atIcon,
  ishare: atIcon,
  bigtime: atIcon,
};

// Predefined network tabs
export const NETWORK_TABS: NetworkTab[] = [
  { id: "mtn", name: "MTN", icon: mtnIcon },
  { id: "telecel", name: "Telecel", icon: telecelIcon },
  { id: "ishare", name: "Ishare", icon: atIcon },
  { id: "bigtime", name: "Bigtime", icon: atIcon },
];

// Resolve an icon from a network name/id with fuzzy matching
export function getNetworkIcon(
  net?: { name?: string | null; id?: string | null },
  fallbackId?: string
): string | undefined {
  const name = net?.name?.toLowerCase() || net?.id?.toLowerCase() || "";
  if (networkIcons[name]) return networkIcons[name];
  if (name.includes("mtn")) return networkIcons.mtn;
  if (name.includes("telecel") || name.includes("vodafone")) return networkIcons.telecel;
  if (name.includes("at") || name.includes("airteltigo") || name.includes("tigo")) return networkIcons.at;
  if (fallbackId && networkIcons[fallbackId]) return networkIcons[fallbackId];
  return undefined;
}

// Network detection helper
export function detectNetwork(phone: string): string | null {
  const cleaned = phone.replace(/[^0-9]/g, "");
  const prefix = cleaned.substring(0, 3);
  const mtnPrefixes = ["024", "054", "055", "053", "025", "059"];
  const telecelPrefixes = ["020", "050"];
  const atPrefixes = ["027", "026", "056", "057"];

  if (mtnPrefixes.includes(prefix)) return "mtn";
  if (telecelPrefixes.includes(prefix)) return "telecel";
  if (atPrefixes.includes(prefix)) return "at";
  return null;
}

export function isNetworkCompatible(
  detected: string | null,
  selectedTab: string,
  selectedName?: string | null
): boolean {
  if (!detected) return true;
  const target = (selectedName || selectedTab || "").toLowerCase();
  const detectedLower = detected.toLowerCase();

  // AT, iShare, and Bigtime are all AirtelTigo — treat as compatible
  const atFamily = ["at", "ishare", "bigtime", "airteltigo", "tigo"];
  if (atFamily.some((k) => target.includes(k)) && atFamily.some((k) => detectedLower.includes(k))) {
    return true;
  }

  return target.includes(detectedLower);
}

export function validatePhone(phone: string): boolean {
  const cleaned = phone.replace(/[^0-9]/g, "");
  return /^0\d{9}$/.test(cleaned);
}
