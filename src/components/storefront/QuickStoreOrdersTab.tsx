import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { getNetworkIcon } from "@/components/purchase/types";
import {
  FileSearch,
  Info,
  Loader2,
  MessageCircle,
  Search,
  SearchX,
} from "lucide-react";
import { format } from "date-fns";
import { cn } from "@/lib/utils";
import { openWhatsAppChat } from "@/lib/phoneNumber";
import { getCustomerOrderStatusMeta } from "@/lib/storefrontOrderStatus";
import { toast } from "@/hooks/use-toast";
import mtnIcon from "@/assets/networks/mtn.svg";

interface QuickStoreOrdersTabProps {
  agentId?: string;
  primaryColor: string;
  /** Store owner WhatsApp (merchant store_support_whatsapp) */
  storeSupportWhatsapp?: string | null;
  storeName?: string | null;
}

type StorefrontOrderRow = {
  id: string;
  status: string;
  amount: number;
  created_at: string;
  network_name?: string;
  plan_size?: number;
  order_type?: string;
  payment_reference?: string;
  customer_phone?: string;
};

function formatOrderLookupError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? "");
  if (message.includes("Rate limit")) {
    return "Too many searches. Please wait a minute and try again.";
  }
  if (message.includes("invalid input syntax for type numeric")) {
    return "We could not load your orders right now. Please try again in a moment.";
  }
  return message || "Could not load orders. Please try again.";
}

function getNetworkName(order: StorefrontOrderRow): string {
  if (order.order_type === "afa" || order.order_type === "afa_registration") {
    return "MTN";
  }
  return order.network_name || "MTN";
}

function getNetworkLogo(order: StorefrontOrderRow): string {
  return getNetworkIcon({ name: getNetworkName(order) }) ?? mtnIcon;
}

function getProductTitle(order: StorefrontOrderRow): string {
  if (order.order_type === "afa" || order.order_type === "afa_registration") {
    return "AFA REGISTRATION";
  }
  if (order.order_type === "results_checker" || order.order_type === "checker") {
    return "RESULTS CHECKER";
  }
  const network = getNetworkName(order).toUpperCase();
  return `${network} DATA BUNDLE`;
}

function getDetailsLabel(order: StorefrontOrderRow): string {
  if (order.order_type === "afa" || order.order_type === "afa_registration") {
    return "AFA Card";
  }
  if (order.order_type === "results_checker" || order.order_type === "checker") {
    return "Checker";
  }
  if (order.plan_size != null && order.plan_size > 0) {
    const size =
      order.plan_size % 1 === 0 ? String(order.plan_size) : order.plan_size.toFixed(1);
    return `${size} GB`;
  }
  return "—";
}

function getOrderRef(order: StorefrontOrderRow): string {
  const ref = String(order.payment_reference || order.id).slice(-8);
  return `#${ref}`;
}

function OrderRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="quick-order-row">
      <span className="quick-order-row__label">{label}</span>
      <div className="quick-order-row__value">{children}</div>
    </div>
  );
}

function OrderStatusBadge({ status }: { status: string }) {
  const meta = getCustomerOrderStatusMeta(status);
  return (
    <span className={cn("quick-order-status", meta.className)}>{meta.label}</span>
  );
}

function OrderHistoryCard({
  order,
  storeSupportWhatsapp,
  storeName,
  primaryColor,
}: {
  order: StorefrontOrderRow;
  storeSupportWhatsapp?: string | null;
  storeName?: string | null;
  primaryColor: string;
}) {
  const [expanded, setExpanded] = useState(false);
  const networkLogo = getNetworkLogo(order);
  const productTitle = getProductTitle(order);
  const dateLabel = format(new Date(order.created_at), "MMM d, yyyy, h:mm a");

  const handleReport = () => {
    if (!storeSupportWhatsapp) return;
    const message = [
      "*Issue Report: Order Not Received*",
      "",
      ...(storeName ? [`Store: ${storeName}`, ""] : []),
      `Order ID: ${getOrderRef(order)}`,
      `Product: ${productTitle}`,
      `Network: ${getNetworkName(order)}`,
      `Details: ${getDetailsLabel(order)}`,
      `Amount: GHS ${Number(order.amount).toFixed(2)}`,
      `Order Date: ${dateLabel}`,
    ].join("\n");
    const opened = openWhatsAppChat(storeSupportWhatsapp, message);
    if (!opened) {
      toast({
        title: "Could not open WhatsApp",
        description: "The store WhatsApp number looks invalid.",
        variant: "destructive",
      });
    }
  };

  return (
    <article className="quick-order-card">
      <div className="quick-order-card__rows">
        <OrderRow label="Order ID">
          <span className="quick-order-row__id">{getOrderRef(order)}</span>
        </OrderRow>

        <OrderRow label="Product">
          <div className="quick-order-row__product">
            <img
              src={networkLogo}
              alt=""
              className="quick-order-row__network-icon"
              width={20}
              height={20}
            />
            <span>
              {productTitle} <span className="quick-order-row__qty">(x1)</span>
            </span>
          </div>
        </OrderRow>

        <OrderRow label="Status">
          <OrderStatusBadge status={order.status} />
        </OrderRow>

        <OrderRow label="Details">
          <span className="quick-order-row__details">{getDetailsLabel(order)}</span>
        </OrderRow>

        <OrderRow label="Date">
          <time dateTime={order.created_at}>{dateLabel}</time>
        </OrderRow>

        <OrderRow label="Amount">
          <span className="quick-order-row__amount" style={{ color: primaryColor }}>
            GHS {Number(order.amount).toFixed(2)}
          </span>
        </OrderRow>

        <OrderRow label="Actions">
          <div className="quick-order-row__actions">
            {storeSupportWhatsapp && (
              <button
                type="button"
                className="quick-order-action quick-order-action--report"
                onClick={handleReport}
                title="Contact store owner via WhatsApp"
              >
                <MessageCircle className="h-3.5 w-3.5" aria-hidden />
                Report
              </button>
            )}
            <button
              type="button"
              className="quick-order-action quick-order-action--details"
              onClick={() => setExpanded((v) => !v)}
              aria-expanded={expanded}
            >
              <Info className="h-3.5 w-3.5" aria-hidden />
              Details
            </button>
          </div>
        </OrderRow>
      </div>

      {expanded && (
        <div className="quick-order-card__expand">
          <p>
            <span>Payment ref</span>
            <strong>{order.payment_reference || "—"}</strong>
          </p>
          <p>
            <span>Order type</span>
            <strong>{order.order_type?.replace(/_/g, " ") || "—"}</strong>
          </p>
        </div>
      )}
    </article>
  );
}

export function QuickStoreOrdersTab({
  agentId,
  primaryColor,
  storeSupportWhatsapp,
  storeName,
}: QuickStoreOrdersTabProps) {
  const [phone, setPhone] = useState("");
  const [searchPhone, setSearchPhone] = useState("");

  const { data: orders, isLoading, error, isFetched } = useQuery({
    queryKey: ["quick-store-orders", searchPhone, agentId],
    queryFn: async () => {
      const { data, error: rpcError } = await supabase.rpc("get_storefront_order_by_phone", {
        p_phone: searchPhone,
      });
      if (rpcError) throw rpcError;
      let rows = data || [];
      if (agentId) {
        rows = rows.filter((o: { agent_id: string }) => o.agent_id === agentId);
      }
      return rows as StorefrontOrderRow[];
    },
    enabled: !!searchPhone,
    retry: false,
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchPhone(phone.trim());
  };

  const orderCount = orders?.length ?? 0;

  return (
    <div
      className="quick-order-lookup"
      style={{ "--quick-order-accent": primaryColor } as React.CSSProperties}
    >
      <p className="quick-order-lookup__hint">
        Enter the phone number used when you placed the order.
      </p>

      <form className="quick-order-search" onSubmit={handleSubmit}>
        <label className="quick-order-search__label" htmlFor="history-phone-input">
          Check order progress
        </label>
        <div className="quick-order-search__row">
          <input
            id="history-phone-input"
            type="tel"
            className="quick-order-search__input"
            placeholder="e.g. 0241234567"
            required
            inputMode="numeric"
            autoComplete="tel"
            maxLength={10}
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 10))}
          />
          <button
            type="submit"
            className={cn("quick-order-search__btn", isLoading && "is-loading")}
            disabled={isLoading || phone.length < 10}
          >
            <span className="quick-order-search__btn-text">
              <Search className="h-4 w-4" aria-hidden />
              Search
            </span>
            <Loader2 className="quick-order-search__spinner h-4 w-4 animate-spin" aria-hidden />
          </button>
        </div>
      </form>

      <div id="history-results" className="quick-order-results">
        {!searchPhone && (
          <div className="quick-order-empty quick-order-empty--idle">
            <div className="quick-order-empty__icon">
              <FileSearch className="h-9 w-9" aria-hidden />
            </div>
            <h3>Track your orders</h3>
            <p>Enter your phone number above to view past purchases and their status.</p>
          </div>
        )}

        {isLoading && (
          <div className="quick-order-loading" aria-live="polite">
            <Loader2 className="h-8 w-8 animate-spin" />
            <p>Searching your order history...</p>
          </div>
        )}

        {isFetched && !isLoading && error && (
          <div className="quick-order-alert quick-order-alert--error" role="alert">
            <SearchX className="quick-order-alert__icon" aria-hidden />
            <p>{formatOrderLookupError(error)}</p>
          </div>
        )}

        {isFetched && !isLoading && !error && orders?.length === 0 && searchPhone && (
          <div className="quick-order-empty">
            <div className="quick-order-empty__icon quick-order-empty__icon--muted">
              <SearchX className="h-8 w-8" aria-hidden />
            </div>
            <h3>No orders found</h3>
            <p>We could not find any orders for this phone number. Check the number and try again.</p>
          </div>
        )}

        {orders && orders.length > 0 && (
          <section className="quick-order-history" aria-label="Your order history">
            <header className="quick-order-history__head">
              <div>
                <h3>Your Order History</h3>
                <p>
                  {orderCount} {orderCount === 1 ? "order" : "orders"} found
                </p>
              </div>
            </header>

            <div className="quick-order-list">
              {orders.map((order) => (
                <OrderHistoryCard
                  key={order.id}
                  order={order}
                  storeSupportWhatsapp={storeSupportWhatsapp}
                  storeName={storeName}
                  primaryColor={primaryColor}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
