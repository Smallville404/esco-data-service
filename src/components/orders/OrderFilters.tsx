import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { Search, Calendar } from "lucide-react";
import { cn } from "@/lib/utils";
import { ORDER_STATUSES, OrderStatus } from "./types";

interface OrderFiltersProps {
  searchTerm: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusChange: (value: string) => void;
  dateFrom: string;
  onDateFromChange: (value: string) => void;
  dateTo: string;
  onDateToChange: (value: string) => void;
  statusCounts: Record<string, number>;
}

export function OrderFilters({
  searchTerm,
  onSearchChange,
  statusFilter,
  onStatusChange,
  dateFrom,
  onDateFromChange,
  dateTo,
  onDateToChange,
  statusCounts,
}: OrderFiltersProps) {
  return (
    <>
      {/* Status Pills */}
      <div className="flex flex-wrap items-center gap-3">
        {statusCounts.all > 0 && (
          <button
            type="button"
            onClick={() => onStatusChange("all")}
            className={cn(
              "flex items-center gap-3 rounded-full border px-4 py-2 text-sm transition-colors shadow-sm",
              statusFilter === "all"
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background hover:bg-muted/60 text-foreground"
            )}
          >
            <span className="whitespace-nowrap">All</span>
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold",
                statusFilter === "all" ? "bg-white text-amber-900" : "bg-amber-200 text-amber-900"
              )}
            >
              {statusCounts.all}
            </span>
          </button>
        )}
        {ORDER_STATUSES.filter((status) => (statusCounts[status.value] || 0) > 0).map((status) => (
          <button
            key={status.value}
            type="button"
            onClick={() => onStatusChange(status.value)}
            className={cn(
              "flex items-center gap-3 rounded-full border px-4 py-2 text-sm transition-colors shadow-sm",
              statusFilter === status.value
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-background hover:bg-muted/60 text-foreground"
            )}
          >
            <span className="whitespace-nowrap">{status.label}</span>
            <span
              className={cn(
                "flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold",
                status.value === "completed"
                  ? "bg-emerald-600 text-white"
                  : statusFilter === status.value
                    ? "bg-white text-amber-900"
                    : "bg-amber-200 text-amber-900"
              )}
            >
              {statusCounts[status.value] || 0}
            </span>
          </button>
        ))}
      </div>

      {/* Search and Date Filters */}
      <Card className="glass mt-4">
        <CardContent className="p-4">
          <div className="flex flex-col lg:flex-row gap-4">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by ID, phone, or customer..."
                value={searchTerm}
                onChange={(e) => onSearchChange(e.target.value)}
                className="pl-10"
              />
            </div>
            <div className="flex gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <Input 
                  type="date" 
                  value={dateFrom} 
                  onChange={(e) => onDateFromChange(e.target.value)} 
                  className="w-36" 
                />
                <span className="text-muted-foreground">to</span>
                <Input 
                  type="date" 
                  value={dateTo} 
                  onChange={(e) => onDateToChange(e.target.value)} 
                  className="w-36" 
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </>
  );
}
