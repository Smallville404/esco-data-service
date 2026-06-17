import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Stable 4-digit merchant ID derived from a user UUID. */
export function formatMerchantId(userId: string | undefined | null): string {
  if (!userId) return "0000";
  let hash = 0;
  for (let i = 0; i < userId.length; i++) {
    hash = (hash * 31 + userId.charCodeAt(i)) >>> 0;
  }
  return String(hash % 10000).padStart(4, "0");
}
