import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ScrollArea } from "@/components/ui/scroll-area";
import { 
  RefreshCw, 
  Clock, 
  CheckCircle, 
  XCircle, 
  AlertCircle,
  Activity,
  Wallet,
  Search,
  TrendingUp,
  ExternalLink,
  FileText,
  Trash2,
} from "lucide-react";
import { format, formatDistanceToNow, subHours, differenceInHours } from "date-fns";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface PendingTopup {
  id: string;
  user_id: string;
  amount: number;
  status: string;
  reference: string;
  created_at: string;
  profiles?: {
    full_name: string | null;
    email: string;
    phone_number: string | null;
  };
}

interface CronLog {
  id: string;
  action: string;
  status: string;
  created_at: string;
  transaction_id: string | null;
  external_reference: string | null;
  error_message: string | null;
  processing_time_ms: number | null;
  response_payload: any;
  request_payload: any;
}

export default function MoolreCronMonitor() {
  const { role } = useAuth();
  const [searchTerm, setSearchTerm] = useState("");
  const [activeTab, setActiveTab] = useState("overview");
  const [selectedTransaction, setSelectedTransaction] = useState<PendingTopup | null>(null);
  const [transactionLogs, setTransactionLogs] = useState<CronLog[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const isSuperAdmin = role === "super_admin";

  // Fetch pending instant topups (all pending, not just 24h)
  const { data: pendingTopups, isLoading: loadingPending, refetch: refetchPending } = useQuery({
    queryKey: ["pending-instant-topups"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select(`
          id,
          user_id,
          amount,
          status,
          reference,
          created_at,
          profiles!transactions_user_id_fkey(full_name, email, phone_number)
        `)
        .eq("type", "credit")
        .eq("status", "pending")
        .not("reference", "is", null)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as unknown as PendingTopup[];
    },
    enabled: isSuperAdmin,
    refetchInterval: useVisibilityPolling(120000),
  });

  // Fetch cron logs from external_api_logs for verify-pending-topups
  const { data: cronLogs, isLoading: loadingCronLogs, refetch: refetchLogs } = useQuery({
    queryKey: ["moolre-cron-logs"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("external_api_logs")
        .select("*")
        .eq("action", "verify-pending-topup")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as CronLog[];
    },
    enabled: isSuperAdmin,
    refetchInterval: useVisibilityPolling(120000),
  });

  // Fetch confirmed transactions (processed by cron)
  const { data: confirmedTopups, isLoading: loadingConfirmed, refetch: refetchConfirmed } = useQuery({
    queryKey: ["cron-confirmed-topups"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select(`
          id,
          user_id,
          amount,
          status,
          reference,
          created_at,
          updated_at,
          description,
          profiles!transactions_user_id_fkey(full_name, email, phone_number)
        `)
        .eq("type", "credit")
        .like("description", "%Instant Top-up%")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as unknown as (PendingTopup & { updated_at: string; description: string })[];
    },
    enabled: isSuperAdmin,
    refetchInterval: useVisibilityPolling(120000),
  });

  // Fetch failed transactions (credit type that failed verification)
  const { data: failedTopups, isLoading: loadingFailed } = useQuery({
    queryKey: ["cron-failed-topups"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("transactions")
        .select(`
          id,
          user_id,
          amount,
          status,
          reference,
          created_at,
          description,
          profiles!transactions_user_id_fkey(full_name, email, phone_number)
        `)
        .eq("type", "credit")
        .eq("status", "failed")
        .not("reference", "is", null)
        .gte("created_at", subHours(new Date(), 48).toISOString())
        .order("created_at", { ascending: false })
        .limit(50);
      if (error) throw error;
      return data as unknown as PendingTopup[];
    },
    enabled: isSuperAdmin,
  });

  const handleRefreshAll = () => {
    refetchPending();
    refetchLogs();
    refetchConfirmed();
  };

  // View logs for a specific transaction
  const handleViewLogs = async (topup: PendingTopup) => {
    setSelectedTransaction(topup);
    setLoadingLogs(true);
    try {
      const { data, error } = await supabase
        .from("external_api_logs")
        .select("*")
        .eq("action", "verify-pending-topup")
        .or(`transaction_id.eq.${topup.id},external_reference.eq.${topup.reference}`)
        .order("created_at", { ascending: false })
        .limit(50);
      
      if (error) throw error;
      setTransactionLogs(data as CronLog[]);
    } catch (err) {
      console.error("Error fetching logs:", err);
      toast.error("Failed to fetch logs");
    } finally {
      setLoadingLogs(false);
    }
  };

  // Delete a pending transaction
  const handleDeleteTransaction = async (id: string) => {
    if (!confirm("Are you sure you want to permanently delete this pending transaction?")) {
      return;
    }
    
    setDeletingId(id);
    try {
      const { error } = await supabase
        .from("transactions")
        .delete()
        .eq("id", id)
        .eq("status", "pending");
      
      if (error) throw error;
      toast.success("Transaction deleted successfully");
      refetchPending();
    } catch (err) {
      console.error("Delete error:", err);
      toast.error("Failed to delete transaction");
    } finally {
      setDeletingId(null);
    }
  };

  // Calculate statistics
  const stats = {
    pending: pendingTopups?.length || 0,
    confirmed: confirmedTopups?.length || 0,
    failed: failedTopups?.length || 0,
    totalConfirmedAmount: confirmedTopups?.reduce((sum, t) => sum + t.amount, 0) || 0,
    lastCronRun: cronLogs?.[0]?.created_at,
    successRate: cronLogs?.length 
      ? Math.round((cronLogs.filter(l => l.status === "success").length / cronLogs.length) * 100) 
      : 0,
  };

  // Filter logs by search
  const filteredLogs = cronLogs?.filter(
    (log) =>
      log.external_reference?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      log.transaction_id?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const filteredPending = pendingTopups?.filter(
    (t) =>
      t.reference?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.profiles?.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      t.profiles?.full_name?.toLowerCase().includes(searchTerm.toLowerCase())
  );

  // Check if transaction is older than 2 days
  const isOlderThan2Days = (dateStr: string) => {
    return differenceInHours(new Date(), new Date(dateStr)) > 48;
  };

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <Card className="p-8">
          <p className="text-muted-foreground">Access restricted to Super Admins only.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h1 className="text-2xl font-bold">Moolre Cron Monitor</h1>
          <p className="text-muted-foreground">
            Monitor pending instant top-ups and cron verification status
          </p>
        </div>
        <Button onClick={handleRefreshAll} variant="outline" className="gap-2">
          <RefreshCw className="h-4 w-4" />
          Refresh All
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-yellow-500/10">
                <Clock className="h-5 w-5 text-yellow-500" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Pending</p>
                <p className="text-2xl font-bold">{stats.pending}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-green-500/10">
                <CheckCircle className="h-5 w-5 text-green-500" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Confirmed (24h)</p>
                <p className="text-2xl font-bold">{stats.confirmed}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-red-500/10">
                <XCircle className="h-5 w-5 text-red-500" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Failed (48h)</p>
                <p className="text-2xl font-bold">{stats.failed}</p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="p-2 rounded-lg bg-primary/10">
                <TrendingUp className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Confirmed Volume</p>
                <p className="text-2xl font-bold">GH₵{stats.totalConfirmedAmount.toFixed(2)}</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Cron Status Card */}
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Activity className="h-5 w-5 text-primary" />
              <CardTitle className="text-lg">Cron Job Status</CardTitle>
            </div>
            <Badge variant={stats.successRate >= 80 ? "default" : "destructive"}>
              {stats.successRate}% Success Rate
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-6">
            <div>
              <p className="text-sm text-muted-foreground">Last Run</p>
              <p className="font-medium">
                {stats.lastCronRun 
                  ? formatDistanceToNow(new Date(stats.lastCronRun), { addSuffix: true })
                  : "Never"
                }
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Schedule</p>
              <p className="font-medium">Every 3 minutes</p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Total Logs</p>
              <p className="font-medium">{cronLogs?.length || 0}</p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview" className="gap-2">
            <Clock className="h-4 w-4" />
            Pending ({stats.pending})
          </TabsTrigger>
          <TabsTrigger value="confirmed" className="gap-2">
            <CheckCircle className="h-4 w-4" />
            Confirmed
          </TabsTrigger>
          <TabsTrigger value="failed" className="gap-2">
            <XCircle className="h-4 w-4" />
            Failed
          </TabsTrigger>
          <TabsTrigger value="logs" className="gap-2">
            <Activity className="h-4 w-4" />
            Cron Logs
          </TabsTrigger>
        </TabsList>

        {/* Search */}
        <div className="mt-4 relative max-w-md">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by reference, email, or name..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="pl-9"
          />
        </div>

        {/* Pending Topups */}
        <TabsContent value="overview" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Pending Instant Top-ups</CardTitle>
              <CardDescription>
                Click on any row to view verification logs. Items older than 2 days are auto-deleted by cron.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingPending ? (
                <div className="flex items-center justify-center py-8">
                  <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : filteredPending?.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <CheckCircle className="h-12 w-12 mx-auto mb-2 opacity-50" />
                  <p>No pending transactions</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Reference</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Age</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredPending?.map((topup) => {
                        const isOld = isOlderThan2Days(topup.created_at);
                        return (
                          <TableRow 
                            key={topup.id} 
                            className={cn(
                              "cursor-pointer hover:bg-muted/50",
                              isOld && "bg-red-500/5"
                            )}
                            onClick={() => handleViewLogs(topup)}
                          >
                            <TableCell className="font-mono text-xs">
                              {topup.reference?.slice(0, 20)}...
                            </TableCell>
                            <TableCell>
                              <div>
                                <p className="font-medium">{topup.profiles?.full_name || "N/A"}</p>
                                <p className="text-xs text-muted-foreground">{topup.profiles?.email}</p>
                              </div>
                            </TableCell>
                            <TableCell className="font-medium">
                              GH₵{topup.amount.toFixed(2)}
                            </TableCell>
                            <TableCell className="text-sm">
                              <span className={cn(isOld && "text-red-500 font-medium")}>
                                {formatDistanceToNow(new Date(topup.created_at), { addSuffix: true })}
                              </span>
                            </TableCell>
                            <TableCell>
                              <Badge 
                                variant="secondary" 
                                className={cn(
                                  "bg-yellow-500/10 text-yellow-600",
                                  isOld && "bg-red-500/10 text-red-600"
                                )}
                              >
                                <Clock className="h-3 w-3 mr-1" />
                                {isOld ? "Stale" : "Pending"}
                              </Badge>
                            </TableCell>
                            <TableCell onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center gap-2">
                                <Button 
                                  variant="ghost" 
                                  size="sm"
                                  onClick={() => handleViewLogs(topup)}
                                >
                                  <FileText className="h-4 w-4" />
                                </Button>
                                <Button 
                                  variant="ghost" 
                                  size="sm"
                                  className="text-red-500 hover:text-red-600 hover:bg-red-500/10"
                                  disabled={deletingId === topup.id}
                                  onClick={() => handleDeleteTransaction(topup.id)}
                                >
                                  {deletingId === topup.id ? (
                                    <RefreshCw className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <Trash2 className="h-4 w-4" />
                                  )}
                                </Button>
                              </div>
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
        </TabsContent>

        {/* Confirmed Topups */}
        <TabsContent value="confirmed" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Confirmed by Cron</CardTitle>
              <CardDescription>
                Transactions verified and credited by the verification cron job
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingConfirmed ? (
                <div className="flex items-center justify-center py-8">
                  <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : confirmedTopups?.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Wallet className="h-12 w-12 mx-auto mb-2 opacity-50" />
                  <p>No confirmed transactions yet</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Reference</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Credited At</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {confirmedTopups?.map((topup) => (
                        <TableRow key={topup.id}>
                          <TableCell className="font-mono text-xs">
                            {topup.reference?.slice(0, 20) || topup.id.slice(0, 20)}...
                          </TableCell>
                          <TableCell>
                            <div>
                              <p className="font-medium">{topup.profiles?.full_name || "N/A"}</p>
                              <p className="text-xs text-muted-foreground">{topup.profiles?.email}</p>
                            </div>
                          </TableCell>
                          <TableCell className="font-medium text-green-600">
                            +GH₵{topup.amount.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-sm">
                            {format(new Date(topup.created_at), "MMM d, HH:mm")}
                          </TableCell>
                          <TableCell>
                            <Badge className="bg-green-500/10 text-green-600">
                              <CheckCircle className="h-3 w-3 mr-1" />
                              Confirmed
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Failed Topups */}
        <TabsContent value="failed" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Failed Transactions (Last 48h)</CardTitle>
              <CardDescription>
                Transactions marked as failed after Moolre verification
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingFailed ? (
                <div className="flex items-center justify-center py-8">
                  <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : failedTopups?.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <CheckCircle className="h-12 w-12 mx-auto mb-2 opacity-50" />
                  <p>No failed transactions</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Reference</TableHead>
                        <TableHead>User</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Created</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {failedTopups?.map((topup) => (
                        <TableRow key={topup.id}>
                          <TableCell className="font-mono text-xs">
                            {topup.reference?.slice(0, 20)}...
                          </TableCell>
                          <TableCell>
                            <div>
                              <p className="font-medium">{topup.profiles?.full_name || "N/A"}</p>
                              <p className="text-xs text-muted-foreground">{topup.profiles?.email}</p>
                            </div>
                          </TableCell>
                          <TableCell className="font-medium">
                            GH₵{topup.amount.toFixed(2)}
                          </TableCell>
                          <TableCell className="text-sm">
                            {format(new Date(topup.created_at), "MMM d, HH:mm")}
                          </TableCell>
                          <TableCell>
                            <Badge variant="destructive">
                              <XCircle className="h-3 w-3 mr-1" />
                              Failed
                            </Badge>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* Cron Logs */}
        <TabsContent value="logs" className="mt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Verification Logs</CardTitle>
              <CardDescription>
                Detailed logs from the verify-pending-topups cron job
              </CardDescription>
            </CardHeader>
            <CardContent>
              {loadingCronLogs ? (
                <div className="flex items-center justify-center py-8">
                  <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : filteredLogs?.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Activity className="h-12 w-12 mx-auto mb-2 opacity-50" />
                  <p>No cron logs yet</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Time</TableHead>
                        <TableHead>Transaction</TableHead>
                        <TableHead>Reference</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>Duration</TableHead>
                        <TableHead>Details</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filteredLogs?.map((log) => (
                        <TableRow key={log.id}>
                          <TableCell className="text-sm">
                            {format(new Date(log.created_at), "MMM d, HH:mm:ss")}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {log.transaction_id?.slice(0, 8) || "—"}
                          </TableCell>
                          <TableCell className="font-mono text-xs">
                            {log.external_reference?.slice(0, 15) || "—"}
                          </TableCell>
                          <TableCell>
                            <Badge 
                              variant={log.status === "success" ? "default" : "destructive"}
                              className={cn(
                                log.status === "success" && "bg-green-500/10 text-green-600",
                                log.status === "pending" && "bg-yellow-500/10 text-yellow-600"
                              )}
                            >
                              {log.status === "success" ? (
                                <CheckCircle className="h-3 w-3 mr-1" />
                              ) : log.status === "pending" ? (
                                <Clock className="h-3 w-3 mr-1" />
                              ) : (
                                <AlertCircle className="h-3 w-3 mr-1" />
                              )}
                              {log.status}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-sm">
                            {log.processing_time_ms ? `${log.processing_time_ms}ms` : "—"}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground max-w-[200px] truncate">
                            {log.error_message || "OK"}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Transaction Logs Modal */}
      <Dialog open={!!selectedTransaction} onOpenChange={() => setSelectedTransaction(null)}>
        <DialogContent className="max-w-2xl max-h-[80vh]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Transaction Verification Logs
            </DialogTitle>
            <DialogDescription>
              Showing verification attempts for this pending transaction
            </DialogDescription>
          </DialogHeader>
          
          {selectedTransaction && (
            <div className="space-y-4">
              {/* Transaction Info */}
              <Card>
                <CardContent className="pt-4">
                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div>
                      <p className="text-muted-foreground">User</p>
                      <p className="font-medium">{selectedTransaction.profiles?.full_name || "N/A"}</p>
                      <p className="text-xs text-muted-foreground">{selectedTransaction.profiles?.email}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Amount</p>
                      <p className="font-medium">GH₵{selectedTransaction.amount.toFixed(2)}</p>
                    </div>
                    <div className="col-span-2">
                      <p className="text-muted-foreground">Reference</p>
                      <p className="font-mono text-xs break-all">{selectedTransaction.reference}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Created</p>
                      <p className="font-medium">{format(new Date(selectedTransaction.created_at), "MMM d, yyyy HH:mm")}</p>
                    </div>
                    <div>
                      <p className="text-muted-foreground">Age</p>
                      <p className={cn(
                        "font-medium",
                        isOlderThan2Days(selectedTransaction.created_at) && "text-red-500"
                      )}>
                        {formatDistanceToNow(new Date(selectedTransaction.created_at))}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Logs List */}
              <ScrollArea className="h-[300px]">
                {loadingLogs ? (
                  <div className="flex items-center justify-center py-8">
                    <RefreshCw className="h-6 w-6 animate-spin text-muted-foreground" />
                  </div>
                ) : transactionLogs.length === 0 ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <AlertCircle className="h-12 w-12 mx-auto mb-2 opacity-50" />
                    <p>No verification logs found</p>
                    <p className="text-xs mt-1">This may be a new transaction not yet processed by cron</p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {transactionLogs.map((log) => (
                      <Card key={log.id} className={cn(
                        "border-l-4",
                        log.status === "success" && "border-l-green-500",
                        log.status === "pending" && "border-l-yellow-500",
                        log.status === "failed" && "border-l-red-500",
                        log.status === "error" && "border-l-red-500"
                      )}>
                        <CardContent className="py-3">
                          <div className="flex items-center justify-between mb-2">
                            <Badge 
                              variant="secondary"
                              className={cn(
                                log.status === "success" && "bg-green-500/10 text-green-600",
                                log.status === "pending" && "bg-yellow-500/10 text-yellow-600",
                                (log.status === "failed" || log.status === "error") && "bg-red-500/10 text-red-600"
                              )}
                            >
                              {log.status}
                            </Badge>
                            <span className="text-xs text-muted-foreground">
                              {format(new Date(log.created_at), "MMM d, HH:mm:ss")}
                            </span>
                          </div>
                          
                          {log.processing_time_ms && (
                            <p className="text-xs text-muted-foreground mb-2">
                              Processing time: {log.processing_time_ms}ms
                            </p>
                          )}
                          
                          {log.error_message && (
                            <p className="text-xs text-red-500 mb-2">{log.error_message}</p>
                          )}
                          
                          {log.response_payload && (
                            <div className="mt-2">
                              <p className="text-xs text-muted-foreground mb-1">Moolre Response:</p>
                              <pre className="text-xs bg-muted p-2 rounded overflow-x-auto">
                                {JSON.stringify(log.response_payload, null, 2)}
                              </pre>
                            </div>
                          )}
                        </CardContent>
                      </Card>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
