/** AFA registrations belong on /afa-registration only, not order history. */
export function isAfaWalletTransaction(order: { reference?: string | null }): boolean {
  const ref = (order.reference ?? "").toUpperCase();
  return ref.startsWith("AFA-") || ref.startsWith("AFA_");
}

const PENDING_ORDER_STATUSES = new Set(["pending", "processing", "in_progress"]);

export function isPendingOrderStatus(status: string | null | undefined): boolean {
  return !!status && PENDING_ORDER_STATUSES.has(status);
}

/** Data package purchase rows shown on Order History (/history). */
export function isPurchaseOrderTransaction(tx: {
  type?: string | null;
  plan_id?: string | null;
  trashed_at?: string | null;
  reference?: string | null;
}): boolean {
  return (
    tx.type === "purchase" &&
    tx.plan_id != null &&
    !tx.trashed_at &&
    !isAfaWalletTransaction(tx)
  );
}

export function countPendingPurchaseOrders(
  transactions:
    | Array<{
        type?: string | null;
        plan_id?: string | null;
        trashed_at?: string | null;
        reference?: string | null;
        status?: string | null;
      }>
    | undefined,
): number {
  return (
    transactions?.filter(
      (tx) => isPurchaseOrderTransaction(tx) && isPendingOrderStatus(tx.status),
    ).length ?? 0
  );
}
