import { useMemo, useState } from "react";
import { useSearchParams, Link } from "react-router-dom";
import { getStorefrontPath } from "@/lib/storefrontUrl";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { openWhatsAppChat } from "@/lib/phoneNumber";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Search,
  Package,
  Loader2,
  CheckCircle,
  Clock,
  XCircle,
  AlertCircle,
  Phone,
  ArrowLeft,
  MessageCircle,
  Filter,
  Info,
} from "lucide-react";
import mtnLogo from "@/assets/networks/mtn.svg";
import telecelLogo from "@/assets/networks/telecel.svg";
import atLogo from "@/assets/networks/at.svg";
import { normalizeCustomerOrderStatus } from "@/lib/storefrontOrderStatus";

const statusConfig: Record<
  string,
  { icon: React.ElementType; color: string; label: string }
> = {
  pending: { icon: Clock, color: "text-yellow-500", label: "Pending" },
  processing: { icon: Loader2, color: "text-blue-500", label: "Processing" },
  completed: { icon: CheckCircle, color: "text-green-500", label: "Completed" },
  failed: { icon: XCircle, color: "text-red-500", label: "Failed" },
  cancelled: { icon: XCircle, color: "text-muted-foreground", label: "Cancelled" },
};

const getNetworkLogo = (networkName: string) => {
  const normalized = networkName?.toLowerCase().trim() || "";
  if (normalized.includes("mtn")) return mtnLogo;
  if (normalized.includes("telecel") || normalized.includes("vodafone")) return telecelLogo;
  if (normalized.includes("airtel") || normalized.includes("tigo") || normalized.includes("at")) return atLogo;
  return mtnLogo;
};

const getBundleSize = (name: string) => {
  const match = name.match(/(\d+(?:\.\d+)?)\s*gb/i);
  if (!match) return null;
  return `${match[1]} GB`;
};

export default function OrderTracking() {
  const [searchParams] = useSearchParams();
  const storeUsername = searchParams.get("store") || "";
  const [phone, setPhone] = useState("");
  const [searchPhone, setSearchPhone] = useState("");
  const [networkFilter, setNetworkFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [expandedOrderId, setExpandedOrderId] = useState<string | null>(null);

  // Fetch agent info if store is provided
  const { data: agent } = useQuery({
    queryKey: ["tracking-agent", storeUsername],
    queryFn: async () => {
      if (!storeUsername) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select(
          "id, store_name, store_logo_url, store_primary_color, store_support_whatsapp"
        )
        .eq("store_username", storeUsername)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!storeUsername,
  });

  // Normalize phone number for search (handle 0xx and 233xx formats)
  const normalizePhone = (phone: string) => {
    const cleaned = phone.replace(/[^0-9]/g, "");
    // If starts with 233, also search for 0-prefixed version
    if (cleaned.startsWith("233") && cleaned.length === 12) {
      return ["0" + cleaned.slice(3), cleaned];
    }
    // If starts with 0, also search for 233-prefixed version
    if (cleaned.startsWith("0") && cleaned.length === 10) {
      return [cleaned, "233" + cleaned.slice(1)];
    }
    return [cleaned];
  };

  // Fetch orders by phone using secure RPC with rate limiting
  const { data: orders, isLoading, error: ordersError } = useQuery({
    queryKey: ["tracked-orders", searchPhone, agent?.id],
    queryFn: async () => {
      // Use secure RPC function that has rate limiting built in
      const { data: rpcOrders, error } = await supabase.rpc(
        "get_storefront_order_by_phone",
        {
          p_phone: searchPhone,
          p_store_username: storeUsername || agent?.store_username || null,
        }
      );
      
      if (error) {
        if (error.message?.includes("Rate limit")) {
          throw new Error("Too many requests. Please wait a moment and try again.");
        }
        if (error.message?.includes("invalid input syntax for type numeric")) {
          throw new Error("We could not load your orders right now. Please try again in a moment.");
        }
        throw error;
      }
      
      // Filter by agent if store-specific tracking
      let filteredOrders = rpcOrders || [];
      if (agent?.id) {
        filteredOrders = filteredOrders.filter((o: any) => o.agent_id === agent.id);
      }
      
      // Transform RPC response to match expected format
      const storefrontOrders = filteredOrders.map((o: any) => ({
        id: o.id,
        agent_id: o.agent_id,
        customer_phone: o.customer_phone,
        order_type: o.order_type,
        plan_id: o.plan_id,
        amount: o.amount,
        status: o.status,
        payment_reference: o.payment_reference,
        created_at: o.created_at,
        payment_status: "completed", // RPC only returns orders, so mark as completed
        product_details:
          o.order_type === "afa" || o.order_type === "afa_registration"
            ? [{ name: "AFA Registration", network: "MTN" }]
            : o.order_type === "results_checker" || o.order_type === "checker"
              ? [{ name: "Results Checker", network: o.network_name }]
              : o.plan_size
                ? [{ name: `${o.network_name} ${o.plan_size}GB`, network: o.network_name }]
                : [],
        _network_name: o.network_name,
        _plan_size: o.plan_size,
        _agent_name: o.agent_name
      }));
      
      return storefrontOrders;
    },
    enabled: !!searchPhone,
    retry: false, // Don't retry on rate limit errors
  });

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    setSearchPhone(phone);
  };

  const getOrderNetwork = (order: any) => {
    // AFA orders are always MTN
    if (order.order_type === 'afa' || order.order_type === 'afa_registration') {
      return "MTN";
    }
    // Use network name from RPC if available
    if (order._network_name) {
      return order._network_name;
    }
    const details = Array.isArray(order.product_details) ? order.product_details : [];
    const name = details?.[0]?.name?.toLowerCase?.() || details?.[0]?.network?.toLowerCase?.() || "";
    if (name.includes("mtn")) return "MTN";
    if (name.includes("telecel") || name.includes("vodafone")) return "Telecel";
    if (name.includes("airtel") || name.includes("tigo") || name.includes("at")) return "AT";
    return "MTN"; // Default to MTN instead of "Other"
  };

  const getOrderProductName = (order: any) => {
    // AFA orders
    if (order.order_type === 'afa' || order.order_type === 'afa_registration') {
      return "AFA Registration";
    }
    const details = Array.isArray(order.product_details) ? order.product_details : [];
    return details?.[0]?.name || order.order_type || "Order";
  };

  const paidOrders = useMemo(() => {
    return (orders || []).map((order) => ({
      ...order,
      status: normalizeCustomerOrderStatus(order.status),
    }));
  }, [orders]);

  const networkOptions = useMemo(() => {
    const options = new Set<string>();
    paidOrders.forEach((order) => {
      options.add(getOrderNetwork(order));
    });
    return ["all", ...Array.from(options).sort()];
  }, [paidOrders]);

  const filteredOrders = useMemo(() => {
    return paidOrders.filter((order) => {
      const orderNetwork = getOrderNetwork(order);
      const status = order.status || "pending";

      if (networkFilter !== "all" && orderNetwork !== networkFilter) return false;
      if (statusFilter !== "all" && status !== statusFilter) return false;

      if (startDate) {
        const start = new Date(startDate);
        if (new Date(order.created_at || "") < start) return false;
      }

      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (new Date(order.created_at || "") > end) return false;
      }

      return true;
    });
  }, [paidOrders, networkFilter, statusFilter, startDate, endDate]);

  const handleReportIssue = (order: any) => {
    if (!agent?.store_support_whatsapp) return;
    const details = Array.isArray(order.product_details) ? order.product_details : [];
    const network = getOrderNetwork(details);
    const packageName = details?.[0]?.name || order.order_type || "Package";
    const formattedDate = order.created_at
      ? new Date(order.created_at).toLocaleString("en-GB", {
          day: "2-digit",
          month: "2-digit",
          year: "numeric",
          hour: "2-digit",
          minute: "2-digit",
          second: "2-digit",
        })
      : "N/A";
    const message = `*Issue Report: Order Not Received*\n\nOrder ID: #${order.id
      .slice(0, 8)
      .toUpperCase()}\nNetwork: ${network}\nPackage: ${packageName}\nBeneficiary:\n${
      order.customer_phone
    }\n\nOrder Date: ${formattedDate}`;
    openWhatsAppChat(agent.store_support_whatsapp, message);
  };

  const primaryColor = (agent as any)?.store_primary_color || "#f97316";

  return (
    <div className="min-h-screen bg-gradient-to-br from-background via-background to-muted/30">
      {/* Header */}
      <header className="border-b border-border bg-background/95 backdrop-blur-lg">
        <div className="container mx-auto px-4 py-4">
          <div className="flex items-center gap-4">
            {storeUsername && (
              <Link to={getStorefrontPath(storeUsername)}>
                <Button variant="ghost" size="icon">
                  <ArrowLeft className="h-5 w-5" />
                </Button>
              </Link>
            )}
            <div className="flex items-center gap-3">
              {(agent as any)?.store_logo_url ? (
                <img
                  src={(agent as any).store_logo_url}
                  alt=""
                  className="h-10 w-10 rounded-xl object-cover"
                />
              ) : (
                <div
                  className="h-10 w-10 rounded-xl flex items-center justify-center"
                  style={{ backgroundColor: `${primaryColor}20` }}
                >
                  <Package className="h-5 w-5" style={{ color: primaryColor }} />
                </div>
              )}
              <div>
                <h1 className="text-xl font-bold">Order Tracking</h1>
                {agent?.store_name && (
                  <p className="text-sm text-muted-foreground">{agent.store_name}</p>
                )}
              </div>
            </div>
          </div>
        </div>
      </header>

      <main className="container mx-auto px-4 py-8 max-w-2xl">
        {/* Search Form */}
        <Card className="mb-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Search className="h-5 w-5" style={{ color: primaryColor }} />
              Track Your Order
            </CardTitle>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSearch} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="phone">Enter Your Phone Number</Label>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    id="phone"
                    type="tel"
                    placeholder="0201234567"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="pl-10"
                    required
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Enter the phone number you used during checkout
                </p>
              </div>
              <Button
                type="submit"
                className="w-full text-white"
                style={{ backgroundColor: primaryColor }}
                disabled={!phone.trim()}
              >
                <Search className="h-4 w-4 mr-2" />
                Find My Orders
              </Button>
            </form>
          </CardContent>
        </Card>

        {/* Results */}
        {isLoading && (
          <div className="flex justify-center py-12">
            <Loader2 className="h-8 w-8 animate-spin" style={{ color: primaryColor }} />
          </div>
        )}

        {ordersError && (
          <Card>
            <CardContent className="py-12 text-center">
              <AlertCircle className="h-12 w-12 text-red-500 mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">Error</h3>
              <p className="text-muted-foreground">
                {ordersError instanceof Error ? ordersError.message : "An error occurred. Please try again."}
              </p>
            </CardContent>
          </Card>
        )}

        {searchPhone && !isLoading && !ordersError && (!orders || orders.length === 0) && (
          <Card>
            <CardContent className="py-12 text-center">
              <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No Orders Found</h3>
              <p className="text-muted-foreground">
                We couldn't find any orders for this phone number.
              </p>
            </CardContent>
          </Card>
        )}

        {orders && orders.length > 0 && paidOrders.length === 0 && (
          <Card>
            <CardContent className="py-12 text-center">
              <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No Orders Yet</h3>
              <p className="text-muted-foreground">
                Orders appear here after payment is confirmed.
              </p>
            </CardContent>
          </Card>
        )}

        {paidOrders.length > 0 && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-semibold">
                Your Orders ({filteredOrders.length})
              </h2>
            </div>

            <Card>
              <CardContent className="pt-4 space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-muted-foreground">
                  <Filter className="h-4 w-4" />
                  Filters
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-2">
                    <Label>Network</Label>
                    <Select value={networkFilter} onValueChange={setNetworkFilter}>
                      <SelectTrigger>
                        <SelectValue placeholder="All networks" />
                      </SelectTrigger>
                      <SelectContent>
                        {networkOptions.map((option) => (
                          <SelectItem key={option} value={option}>
                            {option === "all" ? "All Networks" : option}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>Status</Label>
                    <Select value={statusFilter} onValueChange={setStatusFilter}>
                      <SelectTrigger>
                        <SelectValue placeholder="All statuses" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="all">All Statuses</SelectItem>
                        <SelectItem value="pending">Pending</SelectItem>
                        <SelectItem value="processing">Processing</SelectItem>
                        <SelectItem value="completed">Completed</SelectItem>
                        <SelectItem value="failed">Failed</SelectItem>
                        <SelectItem value="cancelled">Cancelled</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-2">
                    <Label>From date</Label>
                    <Input
                      type="date"
                      value={startDate}
                      onChange={(e) => setStartDate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label>To date</Label>
                    <Input
                      type="date"
                      value={endDate}
                      onChange={(e) => setEndDate(e.target.value)}
                    />
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full"
                  onClick={() => {
                    setNetworkFilter("all");
                    setStatusFilter("all");
                    setStartDate("");
                    setEndDate("");
                  }}
                >
                  Reset Filters
                </Button>
              </CardContent>
            </Card>

            {filteredOrders.length === 0 ? (
              <Card>
                <CardContent className="py-10 text-center">
                  <AlertCircle className="h-10 w-10 text-muted-foreground mx-auto mb-3" />
                  <p className="font-semibold">No orders match these filters</p>
                  <p className="text-sm text-muted-foreground">
                    Try adjusting your network, status, or date range.
                  </p>
                </CardContent>
              </Card>
            ) : (
              filteredOrders.map((order) => {
                const status = statusConfig[normalizeCustomerOrderStatus(order.status)];
                const StatusIcon = status?.icon || Clock;
                const productDetails = Array.isArray(order.product_details)
                  ? (order.product_details as Array<{ name?: string; price?: number }>)
                  : [];
                const productName = getOrderProductName(order);
                const itemCount = productDetails.length || 1;
                const orderNetwork = getOrderNetwork(order);
                const isAfa = order.order_type === 'afa' || order.order_type === 'afa_registration';
                const bundleSize = isAfa ? "AFA Card" : (getBundleSize(productName) || "-");
                const isExpanded = expandedOrderId === order.id;

                return (
                  <Card key={order.id} className="overflow-hidden">
                    <CardContent className="p-0">
                      <div className="divide-y">
                        <div className="flex items-center justify-between px-4 py-3 text-sm">
                          <span className="text-muted-foreground">Order ID</span>
                          <span className="font-semibold">#{order.id.slice(0, 8).toUpperCase()}</span>
                        </div>
                        <div className="flex items-center justify-between px-4 py-3 text-sm">
                          <span className="text-muted-foreground">Product</span>
                          <div className="flex items-center gap-2 font-medium">
                            <img
                              src={getNetworkLogo(orderNetwork)}
                              alt={orderNetwork}
                              className="h-5 w-5"
                            />
                            <span>
                              {productName} (x{itemCount})
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center justify-between px-4 py-3 text-sm">
                          <span className="text-muted-foreground">Status</span>
                          <Badge variant="outline" className={`${status?.color} border-current`}
                          >
                            <StatusIcon
                              className={`h-3 w-3 mr-1 ${
                                status?.icon === Loader2 ? "animate-spin" : ""
                              }`}
                            />
                            {status?.label || order.status}
                          </Badge>
                        </div>
                        <div className="flex items-center justify-between px-4 py-3 text-sm">
                          <span className="text-muted-foreground">Details</span>
                          <span className="font-medium">{bundleSize}</span>
                        </div>
                        <div className="flex items-center justify-between px-4 py-3 text-sm">
                          <span className="text-muted-foreground">Date</span>
                          <span>
                            {new Date(order.created_at!).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        <div className="flex items-center justify-between px-4 py-3 text-sm">
                          <span className="text-muted-foreground">Amount</span>
                          <span className="font-semibold" style={{ color: primaryColor }}>
                            GHS {Number(order.amount).toFixed(2)}
                          </span>
                        </div>
                        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm">
                          <span className="text-muted-foreground">Actions</span>
                          <div className="flex flex-wrap gap-2">
                            {agent?.store_support_whatsapp && (
                              <Button
                                variant="outline"
                                size="sm"
                                className="border-orange-100 bg-orange-50 text-orange-700 hover:bg-orange-100"
                                onClick={() => handleReportIssue(order)}
                                title="Contact store owner via WhatsApp"
                              >
                                <MessageCircle className="h-3.5 w-3.5 mr-2" />
                                Report
                              </Button>
                            )}
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() =>
                                setExpandedOrderId(isExpanded ? null : order.id)
                              }
                            >
                              <Info className="h-3.5 w-3.5 mr-2" />
                              Details
                            </Button>
                          </div>
                        </div>
                      </div>

                      {isExpanded && productDetails.length > 0 && (
                        <div className="border-t bg-muted/30 px-4 py-3 text-sm">
                          <p className="text-xs font-semibold uppercase text-muted-foreground">
                            Items
                          </p>
                          <div className="mt-2 space-y-2">
                            {productDetails.map((item, idx) => (
                              <div
                                key={idx}
                                className="flex items-center justify-between rounded-lg bg-background px-3 py-2"
                              >
                                <span>{item.name || "Item"}</span>
                                <span className="text-muted-foreground">
                                  GHS {Number(item.price || 0).toFixed(2)}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })
            )}
          </div>
        )}
      </main>
    </div>
  );
}
