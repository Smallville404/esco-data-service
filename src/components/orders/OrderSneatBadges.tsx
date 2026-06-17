import {
  Clock,
  RefreshCw,
  Play,
  CheckCircle2,
  XCircle,
  DollarSign,
  Ban,
  Pause,
  Globe,
  Terminal,
  Store,
  Smartphone,
} from "lucide-react";
import { cn } from "@/lib/utils";

const STATUS_CONFIG: Record<
  string,
  { label: string; className: string; icon: typeof Clock }
> = {
  pending: { label: "Pending", className: "orders-badge--pending", icon: Clock },
  processing: { label: "Processing", className: "orders-badge--processing", icon: RefreshCw },
  initiated: { label: "Initiated", className: "orders-badge--processing", icon: Play },
  in_progress: { label: "In Progress", className: "orders-badge--processing", icon: RefreshCw },
  completed: { label: "Completed", className: "orders-badge--completed", icon: CheckCircle2 },
  failed: { label: "Failed", className: "orders-badge--failed", icon: XCircle },
  cancelled: { label: "Cancelled", className: "orders-badge--muted", icon: Ban },
  refunded: { label: "Refunded", className: "orders-badge--warning", icon: DollarSign },
  on_hold: { label: "On Hold", className: "orders-badge--warning", icon: Pause },
};

export function OrderStatusBadge({ status }: { status: string }) {
  const config = STATUS_CONFIG[status] || {
    label: status.replace(/_/g, " "),
    className: "orders-badge--muted",
    icon: Clock,
  };
  const Icon = config.icon;

  return (
    <span className={cn("orders-status-badge", config.className)}>
      <Icon className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
      <span>{config.label}</span>
    </span>
  );
}

const PAYMENT_STATUS_MAP: Record<string, { label: string; dotClass: string }> = {
  completed: { label: "Paid", dotClass: "orders-payment-dot--paid" },
  pending: { label: "Pending", dotClass: "orders-payment-dot--pending" },
  processing: { label: "Pending", dotClass: "orders-payment-dot--pending" },
  initiated: { label: "Pending", dotClass: "orders-payment-dot--pending" },
  in_progress: { label: "Pending", dotClass: "orders-payment-dot--pending" },
  failed: { label: "Failed", dotClass: "orders-payment-dot--failed" },
  cancelled: { label: "Cancelled", dotClass: "orders-payment-dot--muted" },
  refunded: { label: "Refunded", dotClass: "orders-payment-dot--muted" },
  on_hold: { label: "Pending", dotClass: "orders-payment-dot--pending" },
};

export function PaymentStatusBadge({ status }: { status: string }) {
  const config = PAYMENT_STATUS_MAP[status] || { label: "Pending", dotClass: "orders-payment-dot--pending" };

  return (
    <span className="inline-flex items-center gap-2 text-sm font-medium text-[#566a7f]">
      <span className={cn("h-2 w-2 shrink-0 rounded-full", config.dotClass)} aria-hidden />
      {config.label}
    </span>
  );
}

const SOURCE_CONFIG: Record<
  string,
  { label: string; className: string; icon: typeof Globe }
> = {
  api: { label: "API", className: "orders-source-badge--api", icon: Terminal },
  web: { label: "Web", className: "orders-source-badge--web", icon: Globe },
  storefront: { label: "Storefront", className: "orders-source-badge--storefront", icon: Store },
  ussd: { label: "USSD", className: "orders-source-badge--ussd", icon: Smartphone },
};

export function OrderSourceBadge({ source }: { source: string }) {
  const normalized = (source || "web").toLowerCase();
  const config = SOURCE_CONFIG[normalized] || {
    label: source,
    className: "orders-source-badge--muted",
    icon: Globe,
  };
  const Icon = config.icon;

  return (
    <span className={cn("orders-source-badge", config.className)}>
      <Icon className="h-3 w-3 shrink-0" aria-hidden />
      <span>{config.label}</span>
    </span>
  );
}

export function OrderStorefrontChip() {
  return (
    <span className="orders-storefront-chip">
      <Store className="h-3 w-3 shrink-0" aria-hidden />
      Storefront
    </span>
  );
}
