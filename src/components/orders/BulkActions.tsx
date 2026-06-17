import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDown, Download, Clock, RefreshCw, Play, Loader2, CheckCircle, XCircle, DollarSign, Ban, Pause, Trash2, RotateCcw } from "lucide-react";
import { ORDER_STATUSES, OrderStatus } from "./types";

const statusIcons = {
  pending: Clock,
  processing: RefreshCw,
  initiated: Play,
  in_progress: Loader2,
  completed: CheckCircle,
  failed: XCircle,
  refunded: DollarSign,
  cancelled: Ban,
  on_hold: Pause,
};

interface BulkActionsProps {
  selectedCount: number;
  totalAmount: number;
  onBulkStatusChange: (status: OrderStatus) => void;
  onExport: () => void;
  onClear: () => void;
  onBulkTrash?: () => void;
  onBulkRestore?: () => void;
  onBulkPermanentDelete?: () => void;
  showRestore?: boolean;
}

export function BulkActions({
  selectedCount,
  totalAmount,
  onBulkStatusChange,
  onExport,
  onClear,
  onBulkTrash,
  onBulkRestore,
  onBulkPermanentDelete,
  showRestore = false,
}: BulkActionsProps) {
  const hasSelection = selectedCount > 0;

  return (
    <div className="orders-bulk-bar w-full rounded-xl border border-[#e4e6eb] bg-white shadow-sm px-4 py-3 flex flex-wrap items-center gap-4">
      <div className="flex items-center gap-2 text-sm text-[#697a8d]">
        <Checkbox
          className="h-4 w-4 rounded border-[#d9dee3] data-[state=checked]:bg-[#f97316]"
          checked={hasSelection}
          disabled
        />
        <span className="font-semibold text-[#566a7f]">{selectedCount} selected</span>
        <span className="text-xs text-[#a1acb8]">(Total: GH₵ {totalAmount.toLocaleString()})</span>
      </div>
      <div className="ml-auto flex flex-wrap gap-2">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              size="sm"
              variant="outline"
              disabled={!hasSelection}
            >
              Change Status
              <ChevronDown className="h-4 w-4 ml-2" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent>
            {ORDER_STATUSES.map((status) => {
              const Icon = statusIcons[status.value as keyof typeof statusIcons] || Clock;
              return (
                <DropdownMenuItem
                  key={status.value}
                  onClick={() => onBulkStatusChange(status.value as OrderStatus)}
                  disabled={!hasSelection}
                >
                  <Icon className="h-4 w-4 mr-2" />
                  {status.label}
                </DropdownMenuItem>
              );
            })}
            {onBulkTrash && !showRestore && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={onBulkTrash}
                  disabled={!hasSelection}
                  className="text-destructive focus:text-destructive"
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Move to Trash
                </DropdownMenuItem>
              </>
            )}
            {onBulkRestore && showRestore && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={onBulkRestore}
                  disabled={!hasSelection}
                  className="text-green-600 focus:text-green-600"
                >
                  <RotateCcw className="h-4 w-4 mr-2" />
                  Restore from Trash
                </DropdownMenuItem>
              </>
            )}
            {onBulkPermanentDelete && showRestore && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  onClick={onBulkPermanentDelete}
                  disabled={!hasSelection}
                  className="text-destructive focus:text-destructive font-medium"
                >
                  <Trash2 className="h-4 w-4 mr-2" />
                  Delete Permanently
                </DropdownMenuItem>
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
        <Button
          size="sm"
          variant="outline"
          disabled={!hasSelection}
          onClick={onExport}
        >
          <Download className="h-4 w-4 mr-1" />
          Export
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={onClear}
          disabled={!hasSelection}
        >
          Clear
        </Button>
      </div>
    </div>
  );
}
