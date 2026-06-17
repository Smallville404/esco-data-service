import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { CheckCircle2, AlertCircle, Info, Wallet, ShoppingBag, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { BulkOrder, MismatchWarning } from "./types";

interface ConfirmationState {
  open: boolean;
  type: "single" | "bulk" | null;
  amount: number;
  count?: number;
  warning?: string;
}

interface OrderConfirmationProps {
  confirmState: ConfirmationState;
  onConfirmStateChange: (state: ConfirmationState) => void;
  onConfirmSingle: () => void;
  onConfirmBulk: () => void;
  walletBalance?: number;
  summaryLabel?: string;
}

function closeConfirmState(state: ConfirmationState): ConfirmationState {
  return {
    open: false,
    type: null,
    amount: 0,
    count: 0,
    warning: undefined,
  };
}

export function OrderConfirmation({
  confirmState,
  onConfirmStateChange,
  onConfirmSingle,
  onConfirmBulk,
  walletBalance = 0,
  summaryLabel = "Data Purchase",
}: OrderConfirmationProps) {
  const balanceAfter = walletBalance - confirmState.amount;
  const isLowBalance = balanceAfter >= 0 && balanceAfter < 5;

  const handleConfirm = () => {
    onConfirmStateChange({ ...confirmState, open: false });
    if (confirmState.type === "single") {
      onConfirmSingle();
    } else if (confirmState.type === "bulk") {
      onConfirmBulk();
    }
  };

  return (
    <Dialog
      open={confirmState.open}
      onOpenChange={(open) => onConfirmStateChange({ ...confirmState, open })}
    >
      <DialogContent className="purchase-confirm-dialog sm:max-w-md">
        <DialogHeader className="purchase-confirm-header">
          <div className="purchase-confirm-header-row">
            <div className="purchase-confirm-header-icon" aria-hidden>
              <ShoppingBag className="h-5 w-5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="purchase-confirm-title">Confirm Data Purchase</DialogTitle>
              <DialogDescription className="purchase-confirm-subtitle">
                Review your order before completing payment from your wallet.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="purchase-confirm-body">
          {confirmState.warning && (
            <div className="purchase-confirm-alert purchase-confirm-alert--warning">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden />
              <div>
                <p className="purchase-confirm-alert-title">Check number &amp; network</p>
                <p>{confirmState.warning}</p>
              </div>
            </div>
          )}

          <section className="purchase-confirm-summary" aria-label="Order summary">
            <p className="purchase-confirm-summary-label">Order Summary</p>
            <div className="purchase-confirm-summary-card">
              <div className="purchase-confirm-line">
                <span className="purchase-confirm-line-label">{summaryLabel}</span>
                <span className="purchase-confirm-line-value">
                  GHS {confirmState.amount.toFixed(2)}
                </span>
              </div>
              {confirmState.type === "bulk" && (confirmState.count ?? 0) > 0 && (
                <div className="purchase-confirm-line purchase-confirm-line--muted">
                  <span>Orders in batch</span>
                  <span>{confirmState.count}</span>
                </div>
              )}
              <div className="purchase-confirm-divider" />
              <div className="purchase-confirm-total">
                <span>Total</span>
                <strong>GHS {confirmState.amount.toFixed(2)}</strong>
              </div>
            </div>
          </section>

          <div className="purchase-confirm-alert purchase-confirm-alert--info">
            <Info className="h-4 w-4 shrink-0 mt-0.5" aria-hidden />
            <p>Delivery starts immediately after payment is confirmed.</p>
          </div>

          <section className="purchase-confirm-wallet" aria-label="Wallet balance">
            <p className="purchase-confirm-wallet-label">Your wallet balance</p>
            <div className="purchase-confirm-wallet-card">
              <div className="purchase-confirm-wallet-main">
                <span className="purchase-confirm-wallet-icon" aria-hidden>
                  <Wallet className="h-4 w-4" />
                </span>
                <div>
                  <span className="purchase-confirm-wallet-caption">Current balance</span>
                  <strong>GHS {Number(walletBalance).toFixed(2)}</strong>
                </div>
              </div>
              <div className="purchase-confirm-wallet-after">
                <span>After purchase</span>
                <strong className={cn(isLowBalance && "is-low")}>
                  GHS {balanceAfter.toFixed(2)}
                </strong>
              </div>
            </div>
          </section>
        </div>

        <DialogFooter className="purchase-confirm-footer">
          <Button
            type="button"
            variant="outline"
            className="purchase-confirm-cancel"
            onClick={() => onConfirmStateChange(closeConfirmState(confirmState))}
          >
            <X className="h-4 w-4 sm:mr-1.5" aria-hidden />
            <span>Cancel</span>
          </Button>
          <Button type="button" className="purchase-confirm-submit" onClick={handleConfirm}>
            <CheckCircle2 className="h-4 w-4 sm:mr-1.5" aria-hidden />
            <span>Confirm Purchase</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

interface MismatchModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  warnings: MismatchWarning[];
  pendingOrders: BulkOrder[];
  onCancel: () => void;
  onProceed: () => void;
}

export function MismatchModal({
  open,
  onOpenChange,
  warnings,
  onCancel,
  onProceed,
}: MismatchModalProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="purchase-confirm-dialog sm:max-w-md">
        <DialogHeader className="purchase-confirm-header">
          <DialogTitle className="purchase-confirm-title">Possible ported numbers</DialogTitle>
          <DialogDescription className="purchase-confirm-subtitle">
            These numbers look like a different network. If they are ported, you can still proceed.
          </DialogDescription>
        </DialogHeader>
        <ul className="purchase-confirm-mismatch-list">
          {warnings.map((w) => (
            <li key={w.phone}>
              <strong>{w.phone}</strong>
              <span>
                looks like {w.detected}, selected {w.target}
              </span>
            </li>
          ))}
        </ul>
        <DialogFooter className="purchase-confirm-footer">
          <Button type="button" variant="outline" className="purchase-confirm-cancel" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" className="purchase-confirm-submit" onClick={onProceed}>
            Proceed
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
