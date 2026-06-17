import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useParams, useNavigate } from "react-router-dom";
import { format } from "date-fns";
import {
  ArrowLeft,
  Calendar,
  DollarSign,
  Download,
  Search,
  User,
  Wallet,
  ArrowUpRight,
  ArrowDownLeft,
  RefreshCw,
  Gift,
  ShoppingCart,
  Info,
  Globe,
  Clock,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { PageLoader } from "@/components/ui/spinner";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { toast } from "@/hooks/use-toast";
import * as XLSX from "xlsx";
import { cn } from "@/lib/utils";

interface Transaction {
  id: string;
  amount: number;
  status: string;
  type: string;
  created_at: string;
  description: string | null;
  balance_before: number | null;
  balance_after: number | null;
  initiated_by: string | null;
  initiated_by_name: string | null;
  initiated_by_role: string | null;
  ip_address: string | null;
  reference: string | null;
  phone_number: string | null;
  related_order_id: string | null;
  refund_reason: string | null;
  source: string | null;
}

interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  role: string;
}

interface WalletData {
  balance: number;
}

interface UserTransactionHistoryProps {
  backHref?: string;
}

export default function UserTransactionHistory({ backHref }: UserTransactionHistoryProps = {}) {
  const { userId } = useParams<{ userId: string }>();
  const navigate = useNavigate();
  const { role } = useAuth();
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [typeFilter, setTypeFilter] = useState("all");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [isExporting, setIsExporting] = useState(false);

  const isSuperAdmin = role === "super_admin";

  const goBack = () => {
    if (backHref) navigate(backHref);
    else navigate(-1);
  };

  // Fetch user profile
  const { data: userProfile, isLoading: profileLoading } = useQuery({
    queryKey: ["user-profile", userId],
    queryFn: async () => {
      if (!userId) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, role")
        .eq("id", userId)
        .single();
      if (error) throw error;
      return data as UserProfile;
    },
    enabled: !!userId && isSuperAdmin,
  });

  // Fetch user wallet
  const { data: userWallet } = useQuery({
    queryKey: ["user-wallet", userId],
    queryFn: async () => {
      if (!userId) return null;
      const { data, error } = await supabase
        .from("wallets")
        .select("balance")
        .eq("user_id", userId)
        .single();
      if (error) throw error;
      return data as WalletData;
    },
    enabled: !!userId && isSuperAdmin,
  });

  // Fetch transactions
  const { data: transactions, isLoading: txLoading } = useQuery({
    queryKey: ["user-transactions", userId],
    queryFn: async () => {
      if (!userId) return [];
      const { data, error } = await supabase
        .from("transactions")
        .select("*")
        .eq("user_id", userId)
        .order("created_at", { ascending: false });
      if (error) throw error;
      
      // Get unique initiator IDs to fetch their names and roles
      const initiatorIds = [...new Set(
        (data || [])
          .map((tx) => tx.initiated_by)
          .filter((id): id is string => !!id)
      )];
      
      // Fetch initiator profiles if there are any
      let initiatorMap: Record<string, { name: string; role: string }> = {};
      if (initiatorIds.length > 0) {
        const { data: profiles } = await supabase
          .from("profiles")
          .select("id, full_name, email, role")
          .in("id", initiatorIds);
        
        if (profiles) {
          initiatorMap = profiles.reduce((acc, p) => {
            acc[p.id] = {
              name: p.full_name || p.email?.split("@")[0] || "Unknown",
              role: p.role || "user",
            };
            return acc;
          }, {} as Record<string, { name: string; role: string }>);
        }
      }
      
      // Enrich transactions with initiator names and roles
      return (data || []).map((tx) => ({
        ...tx,
        initiated_by_name: tx.initiated_by 
          ? (tx.initiated_by === userId 
              ? "Self" 
              : initiatorMap[tx.initiated_by]?.name || tx.initiated_by_name || "Unknown")
          : null,
        initiated_by_role: tx.initiated_by 
          ? (tx.initiated_by === userId 
              ? userProfile?.role || null
              : initiatorMap[tx.initiated_by]?.role || null)
          : null,
      })) as Transaction[];
    },
    enabled: !!userId && isSuperAdmin && !!userProfile,
  });

  // Filter transactions
  const filteredTransactions = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const start = startDate ? new Date(`${startDate}T00:00:00`) : null;
    const end = endDate ? new Date(`${endDate}T23:59:59.999`) : null;

    return (transactions || []).filter((tx) => {
      if (typeFilter !== "all" && tx.type !== typeFilter) return false;
      if (statusFilter !== "all" && tx.status !== statusFilter) return false;
      if (q) {
        const searchable = [
          tx.id,
          tx.description,
          tx.reference,
          tx.phone_number,
          tx.initiated_by_name,
        ]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!searchable.includes(q)) return false;
      }
      const created = new Date(tx.created_at);
      if (start && created < start) return false;
      if (end && created > end) return false;
      return true;
    });
  }, [transactions, typeFilter, statusFilter, searchQuery, startDate, endDate]);

  // Pagination
  const totalPages = Math.max(1, Math.ceil(filteredTransactions.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageStart = (currentPage - 1) * pageSize;
  const pagedTransactions = filteredTransactions.slice(pageStart, pageStart + pageSize);

  // Calculate totals
  const totals = useMemo(() => {
    const credits = filteredTransactions
      .filter((tx) => ["credit", "refund", "commission"].includes(tx.type) && tx.status === "completed")
      .reduce((sum, tx) => sum + Number(tx.amount), 0);
    const debits = filteredTransactions
      .filter((tx) => ["debit", "purchase"].includes(tx.type) && tx.status === "completed")
      .reduce((sum, tx) => sum + Number(tx.amount), 0);
    return { credits, debits, net: credits - debits };
  }, [filteredTransactions]);

  // Get unique transaction types
  const uniqueTypes = useMemo(() => {
    const types = new Set((transactions || []).map((tx) => tx.type));
    return Array.from(types);
  }, [transactions]);

  // Export to Excel
  const handleExport = async () => {
    setIsExporting(true);
    try {
      const exportData = filteredTransactions.map((tx) => ({
        "Transaction ID": tx.id,
        "Date & Time": format(new Date(tx.created_at), "yyyy-MM-dd HH:mm:ss"),
        Type: tx.type,
        Status: tx.status,
        Description: tx.description || "N/A",
        Amount: Number(tx.amount),
        "Balance Before": tx.balance_before ?? "N/A",
        "Balance After": tx.balance_after ?? "N/A",
        Reference: tx.reference || "N/A",
        "Phone Number": tx.phone_number || "N/A",
        "Initiated By": tx.initiated_by_name || "System",
        "IP Address": tx.ip_address || "N/A",
        Source: tx.source || "web",
      }));

      const ws = XLSX.utils.json_to_sheet(exportData);
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "Transactions");

      const userName = userProfile?.full_name || userProfile?.email?.split("@")[0] || "user";
      const fileName = `${userName}_transactions_${format(new Date(), "yyyy-MM-dd")}.xlsx`;
      XLSX.writeFile(wb, fileName);

      toast({ title: "Export successful", description: `Downloaded ${fileName}` });
    } catch (error: any) {
      toast({ title: "Export failed", description: error.message, variant: "destructive" });
    } finally {
      setIsExporting(false);
    }
  };

  // Get type icon
  const getTypeIcon = (type: string) => {
    switch (type) {
      case "credit":
        return <ArrowDownLeft className="h-4 w-4 text-green-500" />;
      case "debit":
      case "purchase":
        return <ArrowUpRight className="h-4 w-4 text-red-500" />;
      case "refund":
        return <RefreshCw className="h-4 w-4 text-blue-500" />;
      case "commission":
        return <Gift className="h-4 w-4 text-purple-500" />;
      default:
        return <ShoppingCart className="h-4 w-4 text-muted-foreground" />;
    }
  };

  // Generate description if missing
  const getDisplayDescription = (tx: Transaction) => {
    if (tx.description) return tx.description;
    
    // Fallback for legacy transactions
    switch (tx.type) {
      case "credit":
        return tx.reference?.includes("manual") || tx.reference?.includes("instant")
          ? `Wallet top-up via ${tx.reference || "deposit"}`
          : `Wallet credit - ${tx.reference || "System credit"}`;
      case "debit":
      case "purchase":
        return tx.phone_number
          ? `Data bundle purchase for ${tx.phone_number}`
          : `Wallet debit - ${tx.reference || "System debit"}`;
      case "refund":
        return `Refund: ${tx.refund_reason || "Order refunded"}`;
      case "commission":
        return `Commission earned - ${tx.reference || "Transaction commission"}`;
      default:
        return `${tx.type} - ${tx.reference || "Transaction"}`;
    }
  };

  if (!isSuperAdmin) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="glass max-w-md">
          <CardContent className="pt-6 text-center">
            <User className="h-12 w-12 text-destructive mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">Access Denied</h2>
            <p className="text-muted-foreground">Only Super Admins can view user transaction history.</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (profileLoading || txLoading) return <PageLoader variant="section" message="Loading transactions" />;

  if (!userProfile) {
    return (
      <div className="flex items-center justify-center py-12">
        <Card className="glass max-w-md">
          <CardContent className="pt-6 text-center">
            <User className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h2 className="text-xl font-bold mb-2">User Not Found</h2>
            <p className="text-muted-foreground mb-4">The requested user could not be found.</p>
            <Button onClick={goBack}>
              <ArrowLeft className="h-4 w-4 mr-2" />
              Go Back
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5 sm:space-y-6 animate-fade-in">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-4">
          <Button variant="ghost" size="icon" onClick={goBack}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div>
            <h1 className="text-2xl sm:text-3xl font-bold text-foreground">
              {userProfile.full_name || userProfile.email.split("@")[0]}
            </h1>
            <div className="flex items-center gap-2 mt-1">
              <Badge variant="secondary">{userProfile.role}</Badge>
              <span className="text-sm text-muted-foreground">{userProfile.email}</span>
            </div>
          </div>
        </div>
        <Button variant="glow" onClick={handleExport} disabled={isExporting}>
          <Download className="h-4 w-4 mr-2" />
          Export History
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 grid-cols-2 lg:grid-cols-4">
        <Card className="glass">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center">
                <Wallet className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-xl font-bold">GH₵ {Number(userWallet?.balance || 0).toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">Current Balance</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-green-500/10 flex items-center justify-center">
                <ArrowDownLeft className="h-5 w-5 text-green-500" />
              </div>
              <div>
                <p className="text-xl font-bold text-green-600">GH₵ {totals.credits.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">Total Credits</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-red-500/10 flex items-center justify-center">
                <ArrowUpRight className="h-5 w-5 text-red-500" />
              </div>
              <div>
                <p className="text-xl font-bold text-red-600">GH₵ {totals.debits.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">Total Debits</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="p-4">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-xl bg-blue-500/10 flex items-center justify-center">
                <DollarSign className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <p className="text-xl font-bold">{filteredTransactions.length}</p>
                <p className="text-xs text-muted-foreground">Transactions</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <Card className="glass">
        <CardContent className="p-4">
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="relative col-span-2 lg:col-span-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setPage(1);
                }}
                className="pl-9 h-10"
              />
            </div>
            <Select value={typeFilter} onValueChange={(v) => { setTypeFilter(v); setPage(1); }}>
              <SelectTrigger className="h-10">
                <SelectValue placeholder="All Types" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Types</SelectItem>
                {uniqueTypes.map((type) => (
                  <SelectItem key={type} value={type} className="capitalize">
                    {type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select value={statusFilter} onValueChange={(v) => { setStatusFilter(v); setPage(1); }}>
              <SelectTrigger className="h-10">
                <SelectValue placeholder="All Statuses" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="completed">Completed</SelectItem>
                <SelectItem value="pending">Pending</SelectItem>
                <SelectItem value="failed">Failed</SelectItem>
              </SelectContent>
            </Select>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="date"
                value={startDate}
                onChange={(e) => { setStartDate(e.target.value); setPage(1); }}
                className="pl-9 h-10"
                placeholder="From"
              />
            </div>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                type="date"
                value={endDate}
                onChange={(e) => { setEndDate(e.target.value); setPage(1); }}
                className="pl-9 h-10"
                placeholder="To"
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Transactions Table */}
      <Card className="glass overflow-hidden">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-lg">Transaction History</CardTitle>
            <Select value={String(pageSize)} onValueChange={(v) => { setPageSize(Number(v)); setPage(1); }}>
              <SelectTrigger className="h-9 w-24">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="10">10</SelectItem>
                <SelectItem value="20">20</SelectItem>
                <SelectItem value="50">50</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <div className="overflow-x-auto">
          <Table className="min-w-[900px] text-sm">
            <TableHeader className="bg-muted/50">
              <TableRow>
                <TableHead className="w-[180px]">Date & Time</TableHead>
                <TableHead className="w-[100px]">Type</TableHead>
                <TableHead className="min-w-[250px]">Description</TableHead>
                <TableHead className="w-[100px]">Status</TableHead>
                <TableHead className="text-right w-[100px]">Amount</TableHead>
                <TableHead className="text-right w-[100px]">Balance After</TableHead>
                <TableHead className="w-[150px]">Initiated By</TableHead>
                <TableHead className="w-[80px]">Details</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {pagedTransactions.length ? (
                pagedTransactions.map((tx) => (
                  <TableRow key={tx.id} className="hover:bg-muted/30">
                    <TableCell className="whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <Clock className="h-3.5 w-3.5 text-muted-foreground" />
                        <span>{format(new Date(tx.created_at), "MMM dd, yyyy")}</span>
                      </div>
                      <span className="text-xs text-muted-foreground ml-5">
                        {format(new Date(tx.created_at), "HH:mm:ss")}
                      </span>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {getTypeIcon(tx.type)}
                        <span className="capitalize font-medium">{tx.type}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm">{getDisplayDescription(tx)}</p>
                      {tx.reference && (
                        <p className="text-xs text-muted-foreground mt-0.5 font-mono">
                          Ref: {tx.reference.slice(0, 30)}...
                        </p>
                      )}
                    </TableCell>
                    <TableCell>
                      <Badge
                        className={cn(
                          "text-xs",
                          tx.status === "completed" && "bg-emerald-100 text-emerald-700 border-emerald-200",
                          tx.status === "pending" && "bg-amber-100 text-amber-700 border-amber-200",
                          tx.status === "failed" && "bg-red-100 text-red-700 border-red-200"
                        )}
                      >
                        {tx.status}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right font-semibold">
                      <span className={cn(
                        ["credit", "refund", "commission"].includes(tx.type) ? "text-green-600" : "text-red-600"
                      )}>
                        {["credit", "refund", "commission"].includes(tx.type) ? "+" : "-"}
                        GH₵ {Number(tx.amount).toLocaleString()}
                      </span>
                    </TableCell>
                    <TableCell className="text-right">
                      {tx.balance_after != null ? (
                        <span className="font-medium">GH₵ {Number(tx.balance_after).toLocaleString()}</span>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {tx.initiated_by ? (
                        <div className="space-y-1">
                          <div className="flex items-center gap-1.5">
                            <User className="h-3.5 w-3.5 text-muted-foreground" />
                            {tx.initiated_by === userId ? (
                              <span className="text-sm font-medium">Self</span>
                            ) : (
                              <button
                                onClick={() => navigate(`/user-transactions/${tx.initiated_by}`)}
                                className="text-sm font-medium text-primary hover:underline truncate max-w-[100px]"
                                title={tx.initiated_by_name || undefined}
                              >
                                {tx.initiated_by_name || "Unknown"}
                              </button>
                            )}
                          </div>
                          {tx.initiated_by_role && (
                            <Badge 
                              variant="outline" 
                              className={cn(
                                "text-[10px] px-1.5 py-0",
                                tx.initiated_by_role === "super_admin" && "border-purple-300 text-purple-700 bg-purple-50",
                                tx.initiated_by_role === "admin" && "border-blue-300 text-blue-700 bg-blue-50",
                                tx.initiated_by_role === "agent" && "border-green-300 text-green-700 bg-green-50"
                              )}
                            >
                              {tx.initiated_by_role === "super_admin" ? "Super Admin" : 
                               tx.initiated_by_role === "admin" ? "Admin" : "Agent"}
                            </Badge>
                          )}
                        </div>
                      ) : (
                        <div className="flex items-center gap-1.5">
                          <User className="h-3.5 w-3.5 text-muted-foreground" />
                          <span className="text-sm text-muted-foreground">System</span>
                        </div>
                      )}
                      {tx.ip_address && (
                        <div className="flex items-center gap-1.5 mt-1">
                          <Globe className="h-3 w-3 text-muted-foreground" />
                          <span className="text-xs text-muted-foreground">{tx.ip_address}</span>
                        </div>
                      )}
                    </TableCell>
                    <TableCell>
                      <TooltipProvider>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button variant="ghost" size="icon" className="h-8 w-8">
                              <Info className="h-4 w-4" />
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent side="left" className="max-w-xs">
                            <div className="space-y-1 text-xs">
                              <p><strong>ID:</strong> {tx.id}</p>
                              <p><strong>Source:</strong> {tx.source || "web"}</p>
                              {tx.phone_number && <p><strong>Phone:</strong> {tx.phone_number}</p>}
                              {tx.balance_before != null && (
                                <p><strong>Balance Before:</strong> GH₵ {Number(tx.balance_before).toLocaleString()}</p>
                              )}
                              {tx.refund_reason && <p><strong>Refund Reason:</strong> {tx.refund_reason}</p>}
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    </TableCell>
                  </TableRow>
                ))
              ) : (
                <TableRow>
                  <TableCell colSpan={8} className="py-10 text-center text-muted-foreground">
                    <div className="flex flex-col items-center gap-2">
                      <DollarSign className="h-10 w-10 text-muted-foreground/50" />
                      <p className="font-medium text-foreground">
                        {transactions?.length ? "No results for those filters" : "No transactions found"}
                      </p>
                      {transactions?.length ? (
                        <p className="text-sm text-muted-foreground">Try adjusting your filters</p>
                      ) : null}
                    </div>
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        <div className="px-4 py-4 border-t border-border">
          <Pagination>
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    setPage((prev) => Math.max(1, prev - 1));
                  }}
                  className={currentPage === 1 ? "pointer-events-none opacity-50" : ""}
                />
              </PaginationItem>
              <PaginationItem>
                <PaginationLink href="#" isActive>
                  {currentPage} / {totalPages}
                </PaginationLink>
              </PaginationItem>
              <PaginationItem>
                <PaginationNext
                  href="#"
                  onClick={(e) => {
                    e.preventDefault();
                    setPage((prev) => Math.min(totalPages, prev + 1));
                  }}
                  className={currentPage === totalPages ? "pointer-events-none opacity-50" : ""}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      </Card>
    </div>
  );
}
