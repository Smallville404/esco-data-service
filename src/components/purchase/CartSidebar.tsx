import { Button } from "@/components/ui/button";
import { ShoppingCart, Trash2, Loader2, CreditCard } from "lucide-react";
import { BulkOrder, DataPlanWithNetwork } from "./types";
import { CartOrderItem } from "./CartOrderItem";

interface Network {
  id: string;
  name: string;
  is_active: boolean;
}

interface CartSidebarProps {
  bulkOrders: BulkOrder[];
  validOrders: BulkOrder[];
  allDataPlans: DataPlanWithNetwork[] | undefined;
  networks: Network[] | undefined;
  totalCartPrice: number;
  isProcessing: boolean;
  onRemoveOrder: (id: string) => void;
  onClearAll: () => void;
  onCheckout: () => void;
}

export function CartSidebar({
  bulkOrders,
  validOrders,
  allDataPlans,
  networks,
  totalCartPrice,
  isProcessing,
  onRemoveOrder,
  onClearAll,
  onCheckout,
}: CartSidebarProps) {
  return (
    <div className="bg-card rounded-2xl border border-border shadow-sm p-5 sm:p-6 flex flex-col h-fit lg:sticky lg:top-4">
      <div className="flex items-center justify-between mb-5">
        <div className="flex items-center gap-3">
          <ShoppingCart className="h-5 w-5 text-foreground" />
          <h3 className="font-bold text-foreground text-lg">Cart Items</h3>
        </div>
        <div className="flex items-center gap-2">
          {bulkOrders.length > 0 && (
            <span className="bg-primary/15 text-primary text-sm px-3 py-1 rounded-full font-semibold border border-primary/30">
              {validOrders.length} items
            </span>
          )}
          {bulkOrders.length > 0 && (
            <button
              onClick={onClearAll}
              className="text-destructive hover:bg-destructive/10 p-2 rounded-lg transition-colors"
            >
              <Trash2 className="h-5 w-5" />
            </button>
          )}
        </div>
      </div>

      {bulkOrders.length === 0 ? (
        <div className="flex-1 flex items-center justify-center py-10">
          <div className="text-center">
            <div className="h-16 w-16 rounded-full bg-muted/50 flex items-center justify-center mx-auto mb-4">
              <ShoppingCart className="h-8 w-8 text-muted-foreground/40" />
            </div>
            <p className="text-sm text-muted-foreground font-medium">
              Your cart is empty
            </p>
            <p className="text-xs text-muted-foreground/70 mt-1">
              Add bulk orders to continue
            </p>
          </div>
        </div>
      ) : (
        <div className="flex-1 max-h-[400px] overflow-y-auto space-y-3 mb-5 -mx-1 px-1">
          {bulkOrders.map((order) => (
            <CartOrderItem
              key={order.id}
              order={order}
              allDataPlans={allDataPlans}
              networks={networks}
              onRemove={onRemoveOrder}
            />
          ))}
        </div>
      )}

      <div className="border-t border-border pt-5 mt-auto">
        <div className="flex items-center justify-between mb-5">
          <span className="font-semibold text-foreground text-lg">Subtotal:</span>
          <span className="text-2xl font-bold text-foreground">
            GHS {totalCartPrice.toLocaleString("en-US", { minimumFractionDigits: 2 })}
          </span>
        </div>
        <Button
          className="w-full h-14 text-base font-semibold rounded-xl"
          disabled={validOrders.length === 0 || isProcessing}
          onClick={onCheckout}
        >
          {isProcessing ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin mr-2" />
              Processing...
            </>
          ) : (
            <>
              <CreditCard className="h-5 w-5 mr-2" />
              Make Payment
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
