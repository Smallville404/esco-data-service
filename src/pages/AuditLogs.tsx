import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { DataTable, Column } from "@/components/shared/DataTable";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { format } from "date-fns";
import { 
  FileText, 
  Search, 
  Filter,
  User,
  DollarSign,
  ShieldCheck,
  RefreshCw,
  Wallet,
  ShoppingCart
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

const actionIcons: Record<string, typeof User> = {
  wallet: Wallet,
  transaction: ShoppingCart,
  profile: User,
  approval: ShieldCheck,
  default: FileText,
};

export default function AuditLogs() {
  const { role } = useAuth();
  const [search, setSearch] = useState("");
  const [actionFilter, setActionFilter] = useState("all");
  const [entityFilter, setEntityFilter] = useState("all");

  const { data: logs, isLoading, refetch } = useQuery({
    queryKey: ["audit-logs", actionFilter, entityFilter],
    queryFn: async () => {
      // First get the audit logs
      const { data: auditData, error: auditError } = await supabase
        .from("audit_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(500);

      if (auditError) throw auditError;
      
      // Then get profiles for the user_ids
      const userIds = [...new Set(auditData.map(log => log.user_id))];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email, role")
        .in("id", userIds);
      
      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
      
      // Combine and filter
      const logsWithProfiles = auditData.map(log => ({
        ...log,
        user_profile: profileMap.get(log.user_id) || null,
      }));

      let filteredLogs = logsWithProfiles;
      if (actionFilter !== "all") {
        filteredLogs = filteredLogs.filter(l => l.action.toLowerCase().includes(actionFilter.toLowerCase()));
      }
      if (entityFilter !== "all") {
        filteredLogs = filteredLogs.filter(l => l.entity_type === entityFilter);
      }

      return filteredLogs as AuditLog[];
    },
    enabled: role === "super_admin" || role === "admin",
  });

  if (role !== "super_admin" && role !== "admin") {
    return (
      <div className="flex items-center justify-center h-[50vh]">
        <p className="text-muted-foreground">Access denied. Admin access required.</p>
      </div>
    );
  }

  const filteredLogs = logs?.filter((log) => {
    if (!search) return true;
    const searchLower = search.toLowerCase();
    return (
      log.action.toLowerCase().includes(searchLower) ||
      log.entity_type.toLowerCase().includes(searchLower) ||
      log.user_profile?.email.toLowerCase().includes(searchLower) ||
      log.user_profile?.full_name?.toLowerCase().includes(searchLower)
    );
  });

  const columns: Column<AuditLog>[] = [
    {
      key: "timestamp",
      header: "Timestamp",
      render: (log) => (
        <span className="text-sm text-muted-foreground whitespace-nowrap">
          {format(new Date(log.created_at), "MMM dd, yyyy HH:mm:ss")}
        </span>
      ),
    },
    {
      key: "user",
      header: "User",
      render: (log) => (
        <div className="flex items-center gap-2">
          <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center">
            <User className="h-4 w-4 text-primary" />
          </div>
          <div>
            <p className="text-sm font-medium text-foreground">
              {log.user_profile?.full_name || "Unknown"}
            </p>
            <p className="text-xs text-muted-foreground">{log.user_profile?.email}</p>
          </div>
        </div>
      ),
    },
    {
      key: "action",
      header: "Action",
      render: (log) => {
        const Icon = actionIcons[log.entity_type] || actionIcons.default;
        return (
          <div className="flex items-center gap-2">
            <div className="h-6 w-6 rounded bg-secondary flex items-center justify-center">
              <Icon className="h-3 w-3 text-muted-foreground" />
            </div>
            <span className="text-sm font-medium capitalize">
              {log.action.replace(/_/g, " ")}
            </span>
          </div>
        );
      },
    },
    {
      key: "entity",
      header: "Entity",
      render: (log) => (
        <div>
          <span className={cn(
            "px-2 py-1 rounded text-xs font-medium uppercase",
            log.entity_type === "wallet" && "bg-success/10 text-success",
            log.entity_type === "transaction" && "bg-primary/10 text-primary",
            log.entity_type === "profile" && "bg-warning/10 text-warning",
            !["wallet", "transaction", "profile"].includes(log.entity_type) && "bg-muted text-muted-foreground"
          )}>
            {log.entity_type}
          </span>
          {log.entity_id && (
            <p className="text-xs text-muted-foreground mt-1 font-mono">
              #{log.entity_id.slice(0, 8)}
            </p>
          )}
        </div>
      ),
    },
    {
      key: "details",
      header: "Details",
      render: (log) => {
        const changes: string[] = [];
        if (log.new_data && typeof log.new_data === "object" && !Array.isArray(log.new_data)) {
          const data = log.new_data as Record<string, unknown>;
          Object.entries(data).forEach(([key, value]) => {
            if (key === "amount") {
              changes.push(`Amount: GHS ${value}`);
            } else if (key === "balance") {
              changes.push(`Balance: GHS ${value}`);
            } else if (typeof value !== "object") {
              changes.push(`${key}: ${value}`);
            }
          });
        }
        return (
          <div className="max-w-xs">
            {changes.length > 0 ? (
              <ul className="text-xs text-muted-foreground space-y-1">
                {changes.slice(0, 3).map((change, i) => (
                  <li key={i} className="truncate">{change}</li>
                ))}
                {changes.length > 3 && (
                  <li className="text-primary">+{changes.length - 3} more</li>
                )}
              </ul>
            ) : (
              <span className="text-xs text-muted-foreground">—</span>
            )}
          </div>
        );
      },
    },
  ];

  const uniqueActions = [...new Set(logs?.map((l) => l.action.split("_")[0]) || [])];
  const uniqueEntities = [...new Set(logs?.map((l) => l.entity_type) || [])];

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">Audit Logs</h1>
          <p className="text-sm sm:text-base text-muted-foreground">Track all sensitive actions and changes</p>
        </div>
        <Button variant="outline" size="sm" onClick={() => refetch()} className="w-full sm:w-auto">
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* Filters */}
      <div className="glass rounded-xl p-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative sm:col-span-2 lg:col-span-2">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search logs..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-10"
            />
          </div>
          <Select value={actionFilter} onValueChange={setActionFilter}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Action" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Actions</SelectItem>
              {uniqueActions.map((action) => (
                <SelectItem key={action} value={action} className="capitalize">
                  {action}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={entityFilter} onValueChange={setEntityFilter}>
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Entity" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Entities</SelectItem>
              {uniqueEntities.map((entity) => (
                <SelectItem key={entity} value={entity} className="capitalize">
                  {entity}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Logs Table */}
      <div className="glass rounded-xl p-4 sm:p-6">
        <DataTable
          columns={columns}
          data={filteredLogs || []}
          keyExtractor={(log) => log.id}
          isLoading={isLoading}
          emptyMessage="No audit logs found"
        />
      </div>
    </div>
  );
}
