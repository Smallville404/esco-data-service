/** Hubnet AT/iShare reference — matches WordPress TIGO_{8-char} pattern. */
export function hubnetIshareReference(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `TIGO_${hex.slice(0, 8)}`;
}
