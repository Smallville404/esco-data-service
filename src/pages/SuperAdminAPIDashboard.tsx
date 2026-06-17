import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useIsMobile } from "@/hooks/use-mobile";
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { 
  Loader2, Key, Activity, Ban, Search, TrendingUp, Shield, Plus,
  MoreVertical, Pause, Play, Trash2, Eye, AlertTriangle,
  CheckCircle2, XCircle, RefreshCw, Server, Zap, BarChart3, Copy, Check, Filter,
} from "lucide-react";
import { format, subHours } from "date-fns";
import { toast } from "@/hooks/use-toast";
import { useAuditLog } from "@/hooks/useAuditLog";

interface Profile {
  id: string;
  full_name: string | null;
  email: string;
  role: string;
}

interface ApiKey {
  id: string;
  admin_id: string;
  api_key_prefix: string;
  name: string;
  is_active: boolean;
  is_suspended: boolean;
  is_blacklisted: boolean;
  suspended_reason: string | null;
  blacklisted_reason: string | null;
  last_used_at: string | null;
  created_at: string;
  request_count: number;
  test_mode: boolean;
  allowed_ips: string[] | null;
  webhook_url: string | null;
  rate_limit_per_minute: number | null;
  last_error: string | null;
  last_error_at: string | null;
  key_type: string;
  profile?: Profile;
}

interface ApiUsageMetric {
  id: string;
  admin_id: string;
  api_key_id: string;
  endpoint: string;
  method: string;
  status_code: number;
  response_time_ms: number;
  ip_address: string;
  created_at: string;
  error_message: string | null;
}

type MainTab = "keys" | "activity" | "health";

export default function SuperAdminAPIDashboard() {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const { logEvent } = useAuditLog();
  const [activeTab, setActiveTab] = useState<MainTab>("keys");
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [createKeyOpen, setCreateKeyOpen] = useState(false);
  const [selectedAdmin, setSelectedAdmin] = useState("");
  const [newKeyName, setNewKeyName] = useState("");
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<ApiKey | null>(null);
  const [actionOpen, setActionOpen] = useState(false);
  const [actionType, setActionType] = useState<"suspend" | "blacklist" | "delete">("suspend");
  const [actionReason, setActionReason] = useState("");
  const [newlyCreatedKey, setNewlyCreatedKey] = useState<string | null>(null);
  const [copiedKeyId, setCopiedKeyId] = useState<string | null>(null);

  const copyToClipboard = async (text: string, keyId?: string) => {
    await navigator.clipboard.writeText(text);
    if (keyId) {
      setCopiedKeyId(keyId);
      setTimeout(() => setCopiedKeyId(null), 2000);
    }
    toast({ title: "Copied!", description: "API key copied to clipboard" });
  };

  // Fetch all platform users that can hold API keys
  const { data: admins } = useQuery({
    queryKey: ["all-users-for-api"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, role")
        .in("role", ["agent", "admin", "super_admin"])
        .order("full_name");
      if (error) throw error;
      return data as Profile[];
    },
  });

  // Fetch all API keys
  const { data: allKeys, isLoading, refetch } = useQuery({
    queryKey: ["all-api-keys-full"],
    queryFn: async () => {
      const { data: keys, error } = await supabase
        .from("admin_api_keys")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      
      const adminIds = [...new Set(keys?.map(k => k.admin_id) || [])];
      const { data: profiles } = await supabase
        .from("profiles")
        .select("id, full_name, email, role")
        .in("id", adminIds);
      
      const profileMap = new Map(profiles?.map(p => [p.id, p]) || []);
      return keys?.map(k => ({ ...k, profile: profileMap.get(k.admin_id) })) || [];
    },
  });

  // Fetch usage metrics
  const { data: usageMetrics } = useQuery({
    queryKey: ["all-api-usage-full"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("api_usage_metrics")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return data as ApiUsageMetric[];
    },
  });

  // Create key for admin
  const createKeyMutation = useMutation({
    mutationFn: async ({ adminId, name }: { adminId: string; name: string }) => {
      const { data, error } = await supabase.rpc("create_admin_api_key", {
        _admin_id: adminId,
        _name: name || "Super Admin Created Key",
      });
      if (error) throw error;
      return data as { api_key: string; id: string };
    },
    onSuccess: async (data, variables) => {
      const admin = admins?.find(a => a.id === variables.adminId);
      setNewlyCreatedKey(data.api_key);
      toast({ 
        title: "API Key Created", 
        description: `Key created for ${admin?.full_name || admin?.email}` 
      });
      await logEvent({
        action: "create_api_key_for_admin",
        entityType: "admin_api_keys",
        entityId: data.id,
        newData: { admin_id: variables.adminId, name: variables.name }
      });
      queryClient.invalidateQueries({ queryKey: ["all-api-keys-full"] });
      setCreateKeyOpen(false);
      setSelectedAdmin("");
      setNewKeyName("");
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Suspend key
  const suspendMutation = useMutation({
    mutationFn: async ({ keyId, reason }: { keyId: string; reason: string }) => {
      const { error } = await supabase
        .from("admin_api_keys")
        .update({ 
          is_suspended: true,
          suspended_at: new Date().toISOString(),
          suspended_by: user?.id,
          suspended_reason: reason,
          is_active: false
        })
        .eq("id", keyId);
      if (error) throw error;
    },
    onSuccess: async (_, variables) => {
      toast({ title: "API Key Suspended" });
      await logEvent({
        action: "suspend_api_key",
        entityType: "admin_api_keys",
        entityId: variables.keyId,
        newData: { reason: variables.reason }
      });
      queryClient.invalidateQueries({ queryKey: ["all-api-keys-full"] });
      closeAction();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Blacklist key
  const blacklistMutation = useMutation({
    mutationFn: async ({ keyId, reason }: { keyId: string; reason: string }) => {
      const { error } = await supabase
        .from("admin_api_keys")
        .update({ 
          is_blacklisted: true,
          blacklisted_at: new Date().toISOString(),
          blacklisted_by: user?.id,
          blacklisted_reason: reason,
          is_active: false
        })
        .eq("id", keyId);
      if (error) throw error;
    },
    onSuccess: async (_, variables) => {
      toast({ title: "API Key Blacklisted" });
      await logEvent({
        action: "blacklist_api_key",
        entityType: "admin_api_keys",
        entityId: variables.keyId,
        newData: { reason: variables.reason }
      });
      queryClient.invalidateQueries({ queryKey: ["all-api-keys-full"] });
      closeAction();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Reactivate key
  const reactivateMutation = useMutation({
    mutationFn: async (keyId: string) => {
      const { error } = await supabase
        .from("admin_api_keys")
        .update({ 
          is_suspended: false,
          is_blacklisted: false,
          suspended_reason: null,
          blacklisted_reason: null,
          is_active: true
        })
        .eq("id", keyId);
      if (error) throw error;
    },
    onSuccess: async (_, keyId) => {
      toast({ title: "API Key Reactivated" });
      await logEvent({
        action: "reactivate_api_key",
        entityType: "admin_api_keys",
        entityId: keyId,
      });
      queryClient.invalidateQueries({ queryKey: ["all-api-keys-full"] });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Delete key
  const deleteMutation = useMutation({
    mutationFn: async (keyId: string) => {
      const { error } = await supabase
        .from("admin_api_keys")
        .delete()
        .eq("id", keyId);
      if (error) throw error;
    },
    onSuccess: async (_, keyId) => {
      toast({ title: "API Key Deleted" });
      await logEvent({
        action: "delete_api_key",
        entityType: "admin_api_keys",
        entityId: keyId,
      });
      queryClient.invalidateQueries({ queryKey: ["all-api-keys-full"] });
      closeAction();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Regenerate key - deletes old and creates new
  const regenerateMutation = useMutation({
    mutationFn: async (key: ApiKey) => {
      // Delete the old key first
      const { error: deleteError } = await supabase
        .from("admin_api_keys")
        .delete()
        .eq("id", key.id);
      if (deleteError) throw deleteError;

      // Create a new key for the same admin
      const { data, error: createError } = await supabase.rpc("create_admin_api_key", {
        _admin_id: key.admin_id,
        _name: key.name,
      });
      if (createError) throw createError;
      return data as { api_key: string; id: string };
    },
    onSuccess: async (data, key) => {
      setNewlyCreatedKey(data.api_key);
      toast({ 
        title: "API Key Regenerated", 
        description: `New key created for ${key.profile?.full_name || key.profile?.email}` 
      });
      await logEvent({
        action: "regenerate_api_key",
        entityType: "admin_api_keys",
        entityId: data.id,
        oldData: { old_key_id: key.id },
        newData: { new_key_id: data.id, admin_id: key.admin_id }
      });
      queryClient.invalidateQueries({ queryKey: ["all-api-keys-full"] });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const closeAction = () => {
    setActionOpen(false);
    setSelectedKey(null);
    setActionReason("");
  };

  const openAction = (key: ApiKey, type: "suspend" | "blacklist" | "delete") => {
    setSelectedKey(key);
    setActionType(type);
    setActionOpen(true);
  };

  const handleAction = () => {
    if (!selectedKey) return;
    if (actionType === "suspend") {
      suspendMutation.mutate({ keyId: selectedKey.id, reason: actionReason });
    } else if (actionType === "blacklist") {
      blacklistMutation.mutate({ keyId: selectedKey.id, reason: actionReason });
    } else if (actionType === "delete") {
      deleteMutation.mutate(selectedKey.id);
    }
  };

  // Computed stats
  const stats = useMemo(() => {
    const totalKeys = allKeys?.length || 0;
    const activeKeys = allKeys?.filter(k => k.is_active && !k.is_suspended && !k.is_blacklisted).length || 0;
    const suspendedKeys = allKeys?.filter(k => k.is_suspended).length || 0;
    const blacklistedKeys = allKeys?.filter(k => k.is_blacklisted).length || 0;
    const totalRequests = allKeys?.reduce((sum, k) => sum + (k.request_count || 0), 0) || 0;
    
    // Usage stats from last 24h
    const last24h = subHours(new Date(), 24);
    const recentMetrics = usageMetrics?.filter(m => new Date(m.created_at) > last24h) || [];
    const successfulRequests = recentMetrics.filter(m => m.status_code < 400).length;
    const failedRequests = recentMetrics.filter(m => m.status_code >= 400).length;
    const successRate = recentMetrics.length > 0 
      ? Math.round((successfulRequests / recentMetrics.length) * 100) 
      : 100;
    const avgResponseTime = recentMetrics.length > 0
      ? Math.round(recentMetrics.reduce((sum, m) => sum + (m.response_time_ms || 0), 0) / recentMetrics.length)
      : 0;
    
    return {
      totalKeys,
      activeKeys,
      suspendedKeys,
      blacklistedKeys,
      totalRequests,
      successRate,
      avgResponseTime,
      requests24h: recentMetrics.length,
      failed24h: failedRequests
    };
  }, [allKeys, usageMetrics]);

  // Filtered keys
  const filteredKeys = useMemo(() => {
    return allKeys?.filter(key => {
      const matchesSearch = !searchTerm || 
        (key.profile?.full_name || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        (key.profile?.email || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
        key.api_key_prefix.toLowerCase().includes(searchTerm.toLowerCase()) ||
        key.name.toLowerCase().includes(searchTerm.toLowerCase());
      
      const matchesStatus = statusFilter === "all" ||
        (statusFilter === "active" && key.is_active && !key.is_suspended && !key.is_blacklisted) ||
        (statusFilter === "suspended" && key.is_suspended) ||
        (statusFilter === "blacklisted" && key.is_blacklisted) ||
        (statusFilter === "inactive" && !key.is_active);
      
      return matchesSearch && matchesStatus;
    }) || [];
  }, [allKeys, searchTerm, statusFilter]);

  // Key details for selected key
  const keyUsageDetails = useMemo(() => {
    if (!selectedKey || !usageMetrics) return [];
    return usageMetrics
      .filter(m => m.api_key_id === selectedKey.id);
  }, [selectedKey, usageMetrics]);

  // Key error details for selected key
  const keyErrorDetails = useMemo(() => {
    if (!selectedKey || !usageMetrics) return [];
    return usageMetrics
      .filter(m => m.api_key_id === selectedKey.id && m.status_code >= 400);
  }, [selectedKey, usageMetrics]);

  // Key usage stats for selected key
  const keyUsageStats = useMemo(() => {
    if (!selectedKey || !keyUsageDetails.length) return null;
    const total = keyUsageDetails.length;
    const errors = keyErrorDetails.length;
    const successRate = total > 0 ? Math.round(((total - errors) / total) * 100) : 100;
    const avgResponse = total > 0
      ? Math.round(keyUsageDetails.reduce((s, m) => s + (m.response_time_ms || 0), 0) / total)
      : 0;
    const endpointCounts: Record<string, number> = {};
    const errorCodeCounts: Record<number, number> = {};
    keyUsageDetails.forEach(m => {
      endpointCounts[m.endpoint] = (endpointCounts[m.endpoint] || 0) + 1;
    });
    keyErrorDetails.forEach(m => {
      errorCodeCounts[m.status_code] = (errorCodeCounts[m.status_code] || 0) + 1;
    });
    return { total, errors, successRate, avgResponse, endpointCounts, errorCodeCounts };
  }, [keyUsageDetails, keyErrorDetails, selectedKey]);

  const restrictedCount = stats.suspendedKeys + stats.blacklistedKeys;
  const hasActiveFilters = Boolean(searchTerm.trim() || statusFilter !== "all");

  const statCards = [
    {
      label: "Total Keys",
      value: String(stats.totalKeys),
      meta: `${stats.activeKeys} active now`,
      icon: Key,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "Keys",
    },
    {
      label: "Active",
      value: String(stats.activeKeys),
      meta: "Ready for API calls",
      icon: Shield,
      cardClass: "border-emerald-200 from-emerald-50 to-white",
      accentClass: "bg-emerald-500",
      chip: "Live",
    },
    {
      label: "Restricted",
      value: String(restrictedCount),
      meta: `${stats.suspendedKeys} suspended · ${stats.blacklistedKeys} blocked`,
      icon: Ban,
      cardClass: "border-rose-200 from-rose-50 to-white",
      accentClass: "bg-rose-500",
      chip: "Hold",
    },
    {
      label: "API Traffic",
      value: stats.totalRequests.toLocaleString(),
      meta: `${stats.successRate}% success · ${stats.avgResponseTime}ms avg`,
      icon: TrendingUp,
      cardClass: "border-violet-200 from-violet-50 to-white",
      accentClass: "bg-violet-500",
      chip: "24h",
    },
  ];

  const mainTabs = [
    {
      id: "keys" as const,
      label: "All API Keys",
      description: "Manage platform keys",
      icon: Key,
      count: allKeys?.length ?? 0,
    },
    {
      id: "activity" as const,
      label: "Activity Log",
      description: "Recent requests",
      icon: Activity,
      count: Math.min(usageMetrics?.length ?? 0, 100),
    },
    {
      id: "health" as const,
      label: "API Health",
      description: "Errors & performance",
      icon: Server,
      count: stats.failed24h,
    },
  ];

  const statusTabs = [
    { id: "all", label: "All", count: allKeys?.length ?? 0 },
    { id: "active", label: "Active", count: stats.activeKeys },
    { id: "suspended", label: "Suspended", count: stats.suspendedKeys },
    { id: "blacklisted", label: "Blacklisted", count: stats.blacklistedKeys },
    { id: "inactive", label: "Inactive", count: allKeys?.filter((k) => !k.is_active).length ?? 0 },
  ] as const;

  const getKeyStatusBadge = (key: ApiKey) => {
    if (key.is_blacklisted) {
      return (
        <span className="orders-status-badge orders-badge--failed">
          <Ban className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
          Blacklisted
        </span>
      );
    }
    if (key.is_suspended) {
      return (
        <span className="orders-status-badge orders-badge--pending">
          <Pause className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
          Suspended
        </span>
      );
    }
    if (key.is_active) {
      return (
        <span className="orders-status-badge orders-badge--completed">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
          Active
        </span>
      );
    }
    return (
      <span className="orders-status-badge orders-badge--muted">
        <XCircle className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
        Inactive
      </span>
    );
  };

  const getRoleBadge = (role?: string) => {
    const label =
      role === "super_admin"
        ? "Super Admin"
        : role === "admin"
          ? "Admin"
          : role === "agent"
            ? "Agent"
            : role || "Unknown";
    return (
      <span className="inline-flex items-center rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#566a7f]">
        {label}
      </span>
    );
  };

  const clearFilters = () => {
    setSearchTerm("");
    setStatusFilter("all");
  };

  return (
    <div className="orders-sneat-page wallet-topups-page api-dashboard-page pb-20 md:pb-8">
      <div className="orders-heading">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f97316]/20 bg-[#f97316]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#f97316]">
            <Server className="h-3.5 w-3.5" />
            Platform API
          </div>
          <p className="text-sm text-[#697a8d] mt-2">
            Full control over API keys, usage metrics, and platform health.
          </p>
        </div>
        <div className="orders-heading-actions flex-wrap w-full sm:w-auto">
          <Button
            className="h-10 flex-1 sm:flex-none rounded-lg bg-[#f97316] hover:bg-[#ea580c] text-white"
            onClick={() => setCreateKeyOpen(true)}
          >
            <Plus className="h-4 w-4 mr-2" />
            Create Key
          </Button>
          <Button
            variant="outline"
            className="h-10 flex-1 sm:flex-none rounded-lg border-[#d9dee3] text-[#697a8d] hover:bg-[#f5f5f9]"
            onClick={() => refetch()}
            disabled={isLoading}
          >
            <RefreshCw className={cn("h-4 w-4 mr-2", isLoading && "animate-spin")} />
            Refresh
          </Button>
        </div>
      </div>

      <div className="wallet-topups-stat-grid">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <div key={stat.label} className={cn("wallet-topups-stat-card bg-gradient-to-br", stat.cardClass)}>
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
              <p className="mt-1 text-xs font-medium text-[#697a8d]">{stat.meta}</p>
            </div>
          );
        })}
      </div>

      <div className="wallet-tabs wallet-topups-tabs api-dashboard-tabs" role="tablist" aria-label="API dashboard sections">
        {mainTabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              className={cn("wallet-tab", isActive && "active", tab.id === "health" && tab.count > 0 && !isActive && "api-tab--warn")}
              onClick={() => setActiveTab(tab.id)}
            >
              <Icon className="wallet-tab-icon" />
              <span className="wallet-tab-copy">
                <span>{tab.label}</span>
                <small>{tab.description}</small>
              </span>
              <span className={cn("wallet-tab-count", tab.id === "health" && tab.count > 0 && "api-tab-count--danger")}>
                {tab.count}
              </span>
            </button>
          );
        })}
      </div>

      {activeTab === "keys" && (
        <>
          <div className="sneat-pill-tabs flex-wrap">
            {statusTabs.map((tab) => (
              <button
                key={tab.id}
                type="button"
                className={cn(
                  "sneat-pill-tab",
                  statusFilter === tab.id && "is-active",
                  tab.id === "blacklisted" && statusFilter === "blacklisted" && "sneat-pill-tab--danger",
                )}
                onClick={() => setStatusFilter(tab.id)}
              >
                {tab.label}
                <span
                  className={cn(
                    "orders-pill-count",
                    statusFilter === tab.id && "orders-pill-count--active",
                    tab.id === "blacklisted" && tab.count > 0 && "orders-pill-count--danger",
                  )}
                >
                  {tab.count}
                </span>
              </button>
            ))}
          </div>

          <div className="wallet-history-card">
            <div className="wallet-topups-toolbar">
              <div className="wallet-topups-search">
                <Search />
                <input
                  type="search"
                  placeholder="Search owner, key name, or prefix..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
              <div className="wallet-topups-filter-row">
                <Select value={statusFilter} onValueChange={setStatusFilter}>
                  <SelectTrigger className="wallet-topups-filter-btn h-11 w-full min-w-[140px] border-[#e6e9ef] font-bold sm:w-[150px]">
                    <Filter className="h-4 w-4" />
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Status</SelectItem>
                    <SelectItem value="active">Active</SelectItem>
                    <SelectItem value="suspended">Suspended</SelectItem>
                    <SelectItem value="blacklisted">Blacklisted</SelectItem>
                    <SelectItem value="inactive">Inactive</SelectItem>
                  </SelectContent>
                </Select>
                {hasActiveFilters && (
                  <button type="button" className="wallet-topups-filter-btn" onClick={clearFilters}>
                    Clear
                  </button>
                )}
              </div>
            </div>

            <div className="wallet-table-wrap">
              <table className="wallet-table">
                <thead>
                  <tr>
                    <th>Owner</th>
                    <th>Key</th>
                    <th>Status</th>
                    <th>Requests</th>
                    <th>Last Used</th>
                    <th>Created</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {isLoading ? (
                    Array.from({ length: 5 }).map((_, i) => (
                      <tr key={i}>
                        {Array.from({ length: 7 }).map((_, j) => (
                          <td key={j}>
                            <Skeleton className="h-4 w-full" />
                          </td>
                        ))}
                      </tr>
                    ))
                  ) : filteredKeys.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-16 text-center">
                        <div className="mx-auto flex max-w-sm flex-col items-center gap-3 text-[#697a8d]">
                          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f97316]/10 text-[#f97316]">
                            <Key className="h-7 w-7 opacity-80" />
                          </div>
                          <div>
                            <p className="font-extrabold text-[#233446]">No API keys found</p>
                            <p className="mt-1 text-sm">
                              {hasActiveFilters
                                ? "Try adjusting your search or filters."
                                : "Create a key for a user to get started."}
                            </p>
                          </div>
                          {!hasActiveFilters && (
                            <Button
                              className="mt-1 rounded-lg bg-[#f97316] hover:bg-[#ea580c]"
                              onClick={() => setCreateKeyOpen(true)}
                            >
                              <Plus className="h-4 w-4 mr-2" />
                              Create Key
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ) : (
                    filteredKeys.map((key) => (
                      <tr key={key.id}>
                        <td data-label="Owner" className="wallet-user-cell">
                          <strong>{key.profile?.full_name || key.profile?.email || "Unknown"}</strong>
                          <span>{key.profile?.email}</span>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {getRoleBadge(key.profile?.role)}
                            {key.key_type !== key.profile?.role && (
                              <span className="inline-flex items-center rounded-md bg-[#f97316]/10 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[#f97316]">
                                {key.key_type === "admin" ? "Platform" : "User"}
                              </span>
                            )}
                            {key.test_mode && (
                              <span className="inline-flex items-center rounded-md bg-amber-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-amber-700">
                                Test
                              </span>
                            )}
                          </div>
                        </td>
                        <td data-label="Key">
                          <p className="font-semibold text-[#233446]">{key.name}</p>
                          <div className="mt-1 flex items-center gap-1">
                            <code className="wallet-mono-cell text-xs">{key.api_key_prefix}••••••••</code>
                            <button
                              type="button"
                              className="inline-flex h-7 w-7 items-center justify-center rounded-md text-[#697a8d] hover:bg-[#f5f5f9]"
                              onClick={() => copyToClipboard(key.api_key_prefix, key.id)}
                            >
                              {copiedKeyId === key.id ? (
                                <Check className="h-3.5 w-3.5 text-emerald-600" />
                              ) : (
                                <Copy className="h-3.5 w-3.5" />
                              )}
                            </button>
                          </div>
                          {(key.suspended_reason || key.blacklisted_reason || key.last_error) && (
                            <p className="mt-1 flex items-start gap-1 text-xs text-rose-600">
                              <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                              <span className="line-clamp-2">
                                {key.suspended_reason || key.blacklisted_reason || `Last error: ${key.last_error?.substring(0, 80)}`}
                              </span>
                            </p>
                          )}
                        </td>
                        <td data-label="Status">{getKeyStatusBadge(key)}</td>
                        <td data-label="Requests" className="font-extrabold text-[#233446]">
                          {(key.request_count || 0).toLocaleString()}
                        </td>
                        <td data-label="Last Used">
                          {key.last_used_at ? format(new Date(key.last_used_at), "MMM d, yyyy HH:mm") : "Never"}
                        </td>
                        <td data-label="Created">{format(new Date(key.created_at), "MMM d, yyyy")}</td>
                        <td data-label="Action">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <button type="button" className="wallet-topups-filter-btn min-h-9 px-3">
                                <MoreVertical className="h-4 w-4" />
                                <span className="sr-only">Actions</span>
                              </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align={isMobile ? "center" : "end"}>
                              <DropdownMenuItem onClick={() => { setSelectedKey(key); setDetailsOpen(true); }}>
                                <Eye className="h-4 w-4 mr-2" />
                                View Details
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              {(key.is_suspended || key.is_blacklisted) ? (
                                <DropdownMenuItem
                                  onClick={() => reactivateMutation.mutate(key.id)}
                                  className="text-emerald-600"
                                >
                                  <Play className="h-4 w-4 mr-2" />
                                  Reactivate
                                </DropdownMenuItem>
                              ) : (
                                <DropdownMenuItem
                                  onClick={() => openAction(key, "suspend")}
                                  className="text-amber-600"
                                >
                                  <Pause className="h-4 w-4 mr-2" />
                                  Suspend
                                </DropdownMenuItem>
                              )}
                              {!key.is_blacklisted && (
                                <DropdownMenuItem
                                  onClick={() => openAction(key, "blacklist")}
                                  className="text-destructive"
                                >
                                  <Ban className="h-4 w-4 mr-2" />
                                  Blacklist
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem
                                onClick={() => regenerateMutation.mutate(key)}
                                disabled={regenerateMutation.isPending}
                              >
                                <RefreshCw className="h-4 w-4 mr-2" />
                                Regenerate Key
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={() => openAction(key, "delete")}
                                className="text-destructive"
                              >
                                <Trash2 className="h-4 w-4 mr-2" />
                                Delete Key
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {activeTab === "activity" && (
        <div className="wallet-history-card">
          <div className="flex flex-col gap-1 border-b border-[#e6e9ef] px-4 py-4 sm:px-6">
            <h3 className="text-base font-extrabold text-[#233446]">Recent API Activity</h3>
            <p className="text-sm text-[#697a8d]">Last 100 requests across all keys</p>
          </div>
          <div className="divide-y divide-[#e6e9ef] max-h-[640px] overflow-y-auto">
            {!usageMetrics?.length ? (
              <div className="py-16 text-center text-[#697a8d]">
                <Activity className="mx-auto mb-3 h-10 w-10 opacity-40" />
                <p className="font-semibold text-[#233446]">No activity yet</p>
                <p className="mt-1 text-sm">API requests will appear here once keys are used.</p>
              </div>
            ) : (
              usageMetrics.slice(0, 100).map((metric) => {
                const key = allKeys?.find((k) => k.id === metric.api_key_id);
                const isError = metric.status_code >= 400;
                return (
                  <div
                    key={metric.id}
                    className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                  >
                    <div className="flex min-w-0 items-start gap-3">
                      <div
                        className={cn(
                          "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                          isError ? "bg-rose-50 text-rose-600" : "bg-emerald-50 text-emerald-600",
                        )}
                      >
                        {isError ? <XCircle className="h-4 w-4" /> : <CheckCircle2 className="h-4 w-4" />}
                      </div>
                      <div className="min-w-0">
                        <p className="font-extrabold text-[#233446]">
                          {key?.profile?.full_name || key?.profile?.email || "Unknown"}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-xs text-[#697a8d]">
                          {metric.method} {metric.endpoint}
                        </p>
                        {metric.error_message && (
                          <p className="mt-1 line-clamp-2 text-xs text-rose-600">{metric.error_message}</p>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 items-center gap-3 sm:text-right">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-md px-2 py-1 text-xs font-bold",
                          isError ? "bg-rose-100 text-rose-700" : "bg-slate-100 text-[#566a7f]",
                        )}
                      >
                        {metric.status_code}
                      </span>
                      <div className="text-xs text-[#697a8d]">
                        <p>{metric.response_time_ms}ms</p>
                        <p>{format(new Date(metric.created_at), "MMM d, HH:mm:ss")}</p>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {activeTab === "health" && (
        <div className="space-y-4">
          <div className="wallet-topups-stat-grid api-health-grid">
            <div className="wallet-topups-stat-card border-emerald-200 bg-gradient-to-br from-emerald-50 to-white">
              <div className="stat-accent bg-emerald-500" />
              <div className="stat-icon bg-emerald-500">
                <CheckCircle2 className="h-5 w-5" />
              </div>
              <span>Success Rate</span>
              <strong>{stats.successRate}%</strong>
              <p className="mt-1 text-xs font-medium text-[#697a8d]">Last 24 hours</p>
            </div>
            <div className="wallet-topups-stat-card border-violet-200 bg-gradient-to-br from-violet-50 to-white">
              <div className="stat-accent bg-violet-500" />
              <div className="stat-icon bg-violet-500">
                <Zap className="h-5 w-5" />
              </div>
              <span>Avg Response</span>
              <strong>{stats.avgResponseTime}ms</strong>
              <p className="mt-1 text-xs font-medium text-[#697a8d]">Last 24 hours</p>
            </div>
            <div className="wallet-topups-stat-card border-[#f97316]/20 bg-gradient-to-br from-[#eef0ff] to-white">
              <div className="stat-accent bg-[#f97316]" />
              <div className="stat-icon bg-[#f97316]">
                <BarChart3 className="h-5 w-5" />
              </div>
              <span>Requests (24h)</span>
              <strong>{stats.requests24h.toLocaleString()}</strong>
              <p className="mt-1 text-xs font-medium text-[#697a8d]">{stats.failed24h} failed</p>
            </div>
          </div>

          <div className="wallet-history-card">
            <div className="flex flex-col gap-1 border-b border-[#e6e9ef] px-4 py-4 sm:px-6">
              <h3 className="text-base font-extrabold text-[#233446]">Error Analysis</h3>
              <p className="text-sm text-[#697a8d]">Recent failed API requests</p>
            </div>
            <div className="divide-y divide-[#e6e9ef] max-h-[480px] overflow-y-auto">
              {usageMetrics?.filter((m) => m.status_code >= 400).length === 0 ? (
                <div className="py-16 text-center text-[#697a8d]">
                  <CheckCircle2 className="mx-auto mb-3 h-10 w-10 text-emerald-500 opacity-70" />
                  <p className="font-semibold text-[#233446]">No errors recorded</p>
                  <p className="mt-1 text-sm">All recent requests completed successfully.</p>
                </div>
              ) : (
                usageMetrics
                  ?.filter((m) => m.status_code >= 400)
                  .slice(0, 50)
                  .map((metric) => {
                    const key = allKeys?.find((k) => k.id === metric.api_key_id);
                    return (
                      <div key={metric.id} className="px-4 py-4 sm:px-6">
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                          <div>
                            <p className="font-extrabold text-[#233446]">
                              {key?.profile?.full_name || key?.profile?.email}
                            </p>
                            <p className="mt-0.5 font-mono text-xs text-[#697a8d]">
                              {metric.method} {metric.endpoint}
                            </p>
                          </div>
                          <span className="inline-flex w-fit items-center rounded-md bg-rose-100 px-2 py-1 text-xs font-bold text-rose-700">
                            {metric.status_code}
                          </span>
                        </div>
                        {metric.error_message && (
                          <p className="mt-2 rounded-lg bg-rose-50 px-3 py-2 font-mono text-xs text-rose-700 break-all">
                            {metric.error_message}
                          </p>
                        )}
                        <p className="mt-2 text-xs text-[#697a8d]">
                          {format(new Date(metric.created_at), "MMM dd, HH:mm:ss")}
                          {metric.ip_address ? ` · IP: ${metric.ip_address}` : ""}
                        </p>
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Create Key Dialog */}
      <Dialog open={createKeyOpen} onOpenChange={setCreateKeyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create API Key for User</DialogTitle>
            <DialogDescription>Generate a new API key for a platform user</DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); createKeyMutation.mutate({ adminId: selectedAdmin, name: newKeyName }); }}>
            <div className="space-y-4">
              <div>
                <Label>Select User</Label>
                <Select value={selectedAdmin} onValueChange={setSelectedAdmin}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a user..." />
                  </SelectTrigger>
                  <SelectContent>
                    {admins?.map((admin) => (
                      <SelectItem key={admin.id} value={admin.id}>
                        {admin.full_name || admin.email} ({admin.role})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Key Name</Label>
                <Input
                  placeholder="e.g., Production API Key"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateKeyOpen(false)}>Cancel</Button>
              <Button 
                type="submit"
                disabled={!selectedAdmin || createKeyMutation.isPending}
              >
                {createKeyMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Create Key
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Action Dialog (Suspend/Blacklist/Delete) */}
      <Dialog open={actionOpen} onOpenChange={() => closeAction()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {actionType === "suspend" && "Suspend API Key"}
              {actionType === "blacklist" && "Blacklist API Key"}
              {actionType === "delete" && "Delete API Key"}
            </DialogTitle>
            <DialogDescription>
              {actionType === "delete" 
                ? "This action cannot be undone."
                : "You can reactivate this key later."
              }
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); handleAction(); }}>
            {selectedKey && (
              <div className="space-y-4">
                <div className="p-3 bg-secondary/50 rounded-lg">
                  <p className="font-medium">{selectedKey.profile?.full_name || selectedKey.profile?.email}</p>
                  <code className="text-sm text-muted-foreground">{selectedKey.api_key_prefix}••••••••</code>
                </div>
                {actionType !== "delete" && (
                  <div>
                    <Label>Reason</Label>
                    <Textarea
                      placeholder="Provide a reason..."
                      value={actionReason}
                      onChange={(e) => setActionReason(e.target.value)}
                    />
                  </div>
                )}
              </div>
            )}
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => closeAction()}>Cancel</Button>
              <Button 
                type="submit"
                variant="destructive"
                disabled={suspendMutation.isPending || blacklistMutation.isPending || deleteMutation.isPending}
              >
                {(suspendMutation.isPending || blacklistMutation.isPending || deleteMutation.isPending) && (
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                )}
                {actionType === "suspend" && "Suspend"}
                {actionType === "blacklist" && "Blacklist"}
                {actionType === "delete" && "Delete"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Key Details Dialog */}
      <Dialog open={detailsOpen} onOpenChange={setDetailsOpen}>
        <DialogContent className="max-w-3xl max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Key className="h-5 w-5" />
              API Key Details — {selectedKey?.name}
            </DialogTitle>
          </DialogHeader>
          {selectedKey && (
            <Tabs defaultValue="overview" className="space-y-4">
              <TabsList className="grid grid-cols-4 w-full">
                <TabsTrigger value="overview">Overview</TabsTrigger>
                <TabsTrigger value="errors" className="gap-1">
                  Errors
                  {keyErrorDetails.length > 0 && (
                    <Badge variant="destructive" className="ml-1 text-[10px] px-1 py-0">{keyErrorDetails.length}</Badge>
                  )}
                </TabsTrigger>
                <TabsTrigger value="requests">All Requests</TabsTrigger>
                <TabsTrigger value="analytics">Analytics</TabsTrigger>
              </TabsList>

              {/* Overview Tab */}
              <TabsContent value="overview" className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <Label className="text-muted-foreground text-xs">Owner</Label>
                    <p className="font-medium">{selectedKey.profile?.full_name || selectedKey.profile?.email}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">Role</Label>
                    <p className="capitalize">{selectedKey.profile?.role?.replace('_', ' ')}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">Key Prefix</Label>
                    <code className="text-sm font-mono">{selectedKey.api_key_prefix}</code>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">Key Type</Label>
                    <p className="capitalize">{selectedKey.key_type}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">Total Requests</Label>
                    <p className="font-bold text-lg">{(selectedKey.request_count || 0).toLocaleString()}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">Rate Limit</Label>
                    <p>{selectedKey.rate_limit_per_minute || 60}/min</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">Created</Label>
                    <p className="text-sm">{format(new Date(selectedKey.created_at), "PPpp")}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">Last Used</Label>
                    <p className="text-sm">{selectedKey.last_used_at ? format(new Date(selectedKey.last_used_at), "PPpp") : "Never"}</p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">Status</Label>
                    <div className="flex items-center gap-2 mt-1">
                      {selectedKey.is_blacklisted ? (
                        <Badge variant="destructive">Blacklisted</Badge>
                      ) : selectedKey.is_suspended ? (
                        <Badge className="bg-amber-500/20 text-amber-600">Suspended</Badge>
                      ) : selectedKey.is_active ? (
                        <Badge className="bg-success/20 text-success">Active</Badge>
                      ) : (
                        <Badge variant="secondary">Inactive</Badge>
                      )}
                      {selectedKey.test_mode && <Badge variant="outline">Test Mode</Badge>}
                    </div>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs">Webhook URL</Label>
                    <p className="text-sm font-mono break-all">{selectedKey.webhook_url || "None"}</p>
                  </div>
                </div>

                {selectedKey.allowed_ips && selectedKey.allowed_ips.length > 0 && (
                  <div>
                    <Label className="text-muted-foreground text-xs">Allowed URLs</Label>
                    <div className="flex flex-wrap gap-1 mt-1">
                      {selectedKey.allowed_ips.map((url, i) => (
                        <Badge key={i} variant="outline" className="font-mono text-xs">{url}</Badge>
                      ))}
                    </div>
                  </div>
                )}

                {(selectedKey.suspended_reason || selectedKey.blacklisted_reason) && (
                  <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg">
                    <Label className="text-destructive text-xs font-semibold">
                      {selectedKey.is_blacklisted ? "Blacklist Reason" : "Suspension Reason"}
                    </Label>
                    <p className="text-sm mt-1">{selectedKey.suspended_reason || selectedKey.blacklisted_reason}</p>
                  </div>
                )}

                {selectedKey.last_error && (
                  <div className="p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
                    <Label className="text-amber-600 text-xs font-semibold">Last Error</Label>
                    <p className="text-sm mt-1 font-mono break-all">{selectedKey.last_error}</p>
                    {selectedKey.last_error_at && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {format(new Date(selectedKey.last_error_at), "PPpp")}
                      </p>
                    )}
                  </div>
                )}
              </TabsContent>

              {/* Errors Tab */}
              <TabsContent value="errors" className="space-y-4">
                {keyErrorDetails.length === 0 ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <CheckCircle2 className="h-12 w-12 mx-auto mb-3 text-success opacity-50" />
                    <p>No errors recorded for this API key</p>
                  </div>
                ) : (
                  <>
                    <div className="flex items-center gap-2 p-3 bg-destructive/10 rounded-lg">
                      <AlertTriangle className="h-4 w-4 text-destructive" />
                      <p className="text-sm font-medium text-destructive">
                        {keyErrorDetails.length} error{keyErrorDetails.length !== 1 ? 's' : ''} recorded
                      </p>
                    </div>
                    <div className="space-y-2 max-h-[400px] overflow-y-auto">
                      {keyErrorDetails.map((metric) => (
                        <div key={metric.id} className="p-3 bg-destructive/5 border border-destructive/15 rounded-lg">
                          <div className="flex items-center justify-between mb-2">
                            <div className="flex items-center gap-2">
                              <Badge variant="destructive" className="text-xs">{metric.status_code}</Badge>
                              <span className="text-sm font-medium">{metric.method} {metric.endpoint}</span>
                            </div>
                            <span className="text-xs text-muted-foreground">
                              {metric.response_time_ms}ms
                            </span>
                          </div>
                          {metric.error_message && (
                            <p className="text-sm text-destructive bg-destructive/10 p-2 rounded font-mono break-all">
                              {metric.error_message}
                            </p>
                          )}
                          <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
                            <span>{format(new Date(metric.created_at), "MMM dd, yyyy HH:mm:ss")}</span>
                            {metric.ip_address && <span>IP: {metric.ip_address}</span>}
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </TabsContent>

              {/* All Requests Tab */}
              <TabsContent value="requests" className="space-y-4">
                {keyUsageDetails.length === 0 ? (
                  <div className="text-center py-12 text-muted-foreground">
                    <Activity className="h-12 w-12 mx-auto mb-3 opacity-50" />
                    <p>No requests recorded for this API key</p>
                  </div>
                ) : (
                  <div className="space-y-1 max-h-[450px] overflow-y-auto">
                    {keyUsageDetails.map((metric) => {
                      const isError = metric.status_code >= 400;
                      return (
                        <div key={metric.id} className="flex items-center justify-between p-2.5 bg-secondary/30 rounded text-sm hover:bg-secondary/50 transition-colors">
                          <div className="flex items-center gap-2 flex-1 min-w-0">
                            {isError ? (
                              <XCircle className="h-3.5 w-3.5 text-destructive shrink-0" />
                            ) : (
                              <CheckCircle2 className="h-3.5 w-3.5 text-success shrink-0" />
                            )}
                            <span className="truncate">{metric.method} {metric.endpoint}</span>
                            {isError && metric.error_message && (
                              <span className="text-xs text-destructive truncate max-w-[200px]" title={metric.error_message}>
                                — {metric.error_message}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-3 shrink-0 ml-2">
                            <Badge variant={isError ? "destructive" : "secondary"} className="text-[10px]">
                              {metric.status_code}
                            </Badge>
                            <span className="text-xs text-muted-foreground w-12 text-right">{metric.response_time_ms}ms</span>
                            <span className="text-xs text-muted-foreground w-16 text-right">
                              {format(new Date(metric.created_at), "HH:mm:ss")}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </TabsContent>

              {/* Analytics Tab */}
              <TabsContent value="analytics" className="space-y-4">
                {keyUsageStats ? (
                  <>
                    <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                      <div className="p-3 bg-secondary/50 rounded-lg text-center">
                        <p className="text-2xl font-bold">{keyUsageStats.total}</p>
                        <p className="text-xs text-muted-foreground">Total Tracked</p>
                      </div>
                      <div className="p-3 bg-secondary/50 rounded-lg text-center">
                        <p className="text-2xl font-bold text-success">{keyUsageStats.successRate}%</p>
                        <p className="text-xs text-muted-foreground">Success Rate</p>
                      </div>
                      <div className="p-3 bg-secondary/50 rounded-lg text-center">
                        <p className="text-2xl font-bold text-destructive">{keyUsageStats.errors}</p>
                        <p className="text-xs text-muted-foreground">Errors</p>
                      </div>
                      <div className="p-3 bg-secondary/50 rounded-lg text-center">
                        <p className="text-2xl font-bold">{keyUsageStats.avgResponse}ms</p>
                        <p className="text-xs text-muted-foreground">Avg Response</p>
                      </div>
                    </div>

                    {Object.keys(keyUsageStats.endpointCounts).length > 0 && (
                      <div>
                        <Label className="text-muted-foreground text-xs">Endpoint Breakdown</Label>
                        <div className="space-y-1 mt-2">
                          {Object.entries(keyUsageStats.endpointCounts)
                            .sort(([, a], [, b]) => b - a)
                            .map(([endpoint, count]) => (
                              <div key={endpoint} className="flex items-center justify-between p-2 bg-secondary/30 rounded text-sm">
                                <span className="font-mono text-xs">{endpoint}</span>
                                <Badge variant="secondary">{count}</Badge>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}

                    {Object.keys(keyUsageStats.errorCodeCounts).length > 0 && (
                      <div>
                        <Label className="text-muted-foreground text-xs">Error Code Distribution</Label>
                        <div className="flex flex-wrap gap-2 mt-2">
                          {Object.entries(keyUsageStats.errorCodeCounts)
                            .sort(([, a], [, b]) => b - a)
                            .map(([code, count]) => (
                              <div key={code} className="flex items-center gap-2 p-2 bg-destructive/10 border border-destructive/20 rounded">
                                <Badge variant="destructive">{code}</Badge>
                                <span className="text-sm font-medium">{count}×</span>
                              </div>
                            ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="text-center py-12 text-muted-foreground">
                    <BarChart3 className="h-12 w-12 mx-auto mb-3 opacity-50" />
                    <p>No usage data to analyze</p>
                  </div>
                )}
              </TabsContent>
            </Tabs>
          )}
        </DialogContent>
      </Dialog>

      {/* Newly Created Key Dialog */}
      <Dialog open={!!newlyCreatedKey} onOpenChange={(open) => !open && setNewlyCreatedKey(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-success" />
              API Key Created Successfully
            </DialogTitle>
            <DialogDescription>
              Copy and save this key now. For security reasons, you won't be able to see the full key again.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-4 bg-secondary rounded-lg">
              <Label className="text-muted-foreground text-xs">Full API Key</Label>
              <div className="flex items-center gap-2 mt-2">
                <code className="flex-1 text-sm font-mono bg-background p-2 rounded break-all">
                  {newlyCreatedKey}
                </code>
                <Button
                  variant="outline"
                  size="icon"
                  onClick={() => newlyCreatedKey && copyToClipboard(newlyCreatedKey)}
                >
                  <Copy className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex items-start gap-2 p-3 bg-amber-500/10 border border-amber-500/20 rounded-lg">
              <AlertTriangle className="h-4 w-4 text-amber-500 mt-0.5" />
              <p className="text-sm text-amber-600">
                Make sure to copy and store this key securely. It cannot be retrieved later.
              </p>
            </div>
          </div>
          <DialogFooter>
            <Button onClick={() => setNewlyCreatedKey(null)}>
              I've Saved the Key
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
