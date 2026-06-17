import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { toast } from "@/hooks/use-toast";
import {
  AlertTriangle,
  CheckCircle,
  Loader2,
  RefreshCw,
  Calendar,
  TrendingUp,
  TrendingDown,
  DollarSign,
  AlertCircle,
  FileText,
} from "lucide-react";
import { format, subDays } from "date-fns";
import { cn } from "@/lib/utils";
import type { Json } from "@/integrations/supabase/types";

interface ReconciliationReport {
  id: string;
  report_date: string;
  report_type: string;
  status: string;
  total_orders: number;
  total_revenue: number;
  total_commissions: number;
  total_wallet_credits: number;
  total_wallet_debits: number;
  discrepancies: Json;
  discrepancy_count: number;
  generated_by: string | null;
  notes: string | null;
  created_at: string;
  completed_at: string | null;
}

interface Discrepancy {
  type: string;
  user_id: string;
  email: string;
  current_balance: number;
  calculated_balance: number;
  difference: number;
}

export default function Reconciliation() {
  const { role } = useAuth();
  const queryClient = useQueryClient();
  const [selectedDate, setSelectedDate] = useState(
    format(subDays(new Date(), 1), "yyyy-MM-dd")
  );

  const isSuperAdmin = role === "super_admin";

  const { data: reports, isLoading } = useQuery({
    queryKey: ["reconciliation-reports"],
    queryFn: async () => {
      // Using raw query since table was just created and types not yet regenerated
      const { data, error } = await supabase
        .from("reconciliation_reports" as any)
        .select("*")
        .order("report_date", { ascending: false })
        .limit(30);
      if (error) throw error;
      return (data || []) as unknown as ReconciliationReport[];
    },
    enabled: isSuperAdmin,
  });

  const runReconciliationMutation = useMutation({
    mutationFn: async (date: string) => {
      // Using raw rpc call since function was just created
      const { data, error } = await supabase.rpc("run_daily_reconciliation" as any, {
        p_date: date,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      const result = data as unknown as {
        success: boolean;
        discrepancy_count: number;
        total_orders: number;
        total_revenue: number;
      };
      if (result.discrepancy_count > 0) {
        toast({
          title: "Reconciliation Complete",
          description: `Found ${result.discrepancy_count} discrepancies requiring attention.`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Reconciliation Complete",
          description: `All balances verified. ${result.total_orders} orders processed.`,
        });
      }
      queryClient.invalidateQueries({ queryKey: ["reconciliation-reports"] });
    },
    onError: (error) => {
      toast({
        title: "Reconciliation Failed",
        description: error.message,
        variant: "destructive",
      });
    },
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "completed":
        return (
          <Badge className="bg-success/20 text-success border-success/30">
            <CheckCircle className="h-3 w-3 mr-1" />
            Completed
          </Badge>
        );
      case "discrepancy_found":
        return (
          <Badge variant="destructive">
            <AlertCircle className="h-3 w-3 mr-1" />
            Discrepancies Found
          </Badge>
        );
      case "pending":
        return (
          <Badge variant="secondary">
            <Loader2 className="h-3 w-3 mr-1 animate-spin" />
            Pending
          </Badge>
        );
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="glass max-w-md">
          <CardContent className="pt-6 text-center">
            <AlertTriangle className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">Access Denied</h2>
            <p className="text-muted-foreground">
              Only Super Admins can access reconciliation reports.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Calculate summary stats from latest report
  const latestReport = reports?.[0];
  const totalDiscrepancies =
    reports?.reduce((sum, r) => sum + (r.discrepancy_count || 0), 0) || 0;

  return (
    <div className="space-y-6 animate-fade-in">
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
            Reconciliation
          </h1>
          <p className="text-muted-foreground">
            Daily balance checks and order reconciliation
          </p>
        </div>
        <div className="flex items-center gap-3">
          <Input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="w-40 bg-input"
          />
          <Button
            variant="glow"
            onClick={() => runReconciliationMutation.mutate(selectedDate)}
            disabled={runReconciliationMutation.isPending}
          >
            {runReconciliationMutation.isPending ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                Running...
              </>
            ) : (
              <>
                <RefreshCw className="h-4 w-4" />
                Run Reconciliation
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card className="glass">
          <CardContent className="pt-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">Total Reports</p>
                <p className="text-2xl font-bold">{reports?.length || 0}</p>
              </div>
              <FileText className="h-8 w-8 text-primary opacity-70" />
            </div>
          </CardContent>
        </Card>

        <Card className="glass">
          <CardContent className="pt-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">
                  Latest Revenue
                </p>
                <p className="text-2xl font-bold">
                  GH₵ {(latestReport?.total_revenue || 0).toLocaleString()}
                </p>
              </div>
              <TrendingUp className="h-8 w-8 text-success opacity-70" />
            </div>
          </CardContent>
        </Card>

        <Card className="glass">
          <CardContent className="pt-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">
                  Latest Commissions
                </p>
                <p className="text-2xl font-bold">
                  GH₵ {(latestReport?.total_commissions || 0).toLocaleString()}
                </p>
              </div>
              <DollarSign className="h-8 w-8 text-warning opacity-70" />
            </div>
          </CardContent>
        </Card>

        <Card
          className={cn(
            "glass",
            totalDiscrepancies > 0 && "border-destructive/50"
          )}
        >
          <CardContent className="pt-4">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-muted-foreground">
                  Total Discrepancies
                </p>
                <p
                  className={cn(
                    "text-2xl font-bold",
                    totalDiscrepancies > 0 && "text-destructive"
                  )}
                >
                  {totalDiscrepancies}
                </p>
              </div>
              <AlertCircle
                className={cn(
                  "h-8 w-8 opacity-70",
                  totalDiscrepancies > 0 ? "text-destructive" : "text-muted"
                )}
              />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Reports Table */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Reconciliation History
          </CardTitle>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-3 px-4 font-medium text-muted-foreground">
                      Date
                    </th>
                    <th className="text-left py-3 px-4 font-medium text-muted-foreground">
                      Status
                    </th>
                    <th className="text-right py-3 px-4 font-medium text-muted-foreground">
                      Orders
                    </th>
                    <th className="text-right py-3 px-4 font-medium text-muted-foreground">
                      Revenue
                    </th>
                    <th className="text-right py-3 px-4 font-medium text-muted-foreground">
                      Commissions
                    </th>
                    <th className="text-right py-3 px-4 font-medium text-muted-foreground">
                      Discrepancies
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {reports?.map((report) => (
                    <tr key={report.id} className="border-b border-border/50">
                      <td className="py-3 px-4">
                        <span className="font-medium">
                          {format(new Date(report.report_date), "MMM dd, yyyy")}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        {getStatusBadge(report.status)}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        {report.total_orders}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-success">
                        GH₵ {report.total_revenue.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-warning">
                        GH₵ {report.total_commissions.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {report.discrepancy_count > 0 ? (
                          <Badge variant="destructive">
                            {report.discrepancy_count}
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="text-success border-success/30"
                          >
                            0
                          </Badge>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {(!reports || reports.length === 0) && (
                <div className="text-center py-12 text-muted-foreground">
                  No reconciliation reports yet. Run your first reconciliation
                  to get started.
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Discrepancy Details */}
      {latestReport && latestReport.discrepancy_count > 0 && (
        <Card className="glass border-destructive/30">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertTriangle className="h-5 w-5" />
              Active Discrepancies
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="overflow-x-auto">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border">
                    <th className="text-left py-3 px-4 font-medium text-muted-foreground">
                      User
                    </th>
                    <th className="text-right py-3 px-4 font-medium text-muted-foreground">
                      Current Balance
                    </th>
                    <th className="text-right py-3 px-4 font-medium text-muted-foreground">
                      Expected Balance
                    </th>
                    <th className="text-right py-3 px-4 font-medium text-muted-foreground">
                      Difference
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {(
                    (latestReport.discrepancies as unknown as Discrepancy[]) || []
                  ).map((d, i) => (
                    <tr key={i} className="border-b border-border/50">
                      <td className="py-3 px-4">
                        <span className="font-medium">{d.email}</span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        GH₵ {d.current_balance?.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono">
                        GH₵ {d.calculated_balance?.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <span
                          className={cn(
                            "font-mono font-bold",
                            d.difference > 0 ? "text-success" : "text-destructive"
                          )}
                        >
                          {d.difference > 0 ? "+" : ""}
                          GH₵ {d.difference?.toLocaleString()}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
