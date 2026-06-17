export function adjustBrightness(hex: string, steps: number): string {
  let normalized = hex.replace("#", "");
  if (normalized.length === 3) {
    normalized = normalized
      .split("")
      .map((c) => c + c)
      .join("");
  }
  const clamp = (n: number) => Math.max(0, Math.min(255, n));
  const r = clamp(parseInt(normalized.slice(0, 2), 16) + steps);
  const g = clamp(parseInt(normalized.slice(2, 4), 16) + steps);
  const b = clamp(parseInt(normalized.slice(4, 6), 16) + steps);
  return `#${[r, g, b].map((n) => n.toString(16).padStart(2, "0")).join("")}`;
}

export function networkDisplayName(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("mtn") && !lower.includes("afa")) return "MTN";
  if (lower.includes("telecel")) return "Telecel";
  if (lower.includes("bigtime")) return "AT Bigtime";
  if (lower.includes("ishare") || lower.includes("instant")) return "AT Ishare";
  if (lower.includes("afa")) return "AFA Register";
  return name.replace(/ Data Bundle$/i, "").trim();
}

export function networkBrandKey(name: string): string {
  const lower = name.toLowerCase();
  if (lower.includes("mtn") || lower.includes("afa")) return "mtn";
  if (lower.includes("telecel")) return "telecel";
  if (lower.includes("ishare") || lower.includes("instant") || lower.includes("bigtime") || lower.includes("airteltigo")) {
    return lower.includes("bigtime") ? "at-red" : "at-blue";
  }
  return "default";
}

export function formatPriceRange(prices: number[]): string {
  const valid = prices.filter((p) => p > 0);
  if (!valid.length) return "See bundles";
  const min = Math.min(...valid);
  const max = Math.max(...valid);
  const fmt = (n: number) => `GHS ${n.toFixed(2)}`;
  return min === max ? fmt(min) : `${fmt(min)} – ${fmt(max)}`;
}

/** True for MTN/Telecel/AT data networks — excludes AFA and other non-bundle products. */
export function isDataBundleNetwork(name: string): boolean {
  return !/\bafa\b/i.test(name);
}

export type QuickStoreTab = "bundles" | "services" | "history" | "products";
