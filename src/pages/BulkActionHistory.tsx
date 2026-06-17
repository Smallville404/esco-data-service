import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format } from "date-fns";
import {
  History,
  Search,
  RefreshCw,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Loader2,
  ClipboardList,
  Users,
  ShoppingBag,
  Zap,
  Filter,
  ShieldAlert,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface AuditLog {
  id: string;
  user_id: string;
  action: string;
  entity_type: string;
  entity_id: string | null;
  old_data: unknown;
  new_data: unknown;
  created_at: string;
  user_profile?: {
    full_name: string | null;
    email: string;
    role: string;
  } | null;
}

const BULK_ACTION_KEYWORDS = [
  "bulk_confirm",
  "bulk_cancel",
  "bulk_complete",
  "bulk_update",
  "bulk_delete",
  "bulk_recovery",
  "recover_lost",
  "batch_",
];

const actionConfig: Record<string, { label: string; color: string; icon: typeof CheckCircle2 }> = {
  bulk_confirm: { label: "Bulk Confirm", color: "bg-green-500/10 text-green-600 border-green-500/20", icon: CheckCircle2 },
  bulk_cancel: { label: "Bulk Cancel", color: "bg-red-500/10 text-red-600 border-red-500/20", icon: XCircle },
  bulk_complete: { label: "Bulk Complete", color: "bg-blue-500/10 text-blue-600 border-blue-500/20", icon: CheckCircle2 },
  bulk_update: { label: "Bulk Update", color: "bg-yellow-500/10 text-yellow-600 border-yellow-500/20", icon: Zap },
  bulk_delete: { label: "Bulk Delete", color: "bg-destructive/10 text-destructive border-destructive/20", icon: XCircle },
  bulk_recovery: { label: "Bulk Recovery", color: "bg-purple-500/10 text-purple-600 border-purple-500/20", icon: RefreshCw },
  recover_lost: { label: "Recover Lost Orders", color: "bg-purple-500/10 text-purple-600 border-purple-500/20", icon: RefreshCw },
  default: { label: "Bulk Action", color: "bg-muted text-muted-foreground border-border", icon: ClipboardList },
};

function getActionConfig(action: string) {
  for (const key of Object.keys(actionConfig)) {
    if (key !== "default" && action.toLowerCase().includes(key)) {
      return actionConfig[key];
    }
  }
  return actionConfig.default;
}

export default function BulkActionHistory() {
  const { role } = useAuth();
  const [search, setSearch] = useState("");
  const [entityFilter, setEntityFilter] = useState("all");

  const isSuperAdmin = role === "super_admin";

  const { data: logs, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["bulk-action-history"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("audit_logs")
        .select("*")
        .or(BULK_ACTION_KEYWORDS.map((kw) => `action.ilike.%${kw}%`).join(","))
        .order("created_at", { ascending: false })
        .limit(500);

      if (error) throw error;

      if (!data?.length) return [];

      const userIds = [...new Set(data.map((l) => l.user_id).filter(Boolean))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email, role")
        .in("id", userIds);

      const profileMap = new Map(profiles?.map((p) => [p.id, p]) || []);

      return data.map((log) => ({
        ...log,
        user_profile: profileMap.get(log.user_id) || null,
      })) as AuditLog[];
    },
    enabled: isSuperAdmin,
  });

  const filtered = (logs || []).filter((log) => {
    const searchLower = search.toLowerCase();
    const matchesSearch =
      !search ||
      log.action.toLowerCase().includes(searchLower) ||
      log.entity_type?.toLowerCase().includes(searchLower) ||
      log.user_profile?.full_name?.toLowerCase().includes(searchLower) ||
      log.user_profile?.email?.toLowerCase().includes(searchLower);

    const matchesEntity =
      entityFilter === "all" || log.entity_type?.toLowerCase() === entityFilter.toLowerCase();

    return matchesSearch && matchesEntity;
  });

  const entityTypes = [...new Set((logs || []).map((l) => l.entity_type).filter(Boolean))];

  const totalBulk = logs?.length || 0;
  const entityTypeCounts: Record<string, number> = {};
  (logs || []).forEach((l) => {
    if (l.entity_type) {
      entityTypeCounts[l.entity_type] = (entityTypeCounts[l.entity_type] || 0) + 1;
    }
  });

  const statCards = [
    {
      label: "Total Bulk Actions",
      value: String(totalBulk),
      meta: "Logged operations",
      icon: History,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "All",
    },
    {
      label: "Orders Affected",
      value: String(entityTypeCounts["storefront_orders"] || 0),
      meta: "Storefront order batches",
      icon: ShoppingBag,
      cardClass: "border-sky-200 from-sky-50 to-white",
      accentClass: "bg-sky-500",
      chip: "Orders",
    },
    {
      label: "Entity Types",
      value: String(entityTypes.length),
      meta: "Distinct targets",
      icon: Users,
      cardClass: "border-violet-200 from-violet-50 to-white",
      accentClass: "bg-violet-500",
      chip: "Types",
    },
  ];

  if (!isSuperAdmin) {
    return (
      <div className="orders-sneat-page bulk-action-history-page flex min-h-[400px] items-center justify-center pb-20 md:pb-8">
        <div className="max-w-md rounded-xl border border-[#e6e9ef] bg-white p-8 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/10 text-rose-500">
            <ShieldAlert className="h-7 w-7" />
          </div>
          <h2 className="text-xl font-extrabold text-[#233446]">Access Denied</h2>
          <p className="mt-2 text-sm text-[#697a8d]">
            Only Super Admins can view bulk action history.
          </p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="orders-sneat-page wallet-topups-page bulk-action-history-page pb-20 md:pb-8">
        <div className="space-y-3">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-80" />
        </div>
        <div className="wallet-topups-stat-grid mt-6 md:grid-cols-3">
          {[...Array(3)].map((_, i) => (
            <Skeleton key={i} className="h-32 rounded-2xl" />
          ))}
        </div>
        <Skeleton className="mt-6 h-96 rounded-xl" />
      </div>
    );
  }

  return (
    <div className="orders-sneat-page wallet-topups-page bulk-action-history-page pb-20 md:pb-8">
      <div className="orders-heading">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f97316]/20 bg-[#f97316]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#f97316]">
            <ClipboardList className="h-3.5 w-3.5" />
            Bulk Operations
          </div>
          <p className="text-sm text-[#697a8d] mt-2">
            Review all bulk and recovery operations performed on the platform.
          </p>
        </div>
        <div className="orders-heading-actions flex-wrap w-full sm:w-auto">
          <Button
            variant="outline"
            className="h-10 flex-1 sm:flex-none rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={() => refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={cn("h-4 w-4 mr-2", isFetching && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="wallet-topups-stat-grid md:grid-cols-3">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <div
              key={stat.label}
              className={cn("wallet-topups-stat-card bg-gradient-to-br", stat.cardClass)}
            >
              <div className={cn("stat-accent", stat.accentClass)} />
              <div className="flex items-center justify-between gap-3">
                <div className={cn("stat-icon", stat.accentClass)}>
                  <Icon className="h-5 w-5" />
                </div>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white/80 text-[#697a8d]">
                  {stat.chip}
                </span>
              </div>
              <span>{stat.label}</span>
              <strong>{stat.value}</strong>
              <p>{stat.meta}</p>
            </div>
          );
        })}
      </div>

      <div className="wallet-history-card">
        <div className="flex flex-col gap-1 border-b border-[#e6e9ef] px-4 py-4 sm:px-6">
          <h3 className="text-base font-extrabold text-[#233446]">Bulk Operations Log</h3>
          <p className="text-sm text-[#697a8d]">
            Showing {filtered.length} of {totalBulk} logged actions
          </p>
        </div>

        <div className="wallet-topups-toolbar">
          <div className="wallet-topups-search">
            <Search />
            <input
              type="search"
              placeholder="Search by action, entity, or user..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          <div className="wallet-topups-filter-row">
            <Select value={entityFilter} onValueChange={setEntityFilter}>
              <SelectTrigger className="wallet-topups-filter-btn h-11 w-full min-w-[140px] border-[#e6e9ef] font-bold sm:w-[180px]">
                <Filter className="h-4 w-4" />
                <SelectValue placeholder="All Entities" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Entities</SelectItem>
                {entityTypes.map((et) => (
                  <SelectItem key={et} value={et}>
                    {et}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {search.trim() && (
              <button type="button" className="wallet-topups-filter-btn" onClick={() => setSearch("")}>
                Clear
              </button>
            )}
          </div>
        </div>

        <div className="orders-table-toolbar border-t border-[#e4e6ef]">
          <div>
            <h5>Action History</h5>
            <small>Batch confirms, cancellations, recoveries, and updates</small>
          </div>
        </div>

        <div className="wallet-table-wrap">
          {filtered.length === 0 ? (
            <div className="bulk-action-empty">
              <History className="h-12 w-12 text-[#697a8d]/30" />
              <p>No bulk actions recorded yet</p>
              <span>Operations will appear here when admins run batch actions.</span>
            </div>
          ) : (
            <table className="wallet-table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Action</th>
                  <th>Entity</th>
                  <th>Performed By</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((log) => {
                  const cfg = getActionConfig(log.action);
                  const Icon = cfg.icon;
                  const newData = log.new_data as Record<string, unknown> | null;
                  const count = newData?.count || newData?.affected_count || newData?.processed || null;

                  return (
                    <tr key={log.id}>
                      <td data-label="Date">
                        <span className="block text-sm font-medium text-[#697a8d]">
                          {format(new Date(log.created_at), "MMM d, yyyy")}
                        </span>
                        <span className="block text-xs text-[#a1acb8]">
                          {format(new Date(log.created_at), "h:mm a")}
                        </span>
                      </td>
                      <td data-label="Action">
                        <Badge className={cn("flex w-fit items-center gap-1 border", cfg.color)}>
                          <Icon className="h-3 w-3" />
                          {cfg.label}
                        </Badge>
                        <span className="mt-1 block font-mono text-xs text-[#697a8d]">{log.action}</span>
                      </td>
                      <td data-label="Entity">
                        <strong className="text-sm text-[#233446]">{log.entity_type || "—"}</strong>
                        {log.entity_id && (
                          <span className="mt-0.5 block font-mono text-xs text-[#697a8d]">
                            {log.entity_id.slice(0, 12)}…
                          </span>
                        )}
                      </td>
                      <td data-label="Performed By" className="wallet-user-cell">
                        <strong>{log.user_profile?.full_name || log.user_profile?.email || "System"}</strong>
                        {log.user_profile?.role && (
                          <span className="capitalize">{log.user_profile.role.replace("_", " ")}</span>
                        )}
                      </td>
                      <td data-label="Details">
                        {count ? (
                          <strong className="text-sm text-[#f97316]">{String(count)} records</strong>
                        ) : newData ? (
                          <span className="font-mono text-xs text-[#697a8d]">
                            {JSON.stringify(newData).slice(0, 60)}
                            {JSON.stringify(newData).length > 60 ? "…" : ""}
                          </span>
                        ) : (
                          <span className="text-[#a1acb8]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
