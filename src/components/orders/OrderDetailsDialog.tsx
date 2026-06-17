import { format } from "date-fns";
import type { LucideIcon } from "lucide-react";
import {
  Ban,
  Calendar,
  Clock,
  DollarSign,
  Globe,
  Hash,
  Loader2,
  Pause,
  Phone,
  Play,
  RefreshCw,
  RotateCcw,
  Trash2,
  Wifi,
  XCircle,
  CheckCircle,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
} from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { OrderStatusBadge, OrderSourceBadge } from "./OrderSneatBadges";
import { OrderTimeline } from "./OrderTimeline";
import { StorefrontCommissionBreakdown } from "./StorefrontCommissionBreakdown";
import { ORDER_STATUSES, OrderNote, OrderStatus, Transaction } from "./types";

const STATUS_ACTION_ICONS = {
  pending: Clock,
  processing: RefreshCw,
  initiated: Play,
  in_progress: Loader2,
  completed: CheckCircle,
  failed: XCircle,
  refunded: DollarSign,
  cancelled: Ban,
  on_hold: Pause,
} as const;

export interface OrderDetailsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: Transaction | null;
  notes: OrderNote[] | undefined;
  viewerRole?: "admin" | "super_admin";
  onAddNote: () => void;
  onStatusChange: (order: Transaction, status: OrderStatus) => void;
  onTrash?: (orderId: string) => void;
  onRestore?: (orderId: string) => void;
  onPermanentDelete?: (orderId: string) => void;
}

function DetailCell({
  icon: Icon,
  label,
  value,
  mono,
  fullWidth,
}: {
  icon: LucideIcon;
  label: string;
  value: string;
  mono?: boolean;
  fullWidth?: boolean;
}) {
  return (
    <div className={cn("order-detail-cell", fullWidth && "order-detail-cell--full")}>
      <div className="order-detail-cell-icon" aria-hidden>
        <Icon className="h-4 w-4" />
      </div>
      <div className="order-detail-cell-body min-w-0">
        <span className="order-detail-cell-label">{label}</span>
        <span className={cn("order-detail-cell-value", mono && "break-all font-mono text-xs")}>{value}</span>
      </div>
    </div>
  );
}

export function OrderDetailsDialog({
  open,
  onOpenChange,
  order,
  notes,
  viewerRole = "admin",
  onAddNote,
  onStatusChange,
  onTrash,
  onRestore,
  onPermanentDelete,
}: OrderDetailsDialogProps) {
  if (!order) return null;

  const metadata = order.metadata as Record<string, string> | null | undefined;
  const networkName = order.data_plans?.networks?.name;
  const dataSize = order.data_plans?.size_gb;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="order-detail-dialog">
        <div className="order-detail-handle" aria-hidden />

        <header className="order-detail-hero">
          <div className="order-detail-hero-row">
            <div className="min-w-0 flex-1">
              <p className="order-detail-eyebrow">Order details</p>
              <h2 className="order-detail-title">#{order.id.slice(0, 8)}</h2>
              <p className="order-detail-customer">
                {order.profiles?.full_name || order.profiles?.email || "Unknown customer"}
              </p>
            </div>
            <OrderStatusBadge status={order.status} />
          </div>

          <div className="order-detail-amount-row">
            <span className="order-detail-amount">GH₵ {Number(order.amount).toLocaleString()}</span>
            <div className="order-detail-chips">
              <OrderSourceBadge source={order.source || "web"} />
              {networkName && dataSize != null && (
                <span className="order-detail-chip order-detail-chip--bundle">
                  <Wifi className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {networkName} · {dataSize} GB
                </span>
              )}
              {order.phone_number && (
                <span className="order-detail-chip order-detail-chip--muted">
                  <Phone className="h-3.5 w-3.5 shrink-0" aria-hidden />
                  {order.phone_number}
                </span>
              )}
            </div>
          </div>
        </header>

        <div className="order-detail-scroll">
          <section className="order-detail-grid" aria-label="Order information">
            <DetailCell
              icon={Hash}
              label="Reference"
              value={order.reference || "N/A"}
              mono
              fullWidth
            />
            <DetailCell
              icon={Calendar}
              label="Created"
              value={format(new Date(order.created_at), "MMM d, yyyy · h:mm a")}
            />
            {order.source === "api" && metadata?.api_key_name && (
              <DetailCell icon={Globe} label="API integration" value={metadata.api_key_name} />
            )}
            {order.source === "api" && metadata?.api_ip && (
              <DetailCell icon={Globe} label="API caller IP" value={metadata.api_ip} mono />
            )}
            {order.source === "api" && metadata?.api_origin && (
              <DetailCell icon={Globe} label="API origin" value={metadata.api_origin} mono />
            )}
            {order.refunded_at && (
              <>
                <DetailCell
                  icon={Calendar}
                  label="Refunded at"
                  value={format(new Date(order.refunded_at), "PPpp")}
                />
                <DetailCell
                  icon={DollarSign}
                  label="Refund reason"
                  value={order.refund_reason || "N/A"}
                />
              </>
            )}
          </section>

          <StorefrontCommissionBreakdown order={order} viewerRole={viewerRole} />

          <section className="order-detail-actions" aria-label="Quick actions">
            <p className="order-detail-section-label">Quick actions</p>
            <div className="order-detail-action-scroll">
              <div className="order-detail-action-grid">
              {ORDER_STATUSES.filter((s) => s.value !== order.status).map((status) => {
                const Icon = STATUS_ACTION_ICONS[status.value as keyof typeof STATUS_ACTION_ICONS] || Clock;
                return (
                  <button
                    key={status.value}
                    type="button"
                    disabled={status.value === "refunded" && !!order.refunded_at}
                    onClick={() => onStatusChange(order, status.value as OrderStatus)}
                    className={cn("order-detail-action-btn", status.color)}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>{status.label}</span>
                  </button>
                );
              })}
              {!order.trashed_at ? (
                onTrash && (
                  <button
                    type="button"
                    className="order-detail-action-btn order-detail-action-btn--danger"
                    onClick={() => {
                      onOpenChange(false);
                      onTrash(order.id);
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                    <span>Trash</span>
                  </button>
                )
              ) : (
                <>
                  {onRestore && (
                    <button
                      type="button"
                      className="order-detail-action-btn order-detail-action-btn--success"
                      onClick={() => {
                        onRestore(order.id);
                        onOpenChange(false);
                      }}
                    >
                      <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span>Restore</span>
                    </button>
                  )}
                  {onPermanentDelete && (
                    <button
                      type="button"
                      className="order-detail-action-btn order-detail-action-btn--danger-solid"
                      onClick={() => {
                        onOpenChange(false);
                        onPermanentDelete(order.id);
                      }}
                    >
                      <Trash2 className="h-3.5 w-3.5 shrink-0" aria-hidden />
                      <span>Delete</span>
                    </button>
                  )}
                </>
              )}
            </div>
            </div>
          </section>

          <OrderTimeline notes={notes} onAddNote={onAddNote} />
        </div>
      </DialogContent>
    </Dialog>
  );
}
