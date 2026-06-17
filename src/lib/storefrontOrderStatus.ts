export type CustomerOrderStatus = "pending" | "processing" | "completed" | "failed" | "cancelled";

/** Map internal DB statuses to customer-friendly storefront order states. */
export function normalizeCustomerOrderStatus(raw: string | null | undefined): CustomerOrderStatus {
  const key = (raw || "pending").toLowerCase().replace(/\s+/g, "_");

  if (key === "completed" || key === "success" || key === "delivered") {
    return "completed";
  }
  if (key === "failed") {
    return "failed";
  }
  if (key === "cancelled" || key === "canceled") {
    return "cancelled";
  }
  if (
    key === "processing" ||
    key === "in_progress" ||
    key === "initiated" ||
    key === "paid"
  ) {
    return "processing";
  }
  return "pending";
}

export function getCustomerOrderStatusMeta(raw: string | null | undefined): {
  normalized: CustomerOrderStatus;
  label: string;
  className: string;
} {
  const normalized = normalizeCustomerOrderStatus(raw);
  const map: Record<CustomerOrderStatus, { label: string; className: string }> = {
    pending: { label: "Pending", className: "quick-order-status--pending" },
    processing: { label: "Processing", className: "quick-order-status--processing" },
    completed: { label: "Completed", className: "quick-order-status--success" },
    failed: { label: "Failed", className: "quick-order-status--failed" },
    cancelled: { label: "Cancelled", className: "quick-order-status--failed" },
  };
  return { normalized, ...map[normalized] };
}
