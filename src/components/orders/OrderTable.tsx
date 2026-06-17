import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Package,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  MoreVertical,
  Eye,
  MessageSquare,
  Clock,
  RefreshCw,
  Play,
  CheckCircle,
  XCircle,
  DollarSign,
  Ban,
  Pause,
  Trash2,
  RotateCcw,
  Pencil,
  Phone,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { format, formatDistanceToNow } from "date-fns";
import { Transaction, ORDER_STATUSES, OrderStatus } from "./types";
import { OrderStatusBadge, OrderSourceBadge, OrderStorefrontChip } from "./OrderSneatBadges";
import mtnIcon from "@/assets/networks/mtn.svg";
import telecelIcon from "@/assets/networks/telecel.svg";
import atIcon from "@/assets/networks/at.svg";

const networkIcons: Record<string, string> = {
  mtn: mtnIcon,
  telecel: telecelIcon,
  at: atIcon,
  ishare: atIcon,
  bigtime: atIcon,
};

const statusIcons = {
  pending: Clock,
  processing: RefreshCw,
  initiated: Play,
  in_progress: RefreshCw,
  completed: CheckCircle,
  failed: XCircle,
  refunded: DollarSign,
  cancelled: Ban,
  on_hold: Pause,
};

const getNetworkIcon = (name: string) => {
  const lower = name?.toLowerCase() || "";
  if (lower.includes("mtn")) return networkIcons.mtn;
  if (lower.includes("telecel")) return networkIcons.telecel;
  if (lower.includes("at") || lower.includes("ishare") || lower.includes("bigtime")) return networkIcons.at;
  return null;
};

interface OrderTableProps {
  orders: Transaction[];
  isLoading: boolean;
  selectedOrders: Set<string>;
  onToggleSelect: (orderId: string) => void;
  onToggleSelectAll: () => void;
  onViewDetails: (order: Transaction) => void;
  onStatusChange: (order: Transaction, status: OrderStatus) => void;
  onAddNote: (order: Transaction) => void;
  sortField: "created_at" | "amount" | "network";
  sortDir: "asc" | "desc";
  onToggleSort: (field: "created_at" | "amount" | "network") => void;
  allowedStatusChanges?: OrderStatus[];
  allowAddNote?: boolean;
  onTrash?: (order: Transaction) => void;
  onRestore?: (order: Transaction) => void;
  onPermanentDelete?: (order: Transaction) => void;
  onEdit?: (order: Transaction) => void;
  totalCount?: number;
  hideVendorColumn?: boolean;
}

export function OrderTable({
  orders,
  isLoading,
  selectedOrders,
  onToggleSelect,
  onToggleSelectAll,
  onViewDetails,
  onStatusChange,
  onAddNote,
  sortField,
  sortDir,
  onToggleSort,
  allowedStatusChanges,
  allowAddNote = true,
  onTrash,
  onRestore,
  onPermanentDelete,
  onEdit,
  totalCount,
  hideVendorColumn = false,
}: OrderTableProps) {
  const allSelected = orders.length > 0 && orders.every((o) => selectedOrders.has(o.id));

  const SortBtn = ({
    field,
    label,
    align = "left",
  }: {
    field: "created_at" | "amount" | "network";
    label: string;
    align?: "left" | "right";
  }) => {
    const active = sortField === field;
    const SortIcon = active ? (sortDir === "asc" ? ArrowUp : ArrowDown) : ArrowUpDown;
    return (
      <button
        type="button"
        onClick={() => onToggleSort(field)}
        className={cn(
          "orders-th-sort",
          active && "is-active",
          align === "right" && "ml-auto",
        )}
      >
        {label}
        <SortIcon className="h-3.5 w-3.5" />
      </button>
    );
  };

  return (
    <div className="orders-table-card orders-mgmt-table">
      <div className="orders-table-toolbar">
        <div>
          <h5>All orders</h5>
          <small>
            {totalCount != null
              ? `${totalCount.toLocaleString()} orders match your filters`
              : `${orders.length} on this page`}
            {selectedOrders.size > 0 ? (
              <span className="orders-toolbar-selected"> · {selectedOrders.size} selected</span>
            ) : null}
          </small>
        </div>
        <div className="orders-table-actions">
          <label className="orders-select-page">
            <Checkbox
              className="orders-checkbox"
              checked={allSelected}
              onCheckedChange={onToggleSelectAll}
            />
            <span className="hidden sm:inline">Select all</span>
          </label>
        </div>
      </div>

      <div className="orders-table-body">
        {orders.length === 0 && !isLoading ? (
          <div className="orders-empty-state">
            <div className="orders-empty-icon">
              <Package className="h-7 w-7" />
            </div>
            <p className="orders-empty-title">No orders found</p>
            <p className="orders-empty-desc">Try adjusting filters or date range</p>
          </div>
        ) : (
          <div className="orders-table-scroll">
            <table className="orders-mgmt-datatable">
              <thead>
                <tr>
                  <th className="orders-th orders-th--check">
                    <Checkbox
                      className="orders-checkbox"
                      checked={allSelected}
                      onCheckedChange={onToggleSelectAll}
                      aria-label="Select all orders on page"
                    />
                  </th>
                  <th className="orders-th">
                    <span className="orders-th-label">Order ID</span>
                  </th>
                  {!hideVendorColumn && (
                    <th className="orders-th">
                      <span className="orders-th-label">Vendor</span>
                    </th>
                  )}
                  <th className="orders-th">
                    <span className="orders-th-label">Beneficiary</span>
                  </th>
                  <th className="orders-th">
                    <span className="orders-th-label">Status</span>
                  </th>
                  <th className="orders-th">
                    <span className="orders-th-label">Data size</span>
                  </th>
                  <th className="orders-th">
                    <span className="orders-th-label">Source</span>
                  </th>
                  <th className="orders-th">
                    <SortBtn field="created_at" label="Date" />
                  </th>
                  <th className="orders-th orders-th--amount">
                    <SortBtn field="amount" label="Total" align="right" />
                  </th>
                  <th className="orders-th orders-th--actions">
                    <span className="orders-th-label">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {orders.map((order, index) => {
                  const networkName = order.data_plans?.networks?.name || "N/A";
                  const networkIcon = getNetworkIcon(networkName);
                  const source = order.source || "web";
                  const vendorProfile = order.vendor_profile || order.profiles;
                  const displayName = vendorProfile?.full_name || vendorProfile?.email || "Unknown";
                  const vendorEmail = vendorProfile?.email;
                  const orderIdLabel = `#${order.id.slice(0, 8).toUpperCase()}`;
                  const isSelected = selectedOrders.has(order.id);
                  const dataSize = order.data_plans?.size_gb ? `${order.data_plans.size_gb} GB` : "—";

                  return (
                    <tr
                      key={order.id}
                      className={cn(
                        "orders-tr",
                        isSelected && "is-selected",
                        index % 2 === 1 && "is-alt",
                      )}
                    >
                      <td className="orders-td orders-td--check">
                        <Checkbox
                          className="orders-checkbox"
                          checked={isSelected}
                          onCheckedChange={() => onToggleSelect(order.id)}
                          aria-label={`Select order ${orderIdLabel}`}
                        />
                      </td>
                      <td className="orders-td">
                        <div className="orders-id-cell">
                          <button
                            type="button"
                            onClick={() => onViewDetails(order)}
                            className="orders-id-link"
                          >
                            {orderIdLabel}
                          </button>
                          {source === "storefront" && <OrderStorefrontChip />}
                        </div>
                      </td>
                      {!hideVendorColumn && (
                        <td className="orders-td">
                          <button
                            type="button"
                            className="orders-vendor-cell"
                            onClick={() => onViewDetails(order)}
                          >
                            <Avatar className="orders-vendor-avatar">
                              <AvatarImage src={vendorProfile?.avatar_url || undefined} alt="" />
                              <AvatarFallback>
                                {displayName
                                  .split(" ")
                                  .map((part) => part[0])
                                  .join("")
                                  .slice(0, 2)
                                  .toUpperCase()}
                              </AvatarFallback>
                            </Avatar>
                            <span className="min-w-0 text-left">
                              <span className="orders-vendor-name">{displayName}</span>
                              {vendorEmail && vendorEmail !== displayName && (
                                <span className="orders-vendor-email">{vendorEmail}</span>
                              )}
                            </span>
                          </button>
                        </td>
                      )}
                      <td className="orders-td">
                        <span className="orders-phone">
                          <Phone className="h-3.5 w-3.5 shrink-0 text-[#a1acb8]" aria-hidden />
                          {order.phone_number || "—"}
                        </span>
                      </td>
                      <td className="orders-td">
                        <OrderStatusBadge status={order.status} />
                      </td>
                      <td className="orders-td">
                        <span className="orders-data-pill">
                          {networkIcon ? (
                            <span className="orders-network-icon-wrap">
                              <img src={networkIcon} alt="" />
                            </span>
                          ) : (
                            <span className="orders-network-icon-wrap orders-network-icon-wrap--muted" />
                          )}
                          <span className="font-medium text-[#566a7f]">{dataSize}</span>
                        </span>
                      </td>
                      <td className="orders-td">
                        <OrderSourceBadge source={source} />
                      </td>
                      <td className="orders-td">
                        <div className="orders-date-cell">
                          <span className="orders-date-primary">
                            {format(new Date(order.created_at), "MMM dd, yyyy")}
                          </span>
                          <span className="orders-date-relative">
                            {formatDistanceToNow(new Date(order.created_at), { addSuffix: true })}
                          </span>
                        </div>
                      </td>
                      <td className="orders-td orders-td--amount">
                        <span className="orders-amount">
                          <span className="orders-amount-currency">GHS</span>
                          {Number(order.amount).toLocaleString(undefined, {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </span>
                      </td>
                      <td className="orders-td orders-td--actions">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="orders-action-btn"
                              aria-label="Order actions"
                            >
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end" className="w-52">
                            <DropdownMenuItem onClick={() => onViewDetails(order)}>
                              <Eye className="h-4 w-4 mr-2" />
                              View details
                            </DropdownMenuItem>
                            {(allowedStatusChanges === undefined || allowedStatusChanges.length > 0) && (
                              <>
                                <DropdownMenuSeparator />
                                {(allowedStatusChanges || ORDER_STATUSES.map((s) => s.value))
                                  .filter((status) => status !== order.status)
                                  .map((statusValue) => {
                                    const statusConfig = ORDER_STATUSES.find((s) => s.value === statusValue);
                                    if (!statusConfig) return null;
                                    const Icon =
                                      statusIcons[statusConfig.value as keyof typeof statusIcons] || Clock;
                                    return (
                                      <DropdownMenuItem
                                        key={statusConfig.value}
                                        onClick={() => onStatusChange(order, statusConfig.value as OrderStatus)}
                                        disabled={statusConfig.value === "refunded" && !!order.refunded_at}
                                      >
                                        <Icon className="h-4 w-4 mr-2" />
                                        Mark as {statusConfig.label}
                                      </DropdownMenuItem>
                                    );
                                  })}
                              </>
                            )}
                            {onEdit && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => onEdit(order)}>
                                  <Pencil className="h-4 w-4 mr-2" />
                                  Edit order
                                </DropdownMenuItem>
                              </>
                            )}
                            {allowAddNote && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem onClick={() => onAddNote(order)}>
                                  <MessageSquare className="h-4 w-4 mr-2" />
                                  Add note
                                </DropdownMenuItem>
                              </>
                            )}
                            {onTrash && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => onTrash(order)}
                                  className="text-destructive focus:text-destructive"
                                >
                                  <Trash2 className="h-4 w-4 mr-2" />
                                  Move to trash
                                </DropdownMenuItem>
                              </>
                            )}
                            {onRestore && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => onRestore(order)}
                                  className="text-green-600 focus:text-green-600"
                                >
                                  <RotateCcw className="h-4 w-4 mr-2" />
                                  Restore
                                </DropdownMenuItem>
                              </>
                            )}
                            {onPermanentDelete && (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  onClick={() => onPermanentDelete(order)}
                                  className="text-destructive focus:text-destructive font-medium"
                                >
                                  <Trash2 className="h-4 w-4 mr-2" />
                                  Delete permanently
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
