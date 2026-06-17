import { useState, useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Navigate } from "react-router-dom";
import { format } from "date-fns";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Skeleton } from "@/components/ui/skeleton";
import {
  RefreshCw,
  Search,
  Webhook,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Eye,
  Filter,
  Activity,
} from "lucide-react";

interface WebhookLog {
  id: string;
  source: string;
  endpoint: string;
  method: string;
  payload: any;
  headers: any;
  response_status: number | null;
  response_body: any;
  processing_time_ms: number | null;
  status: "received" | "processed" | "failed" | "rejected";
  error_message: string | null;
  external_ref: string | null;
  transaction_id: string | null;
  ip_address: string | null;
  created_at: string;
}

const statusConfig = {
  received: { icon: Clock, color: "bg-blue-500/10 text-blue-500 border-blue-500/20", label: "Received" },
  processed: { icon: CheckCircle2, color: "bg-green-500/10 text-green-500 border-green-500/20", label: "Processed" },
  failed: { icon: XCircle, color: "bg-red-500/10 text-red-500 border-red-500/20", label: "Failed" },
  rejected: { icon: AlertCircle, color: "bg-orange-500/10 text-orange-500 border-orange-500/20", label: "Rejected" },
};

export default function WebhookLogs() {
  const { profile, isLoading: authLoading } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedLog, setSelectedLog] = useState<WebhookLog | null>(null);

  // Restrict to super_admin only
  if (!authLoading && profile?.role !== "super_admin") {
    return <Navigate to="/dashboard" replace />;
  }

  const { data: logs, isLoading, refetch, isRefetching } = useQuery({
    queryKey: ["webhook-logs", statusFilter],
    queryFn: async () => {
      let query = supabase
        .from("webhook_logs")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(200);

      if (statusFilter !== "all") {
        query = query.eq("status", statusFilter);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as WebhookLog[];
    },
    refetchInterval: useVisibilityPolling(120000), // 2 min, visibility-aware
  });

  // Real-time subscription
  useEffect(() => {
    const channel = supabase
      .channel("webhook-logs-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "webhook_logs" },
        () => {
          refetch();
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [refetch]);

  const filteredLogs = logs?.filter((log) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      log.external_ref?.toLowerCase().includes(query) ||
      log.transaction_id?.toLowerCase().includes(query) ||
      log.ip_address?.toLowerCase().includes(query) ||
      log.error_message?.toLowerCase().includes(query)
    );
  });

  const stats = {
    total: logs?.length || 0,
    processed: logs?.filter((l) => l.status === "processed").length || 0,
    failed: logs?.filter((l) => l.status === "failed").length || 0,
    rejected: logs?.filter((l) => l.status === "rejected").length || 0,
  };

  if (authLoading) {
    return (
      <div className="container mx-auto p-6 space-y-6">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-24" />
          ))}
        </div>
        <Skeleton className="h-96" />
      </div>
    );
  }

  return (
    <div className="container mx-auto p-6 space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="p-2 bg-primary/10 rounded-lg">
            <Webhook className="h-6 w-6 text-primary" />
          </div>
          <div>
            <h1 className="text-2xl font-bold">Webhook Logs</h1>
            <p className="text-muted-foreground text-sm">
              Monitor incoming Moolre payment callbacks
            </p>
          </div>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => refetch()}
          disabled={isRefetching}
        >
          <RefreshCw className={`h-4 w-4 mr-2 ${isRefetching ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <Activity className="h-8 w-8 text-muted-foreground" />
              <div>
                <p className="text-2xl font-bold">{stats.total}</p>
                <p className="text-sm text-muted-foreground">Total Webhooks</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <CheckCircle2 className="h-8 w-8 text-green-500" />
              <div>
                <p className="text-2xl font-bold">{stats.processed}</p>
                <p className="text-sm text-muted-foreground">Processed</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <XCircle className="h-8 w-8 text-red-500" />
              <div>
                <p className="text-2xl font-bold">{stats.failed}</p>
                <p className="text-sm text-muted-foreground">Failed</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="pt-4">
            <div className="flex items-center gap-3">
              <AlertCircle className="h-8 w-8 text-orange-500" />
              <div>
                <p className="text-2xl font-bold">{stats.rejected}</p>
                <p className="text-sm text-muted-foreground">Rejected</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card>
        <CardContent className="pt-4">
          <div className="flex flex-col sm:flex-row gap-4">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by reference, transaction ID, IP..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="w-[180px]">
                <Filter className="h-4 w-4 mr-2" />
                <SelectValue placeholder="Filter by status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="received">Received</SelectItem>
                <SelectItem value="processed">Processed</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
                <SelectItem value="rejected">Rejected</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Logs Table */}
      <Card>
        <CardHeader>
          <CardTitle className="text-lg">Recent Webhooks</CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : filteredLogs?.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground">
              <Webhook className="h-12 w-12 mx-auto mb-4 opacity-50" />
              <p>No webhook logs found</p>
              <p className="text-sm mt-1">
                Webhooks will appear here when Moolre sends payment callbacks
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Time</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>External Ref</TableHead>
                    <TableHead>Transaction ID</TableHead>
                    <TableHead>Response</TableHead>
                    <TableHead>Processing</TableHead>
                    <TableHead>IP</TableHead>
                    <TableHead></TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredLogs?.map((log) => {
                    const config = statusConfig[log.status];
                    const StatusIcon = config.icon;
                    return (
                      <TableRow key={log.id} className="cursor-pointer hover:bg-muted/50">
                        <TableCell className="whitespace-nowrap">
                          <span className="text-sm">
                            {format(new Date(log.created_at), "MMM d, HH:mm:ss")}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className={config.color}>
                            <StatusIcon className="h-3 w-3 mr-1" />
                            {config.label}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          <span className="font-mono text-xs max-w-[200px] truncate block">
                            {log.external_ref || "-"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <span className="font-mono text-xs">
                            {log.transaction_id || "-"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              log.response_status && log.response_status < 300
                                ? "default"
                                : log.response_status && log.response_status < 500
                                ? "secondary"
                                : "destructive"
                            }
                          >
                            {log.response_status || "-"}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {log.processing_time_ms ? (
                            <span className="text-sm">
                              {log.processing_time_ms}ms
                            </span>
                          ) : (
                            "-"
                          )}
                        </TableCell>
                        <TableCell>
                          <span className="font-mono text-xs text-muted-foreground">
                            {log.ip_address?.split(",")[0] || "-"}
                          </span>
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="icon"
                            onClick={() => setSelectedLog(log)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Detail Modal */}
      <Dialog open={!!selectedLog} onOpenChange={() => setSelectedLog(null)}>
        <DialogContent className="max-w-3xl max-h-[90vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Webhook className="h-5 w-5" />
              Webhook Details
            </DialogTitle>
          </DialogHeader>
          {selectedLog && (
            <ScrollArea className="max-h-[70vh]">
              <div className="space-y-4 pr-4">
                {/* Summary */}
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-sm text-muted-foreground">Status</p>
                    <Badge
                      variant="outline"
                      className={statusConfig[selectedLog.status].color}
                    >
                      {statusConfig[selectedLog.status].label}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Time</p>
                    <p className="font-medium">
                      {format(new Date(selectedLog.created_at), "PPpp")}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">External Ref</p>
                    <p className="font-mono text-sm break-all">
                      {selectedLog.external_ref || "-"}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Transaction ID</p>
                    <p className="font-mono text-sm">
                      {selectedLog.transaction_id || "-"}
                    </p>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Response Status</p>
                    <Badge
                      variant={
                        selectedLog.response_status && selectedLog.response_status < 300
                          ? "default"
                          : "destructive"
                      }
                    >
                      {selectedLog.response_status || "-"}
                    </Badge>
                  </div>
                  <div>
                    <p className="text-sm text-muted-foreground">Processing Time</p>
                    <p className="font-medium">
                      {selectedLog.processing_time_ms
                        ? `${selectedLog.processing_time_ms}ms`
                        : "-"}
                    </p>
                  </div>
                </div>

                {/* Error Message */}
                {selectedLog.error_message && (
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Error Message</p>
                    <div className="p-3 bg-red-500/10 border border-red-500/20 rounded-md">
                      <p className="text-sm text-red-500">{selectedLog.error_message}</p>
                    </div>
                  </div>
                )}

                {/* Payload */}
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Request Payload</p>
                  <pre className="p-3 bg-muted rounded-md overflow-x-auto text-xs">
                    {JSON.stringify(selectedLog.payload, null, 2)}
                  </pre>
                </div>

                {/* Response */}
                {selectedLog.response_body && (
                  <div>
                    <p className="text-sm text-muted-foreground mb-1">Response Body</p>
                    <pre className="p-3 bg-muted rounded-md overflow-x-auto text-xs">
                      {JSON.stringify(selectedLog.response_body, null, 2)}
                    </pre>
                  </div>
                )}

                {/* Headers */}
                <div>
                  <p className="text-sm text-muted-foreground mb-1">Request Headers</p>
                  <pre className="p-3 bg-muted rounded-md overflow-x-auto text-xs">
                    {JSON.stringify(selectedLog.headers, null, 2)}
                  </pre>
                </div>

                {/* IP Address */}
                <div>
                  <p className="text-sm text-muted-foreground">IP Address</p>
                  <p className="font-mono text-sm">{selectedLog.ip_address || "-"}</p>
                </div>
              </div>
            </ScrollArea>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
