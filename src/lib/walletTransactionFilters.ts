/** Fields used to decide if a row belongs on the main wallet ledger (not commission / storefront). */
export type WalletLedgerTx = {
  type: string;
  source?: string | null;
  reference?: string | null;
  description?: string | null;
};

/** Storefront sales and commission credits use commission balance — hide from main wallet history. */
export function isMainWalletLedgerTransaction(tx: WalletLedgerTx): boolean {
  const source = (tx.source || "").toLowerCase();
  const ref = (tx.reference || "").toLowerCase();
  const desc = (tx.description || "").toLowerCase();

  if (source === "storefront") return false;
  if (tx.type === "commission") return false;

  if (
    ref.startsWith("sf_comm_") ||
    ref.startsWith("sf_admin_comm_") ||
    ref.startsWith("sf_gp_comm_") ||
    ref.startsWith("sf_rev_")
  ) {
    return false;
  }

  if (desc.includes("storefront order") || desc.includes("commission earned")) {
    return false;
  }

  if (
    desc.includes("commission") &&
    (ref.includes("sf_comm") || ref.includes("comm_") || desc.includes("storefront"))
  ) {
    return false;
  }

  return true;
}
