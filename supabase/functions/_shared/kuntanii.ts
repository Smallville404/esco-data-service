export const KUNTANII_COMPLETED = ["processed", "completed", "complete", "delivered"];
export const KUNTANII_FAILED = ["failed", "cancelled", "canceled", "rejected"];

export function kuntaniiNormalizePhone(phone: string): string {
  return phone.replace(/\D+/g, "");
}

/** Build external order id for single or batched submissions. */
export function kuntaniiBatchExternalOrderId(orderIds: string[]): string {
  const sorted = [...orderIds].sort();
  if (sorted.length === 1) return `ORDER_${sorted[0]}`;
  return `BATCH_${sorted[0]}_${sorted[sorted.length - 1]}_${sorted.length}`;
}

export function kuntaniiExtractStatus(json: Record<string, unknown>): string {
  if (json.status) return String(json.status);

  const orders = json.orders as Array<Record<string, unknown>> | undefined;
  if (orders?.[0]?.status) return String(orders[0].status);

  const data = json.data as Record<string, unknown> | undefined;
  if (data?.orders && Array.isArray(data.orders) && data.orders[0]?.status) {
    return String((data.orders[0] as Record<string, unknown>).status);
  }
  if (data?.status) return String(data.status);

  return "";
}

export function kuntaniiIsCompleted(status: string): boolean {
  return KUNTANII_COMPLETED.includes(status.trim().toLowerCase());
}

export function kuntaniiIsFailed(status: string): boolean {
  return KUNTANII_FAILED.includes(status.trim().toLowerCase());
}

export function kuntaniiParseRateLimit(
  response: Response,
  json: Record<string, unknown>,
): { limited: boolean; retryAfter: number } {
  let limited = response.status === 429;
  let retryAfter = 0;

  const err = String(json.error ?? "");
  const msg = String(json.message ?? "");
  if (err.toLowerCase().includes("rate limit") || msg.toLowerCase().includes("too many requests")) {
    limited = true;
  }

  if (json.retry_after) {
    retryAfter = Number(json.retry_after) || 0;
  }

  const headerRetry = response.headers.get("retry-after");
  if (headerRetry) {
    const parsed = parseInt(headerRetry, 10);
    if (parsed > 0) {
      retryAfter = parsed;
      limited = true;
    }
  }

  if (limited && retryAfter <= 0) retryAfter = 60;

  return { limited, retryAfter };
}

export function kuntaniiOrdersEndpoint(apiBase: string): string {
  return `${apiBase.replace(/\/$/, "")}/api/integrations/orders`;
}

export function kuntaniiStatusEndpoint(apiBase: string, externalOrderId: string): string {
  return `${kuntaniiOrdersEndpoint(apiBase)}/${encodeURIComponent(externalOrderId)}`;
}
