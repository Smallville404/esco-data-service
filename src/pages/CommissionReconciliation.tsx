import { useState } from "react";
import { Navigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useVisibilityPolling } from "@/hooks/useVisibilityPolling";
import { supabase } from "@/integrations/supabase/client";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  RefreshCw,
  Search,
  DollarSign,
  Loader2,
  AlertCircle,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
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
  DialogFooter,
} from "@/components/ui/dialog";

interface MissingCommissionOrder {
  id: string;
  agent_id: string;
  customer_phone: string;
  order_type: string;
  amount: number;
  status: string;
  payment_status: string;
  commission_credited: boolean;
  commission_error: string | null;
  created_at: string;
  product_details: any;
  profiles: {
    full_name: string | null;
    email: string | null;
    phone_number: string | null;
    pricing_tier: string | null;
    role: string | null;
  } | null;
}

export default function CommissionReconciliation() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOrder, setSelectedOrder] = useState<MissingCommissionOrder | null>(null);
  const [manualAmount, setManualAmount] = useState("");
  const [showFixDialog, setShowFixDialog] = useState(false);

  // Restrict to super admins only
  if (profile?.role !== "super_admin") {
    return <Navigate to="/dashboard" replace />;
  }

  // Fetch orders with missing commissions
  const { data: missingOrders, isLoading, refetch } = useQuery({
    queryKey: ["missing-commissions"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("storefront_orders")
        .select(`
          id,
          agent_id,
          customer_phone,
          order_type,
          amount,
          status,
          payment_status,
          commission_credited,
          commission_error,
          created_at,
          product_details,
          profiles!storefront_orders_agent_id_fkey (
            full_name,
            email,
            phone_number,
            pricing_tier,
            role
          )
        `)
        .eq("payment_status", "completed")
        .eq("commission_credited", false)
        .order("created_at", { ascending: false })
        .limit(100);

      if (error) throw error;
      return data as MissingCommissionOrder[];
    },
    refetchInterval: useVisibilityPolling(600000), // 10 min, visibility-aware
  });

  // Fetch stats
  const { data: stats } = useQuery({
    queryKey: ["commission-stats"],
    queryFn: async () => {
      const { data: all } = await supabase
        .from("storefront_orders")
        .select("id, payment_status, commission_credited, amount")
        .eq("payment_status", "completed");

      const total = all?.length || 0;
      const missing = all?.filter((o) => !o.commission_credited).length || 0;
      const missingAmount = all
        ?.filter((o) => !o.commission_credited)
        .reduce((sum, o) => sum + (o.amount || 0), 0) || 0;

      return { total, missing, missingAmount };
    },
  });

  // Manual fix mutation
  const fixMutation = useMutation({
    mutationFn: async ({
      orderId,
      userId,
      amount,
    }: {
      orderId: string;
      userId: string;
      amount: number;
    }) => {
      // Credit commission manually
      const { error: creditError } = await supabase.rpc("super_admin_credit_wallet_commission", {
        p_user_id: userId,
        p_amount: amount,
        p_reference: `SF_COMM_storefront_${orderId.slice(0, 8)}_MANUAL_FIX`,
      });

      if (creditError) throw creditError;

      // Update order to mark commission as credited
      const { error: updateError } = await supabase
        .from("storefront_orders")
        .update({
          commission_credited: true,
          commission_error: null,
        })
        .eq("id", orderId);

      if (updateError) throw updateError;
    },
    onSuccess: () => {
      toast.success("Commission credited successfully");
      queryClient.invalidateQueries({ queryKey: ["missing-commissions"] });
      queryClient.invalidateQueries({ queryKey: ["commission-stats"] });
      setShowFixDialog(false);
      setSelectedOrder(null);
      setManualAmount("");
    },
    onError: (error: any) => {
      toast.error(`Failed to credit commission: ${error.message}`);
    },
  });

  // Filter orders based on search
  const filteredOrders = missingOrders?.filter((order) => {
    if (!searchQuery) return true;
    const query = searchQuery.toLowerCase();
    return (
      order.id.toLowerCase().includes(query) ||
      order.customer_phone?.toLowerCase().includes(query) ||
      order.profiles?.full_name?.toLowerCase().includes(query) ||
      order.profiles?.email?.toLowerCase().includes(query)
    );
  });

  // Calculate commission automatically
  const calculateCommission = async (order: MissingCommissionOrder): Promise<number> => {
    const tier = order.profiles?.pricing_tier || "standard";
    const orderType = order.order_type;
    
    if (orderType === "data_bundle") {
      // Extract plan details from product_details
      const productDetails = order.product_details || {};
      const planId = productDetails.plan_id || productDetails.planId;
      
      if (planId) {
        // Look up agent's cost price from data_plan_tier_pricing
        const { data: tierPricing } = await supabase
          .from("data_plan_tier_pricing")
          .select("price")
          .eq("pricing_tier", tier)
          .eq("plan_id", planId)
          .maybeSingle();
        
        if (tierPricing?.price) {
          return order.amount - tierPricing.price;
        }
      }
      
      // If we can't find specific pricing, estimate ~10% commission
      return order.amount * 0.1;
    } else if (orderType === "afa" || orderType === "afa_registration") {
      // For AFA orders, look up from afa_tier_pricing
      const { data: afaTierPricing } = await supabase
        .from("afa_tier_pricing")
        .select("price")
        .eq("pricing_tier", tier)
        .maybeSingle();
      
      if (afaTierPricing?.price) {
        return order.amount - afaTierPricing.price;
      }
      
      // Default AFA commission estimate
      return order.amount * 0.05;
    }
    
    // Default fallback
    return order.amount * 0.1;
  };

  const handleFix = async (order: MissingCommissionOrder) => {
    setSelectedOrder(order);
    setShowFixDialog(true);
    
    // Auto-calculate commission
    const calculatedAmount = await calculateCommission(order);
    setManualAmount(calculatedAmount.toFixed(2));
  };

  const confirmFix = () => {
    if (!selectedOrder || !manualAmount) return;
    const amount = parseFloat(manualAmount);
    if (isNaN(amount) || amount <= 0) {
      toast.error("Please enter a valid amount");
      return;
    }

    fixMutation.mutate({
      orderId: selectedOrder.id,
      userId: selectedOrder.agent_id,
      amount,
    });
  };

  return (
    <div className="container mx-auto py-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Commission Reconciliation</h1>
          <p className="text-muted-foreground">
            Monitor and fix orders with missing commission credits
          </p>
        </div>
        <Button onClick={() => refetch()} variant="outline" size="sm">
          <RefreshCw className="h-4 w-4 mr-2" />
          Refresh
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Total Completed</CardTitle>
            <CheckCircle2 className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{stats?.total || 0}</div>
            <p className="text-xs text-muted-foreground">Completed storefront orders</p>
          </CardContent>
        </Card>

        <Card className={stats?.missing ? "border-destructive" : ""}>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Missing Commissions</CardTitle>
            <AlertTriangle className="h-4 w-4 text-destructive" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{stats?.missing || 0}</div>
            <p className="text-xs text-muted-foreground">Orders needing attention</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle className="text-sm font-medium">Potential Lost Revenue</CardTitle>
            <DollarSign className="h-4 w-4 text-amber-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-amber-500">
              GHS {stats?.missingAmount?.toFixed(2) || "0.00"}
            </div>
            <p className="text-xs text-muted-foreground">Sum of affected order amounts</p>
          </CardContent>
        </Card>
      </div>

      {/* Search */}
      <div className="flex items-center gap-2">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by order ID, phone, or agent..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="pl-10"
          />
        </div>
      </div>

      {/* Orders Table */}
      <Card>
        <CardContent className="p-0">
          {isLoading ? (
            <div className="flex items-center justify-center py-12">
              <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
            </div>
          ) : filteredOrders?.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <CheckCircle2 className="h-12 w-12 text-green-500 mb-4" />
              <h3 className="text-lg font-medium">All Caught Up!</h3>
              <p className="text-muted-foreground">
                No orders with missing commissions found.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Order ID</TableHead>
                  <TableHead>Agent</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Amount</TableHead>
                  <TableHead>Error</TableHead>
                  <TableHead>Date</TableHead>
                  <TableHead className="text-right">Action</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredOrders?.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-mono text-sm">
                      {order.id.slice(0, 8)}...
                    </TableCell>
                    <TableCell>
                      <div>
                        <p className="font-medium">
                          {order.profiles?.full_name || "Unknown"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {order.profiles?.email}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{order.order_type}</Badge>
                    </TableCell>
                    <TableCell className="font-medium">
                      GHS {order.amount?.toFixed(2)}
                    </TableCell>
                    <TableCell>
                      {order.commission_error ? (
                        <div className="flex items-center gap-1 text-destructive text-sm">
                          <AlertCircle className="h-3 w-3" />
                          <span className="truncate max-w-[150px]">
                            {order.commission_error}
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground text-sm">No error logged</span>
                      )}
                    </TableCell>
                    <TableCell className="text-sm">
                      {format(new Date(order.created_at), "MMM d, HH:mm")}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button size="sm" onClick={() => handleFix(order)}>
                        Fix
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Fix Dialog */}
      <Dialog open={showFixDialog} onOpenChange={setShowFixDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Credit Missing Commission</DialogTitle>
            <DialogDescription>
              Manually credit commission for order #{selectedOrder?.id.slice(0, 8)}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={(e) => { e.preventDefault(); confirmFix(); }}>
            <div className="space-y-4 py-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div>
                  <p className="text-muted-foreground">Agent</p>
                  <p className="font-medium">
                    {selectedOrder?.profiles?.full_name || "Unknown"}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Order Amount</p>
                  <p className="font-medium">GHS {selectedOrder?.amount?.toFixed(2)}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Agent Tier</p>
                  <p className="font-medium">{selectedOrder?.profiles?.pricing_tier || "N/A"}</p>
                </div>
                <div>
                  <p className="text-muted-foreground">Role</p>
                  <p className="font-medium">{selectedOrder?.profiles?.role || "N/A"}</p>
                </div>
              </div>

              {selectedOrder?.commission_error && (
                <div className="p-3 bg-destructive/10 text-destructive rounded-md text-sm">
                  <strong>Error:</strong> {selectedOrder.commission_error}
                </div>
              )}

              <div>
                <label className="text-sm font-medium">Commission Amount (GHS)</label>
                <Input
                  type="number"
                  step="0.01"
                  placeholder="Enter commission amount"
                  value={manualAmount}
                  onChange={(e) => setManualAmount(e.target.value)}
                  className="mt-1"
                />
                <p className="text-xs text-muted-foreground mt-1">
                  Auto-calculated based on agent's pricing tier. Adjust if needed.
                </p>
              </div>
            </div>

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setShowFixDialog(false)}>
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={!manualAmount || fixMutation.isPending}
              >
                {fixMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Credit Commission
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
