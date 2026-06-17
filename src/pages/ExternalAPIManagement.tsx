import { useState, useEffect, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useIsMobile } from "@/hooks/use-mobile";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { toast } from "@/hooks/use-toast";
import { format, formatDistanceToNow } from "date-fns";
import {
  Plus,
  Settings,
  Play,
  Pause,
  RefreshCw,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Activity,
  Server,
  Trash2,
  Eye,
  EyeOff,
  Loader2,
  Zap,
  Code2,
  Search,
} from "lucide-react";

interface ExternalAPIProvider {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  api_url: string;
  api_key_prefix: string;
  api_key_hash: string;
  status_check_url: string | null;
  is_active: boolean;
  cron_enabled: boolean;
  cron_interval_seconds: number;
  last_run_at: string | null;
  last_run_status: string | null;
  last_run_message: string | null;
  network_filter: string[] | null;
  min_capacity: number;
  max_capacity: number;
  orders_processed: number;
  orders_failed: number;
  created_at: string;
  updated_at: string;
  // Flexible configuration
  auth_type: string;
  auth_header_name: string;
  auth_value_prefix: string;
  request_method: string;
  request_headers: Record<string, string>;
  request_body_template: Record<string, unknown>;
  response_success_path: string;
  response_success_value: string;
  response_reference_path: string;
  response_message_path: string;
  response_error_path: string;
  status_check_method: string;
  status_check_auth_in_query: boolean;
  status_check_body_template: Record<string, unknown> | null;
  status_response_status_path: string;
  status_response_completed_values: string[];
  status_response_failed_values: string[];
  status_response_is_completed_path: string;
  custom_handler: string | null;
}

interface ExternalAPILog {
  id: string;
  provider_id: string;
  transaction_id: string | null;
  action: string;
  request_payload: Record<string, unknown> | null;
  response_payload: Record<string, unknown> | null;
  status: string;
  error_message: string | null;
  external_reference: string | null;
  processing_time_ms: number | null;
  created_at: string;
}

const NETWORKS = [
  { value: "mtn", label: "MTN" },
  { value: "telecel", label: "Telecel" },
  { value: "at", label: "AirtelTigo" },
];

const AUTH_TYPES = [
  { value: "bearer", label: "Bearer Token", description: "Authorization: Bearer <token>" },
  { value: "header", label: "Custom Header", description: "X-API-Key: <token>" },
  { value: "query", label: "Query Parameter", description: "?api_key=<token>" },
  { value: "basic", label: "Basic Auth", description: "Authorization: Basic <base64>" },
  { value: "custom", label: "Custom", description: "Fully configurable auth" },
];

const REQUEST_METHODS = ["GET", "POST", "PUT", "PATCH"];

const DEFAULT_BODY_TEMPLATE = {
  phoneNumber: "{{phone_number}}",
  capacity: "{{size_gb}}",
};

async function encodeApiKeyForStorage(apiKey: string) {
  const apiKeyPrefix = apiKey.substring(0, 8) + "...";
  const encoder = new TextEncoder();
  const data = encoder.encode(apiKey);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  const apiKeyHash = hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
  const apiKeyEncrypted = btoa(apiKey);
  return { apiKeyPrefix, apiKeyHash, apiKeyEncrypted };
}

function isApiKeyConfigured(provider: Pick<ExternalAPIProvider, "api_key_prefix" | "api_key_hash">): boolean {
  if (!provider.api_key_prefix || !provider.api_key_hash) return false;
  if (provider.api_key_hash === "pending-configuration") return false;
  if (provider.api_key_prefix.toLowerCase().includes("pending")) return false;
  return true;
}

const PROVIDER_SELECT = `
  id, name, slug, description, api_url, api_key_prefix, api_key_hash,
  status_check_url, is_active, cron_enabled, cron_interval_seconds,
  last_run_at, last_run_status, last_run_message, network_filter,
  min_capacity, max_capacity, orders_processed, orders_failed,
  created_at, updated_at, auth_type, auth_header_name, auth_value_prefix,
  request_method, request_headers, request_body_template,
  response_success_path, response_success_value, response_reference_path,
  response_message_path, response_error_path, status_check_method,
  status_check_auth_in_query, status_check_body_template,
  status_response_status_path, status_response_completed_values,
  status_response_failed_values, status_response_is_completed_path, custom_handler
`;

function getApiKeyMismatchWarning(slug: string, apiKeyPrefix: string): string | null {
  if (!apiKeyPrefix || apiKeyPrefix === "pending-configuration") return null;
  const prefix = apiKeyPrefix.replace(/…|\.\.\./g, "").toLowerCase();

  if (slug === "kuntanii" && prefix.startsWith("dk_")) {
    return "This key looks like Dakazina (dk_). Kuntanii needs a kt_live_ key from kuntanii.com.";
  }
  if (slug === "dakazina-mtn" && prefix.startsWith("kt_")) {
    return "This key looks like Kuntanii (kt_live_). Dakazina needs a dk_ key.";
  }
  if (slug === "kuntanii" && prefix && !prefix.startsWith("kt_")) {
    return "Kuntanii API keys usually start with kt_live_.";
  }
  if (slug === "dakazina-mtn" && prefix && !prefix.startsWith("dk_")) {
    return "Dakazina API keys usually start with dk_.";
  }
  return null;
}

function formatLogPayload(payload: unknown): string {
  if (payload == null) return "No data";
  if (typeof payload === "string") {
    try {
      return JSON.stringify(JSON.parse(payload), null, 2);
    } catch {
      return payload;
    }
  }
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return String(payload);
  }
}

export default function ExternalAPIManagement() {
  const { user } = useAuth();
  const isMobile = useIsMobile();
  const queryClient = useQueryClient();
  const [isAddDialogOpen, setIsAddDialogOpen] = useState(false);
  const [showApiKey, setShowApiKey] = useState(false);
  const [showConfigApiKey, setShowConfigApiKey] = useState(false);
  const [selectedProvider, setSelectedProvider] = useState<ExternalAPIProvider | null>(null);
  const [isLogsDialogOpen, setIsLogsDialogOpen] = useState(false);
  const [previewLog, setPreviewLog] = useState<ExternalAPILog | null>(null);
  const [isConfigDialogOpen, setIsConfigDialogOpen] = useState(false);
  const [activeConfigTab, setActiveConfigTab] = useState("request");
  const [search, setSearch] = useState("");
  const [expandedProviderId, setExpandedProviderId] = useState<string>("");

  // Form state for new provider
  const [newProvider, setNewProvider] = useState({
    name: "",
    slug: "",
    description: "",
    api_url: "",
    api_key: "",
    status_check_url: "",
    network_filter: [] as string[],
    min_capacity: 1,
    max_capacity: 40,
    cron_interval_seconds: 60,
    // Advanced config
    auth_type: "bearer",
    auth_header_name: "Authorization",
    auth_value_prefix: "Bearer ",
    request_method: "POST",
    request_body_template: JSON.stringify(DEFAULT_BODY_TEMPLATE, null, 2),
    response_success_path: "success",
    response_success_value: "true",
    response_reference_path: "data.purchaseId",
    response_message_path: "data.message",
    response_error_path: "message",
    status_check_method: "GET",
    status_check_auth_in_query: true,
    status_response_status_path: "order.status",
    status_response_completed_values: "delivered,completed",
    status_response_failed_values: "failed,cancelled",
    status_response_is_completed_path: "order.is_completed",
  });

  // Config form state for editing existing provider
  const [configForm, setConfigForm] = useState({
    // General settings
    min_capacity: 1,
    max_capacity: 40,
    network_filter: [] as string[],
    cron_interval_seconds: 60,
    api_url: "",
    status_check_url: "",
    api_key: "",
    // Request config
    auth_type: "bearer",
    auth_header_name: "Authorization",
    auth_value_prefix: "Bearer ",
    request_method: "POST",
    request_body_template: JSON.stringify(DEFAULT_BODY_TEMPLATE, null, 2),
    response_success_path: "success",
    response_success_value: "true",
    response_reference_path: "data.purchaseId",
    response_message_path: "data.message",
    response_error_path: "message",
    status_check_method: "GET",
    status_check_auth_in_query: true,
    status_check_body_template: "",
    status_response_status_path: "order.status",
    status_response_completed_values: "delivered,completed",
    status_response_failed_values: "failed,cancelled",
    status_response_is_completed_path: "order.is_completed",
  });

  // Fetch providers
  const { data: providers = [], isLoading: isLoadingProviders, refetch, isFetching } = useQuery({
    queryKey: ["external-api-providers"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("external_api_providers")
        .select(PROVIDER_SELECT)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as ExternalAPIProvider[];
    },
  });

  // Fetch logs for selected provider
  const { data: logs = [], isLoading: isLoadingLogs } = useQuery({
    queryKey: ["external-api-logs", selectedProvider?.id],
    queryFn: async () => {
      if (!selectedProvider) return [];
      const { data, error } = await supabase
        .from("external_api_logs")
        .select("*")
        .eq("provider_id", selectedProvider.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as ExternalAPILog[];
    },
    enabled: !!selectedProvider && isLogsDialogOpen,
  });

  // Add provider mutation
  const addProviderMutation = useMutation({
    mutationFn: async () => {
      const { apiKeyPrefix, apiKeyHash, apiKeyEncrypted } = await encodeApiKeyForStorage(newProvider.api_key);

      // Parse the body template
      let parsedBodyTemplate: object;
      try {
        parsedBodyTemplate = JSON.parse(newProvider.request_body_template);
      } catch {
        parsedBodyTemplate = DEFAULT_BODY_TEMPLATE;
      }

      const insertData = {
        name: newProvider.name,
        slug: newProvider.slug.toLowerCase().replace(/\s+/g, "-"),
        description: newProvider.description || null,
        api_url: newProvider.api_url,
        api_key_hash: apiKeyHash,
        api_key_prefix: apiKeyPrefix,
        api_key_encrypted: apiKeyEncrypted,
        status_check_url: newProvider.status_check_url || null,
        network_filter: newProvider.network_filter.length > 0 ? newProvider.network_filter : null,
        min_capacity: newProvider.min_capacity,
        max_capacity: newProvider.max_capacity,
        cron_interval_seconds: newProvider.cron_interval_seconds,
        created_by: user?.id,
        // Advanced config
        auth_type: newProvider.auth_type,
        auth_header_name: newProvider.auth_header_name,
        auth_value_prefix: newProvider.auth_value_prefix,
        request_method: newProvider.request_method,
        request_body_template: parsedBodyTemplate,
        request_headers: { "Content-Type": "application/json", "Accept": "application/json" },
        response_success_path: newProvider.response_success_path,
        response_success_value: newProvider.response_success_value,
        response_reference_path: newProvider.response_reference_path,
        response_message_path: newProvider.response_message_path,
        response_error_path: newProvider.response_error_path,
        status_check_method: newProvider.status_check_method,
        status_check_auth_in_query: newProvider.status_check_auth_in_query,
        status_response_status_path: newProvider.status_response_status_path,
        status_response_completed_values: newProvider.status_response_completed_values.split(",").map(s => s.trim()),
        status_response_failed_values: newProvider.status_response_failed_values.split(",").map(s => s.trim()),
        status_response_is_completed_path: newProvider.status_response_is_completed_path,
      };

      const { error } = await supabase.from("external_api_providers").insert(insertData as any);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["external-api-providers"] });
      setIsAddDialogOpen(false);
      resetForm();
      toast({ title: "API Provider added successfully" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to add provider", description: error.message, variant: "destructive" });
    },
  });

  // Update provider config mutation
  const updateConfigMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProvider) return { savedKeyPrefix: null as string | null };

      let parsedBodyTemplate: object;
      try {
        parsedBodyTemplate = JSON.parse(configForm.request_body_template);
      } catch {
        parsedBodyTemplate = DEFAULT_BODY_TEMPLATE;
      }

      let parsedStatusCheckBodyTemplate: object | null = null;
      if (configForm.status_check_body_template) {
        try {
          parsedStatusCheckBodyTemplate = JSON.parse(configForm.status_check_body_template);
        } catch {
          parsedStatusCheckBodyTemplate = null;
        }
      }

      const updateData: Record<string, unknown> = {
        // General settings
        min_capacity: configForm.min_capacity,
        max_capacity: configForm.max_capacity,
        network_filter: configForm.network_filter.length > 0 ? configForm.network_filter : null,
        cron_interval_seconds: configForm.cron_interval_seconds,
        api_url: configForm.api_url,
        status_check_url: configForm.status_check_url || null,
        // Request config
        auth_type: configForm.auth_type,
        auth_header_name: configForm.auth_header_name,
        auth_value_prefix: configForm.auth_value_prefix,
        request_method: configForm.request_method,
        request_body_template: parsedBodyTemplate,
        response_success_path: configForm.response_success_path,
        response_success_value: configForm.response_success_value,
        response_reference_path: configForm.response_reference_path,
        response_message_path: configForm.response_message_path,
        response_error_path: configForm.response_error_path,
        status_check_method: configForm.status_check_method,
        status_check_auth_in_query: configForm.status_check_auth_in_query,
        status_check_body_template: parsedStatusCheckBodyTemplate,
        status_response_status_path: configForm.status_response_status_path,
        status_response_completed_values: configForm.status_response_completed_values.split(",").map(s => s.trim()),
        status_response_failed_values: configForm.status_response_failed_values.split(",").map(s => s.trim()),
        status_response_is_completed_path: configForm.status_response_is_completed_path,
        updated_at: new Date().toISOString(),
      };

      let savedKeyPrefix: string | null = null;

      if (configForm.api_key.trim()) {
        const { data: keyResult, error: keyError } = await supabase.rpc("set_external_api_provider_key", {
          p_provider_id: selectedProvider.id,
          p_api_key: configForm.api_key.trim(),
        });
        if (keyError) throw keyError;
        const saved = keyResult as { success?: boolean; api_key_prefix?: string } | null;
        if (!saved?.success) {
          throw new Error("API key was not saved. Ensure you are logged in as super admin.");
        }
        savedKeyPrefix = saved.api_key_prefix ?? null;
      }

      const { data: updated, error } = await supabase
        .from("external_api_providers")
        .update(updateData as any)
        .eq("id", selectedProvider.id)
        .select("id, api_key_prefix, api_key_hash")
        .maybeSingle();
      if (error) throw error;
      if (!updated) {
        throw new Error("Configuration was not saved. You may not have permission to update this provider.");
      }

      return { savedKeyPrefix };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ["external-api-providers"] });
      setIsConfigDialogOpen(false);
      setConfigForm((prev) => ({ ...prev, api_key: "" }));
      toast({
        title: "Configuration updated successfully",
        description: result?.savedKeyPrefix
          ? `API key saved (${result.savedKeyPrefix}). The full key is never shown again for security.`
          : undefined,
      });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to update configuration", description: error.message, variant: "destructive" });
    },
  });

  // Open config dialog with provider data
  const openConfigDialog = (provider: ExternalAPIProvider) => {
    setSelectedProvider(provider);
    setConfigForm({
      // General settings
      min_capacity: provider.min_capacity || 1,
      max_capacity: provider.max_capacity || 40,
      network_filter: provider.network_filter || [],
      cron_interval_seconds: provider.cron_interval_seconds || 60,
      api_url: provider.api_url || "",
      status_check_url: provider.status_check_url || "",
      api_key: "",
      // Request config
      auth_type: provider.auth_type || "bearer",
      auth_header_name: provider.auth_header_name || "Authorization",
      auth_value_prefix: provider.auth_value_prefix || "Bearer ",
      request_method: provider.request_method || "POST",
      request_body_template: JSON.stringify(provider.request_body_template || DEFAULT_BODY_TEMPLATE, null, 2),
      response_success_path: provider.response_success_path || "success",
      response_success_value: provider.response_success_value || "true",
      response_reference_path: provider.response_reference_path || "data.purchaseId",
      response_message_path: provider.response_message_path || "data.message",
      response_error_path: provider.response_error_path || "message",
      status_check_method: provider.status_check_method || "GET",
      status_check_auth_in_query: provider.status_check_auth_in_query ?? true,
      status_check_body_template: provider.status_check_body_template ? JSON.stringify(provider.status_check_body_template, null, 2) : "",
      status_response_status_path: provider.status_response_status_path || "order.status",
      status_response_completed_values: (provider.status_response_completed_values || ["delivered", "completed"]).join(","),
      status_response_failed_values: (provider.status_response_failed_values || ["failed", "cancelled"]).join(","),
      status_response_is_completed_path: provider.status_response_is_completed_path || "order.is_completed",
    });
    setIsConfigDialogOpen(true);
  };

  // Toggle provider active status
  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) => {
      const { error } = await supabase
        .from("external_api_providers")
        .update({ is_active, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["external-api-providers"] });
      toast({ title: "Provider status updated" });
    },
  });

  // Toggle cron status
  const toggleCronMutation = useMutation({
    mutationFn: async ({ id, cron_enabled }: { id: string; cron_enabled: boolean }) => {
      const { error } = await supabase
        .from("external_api_providers")
        .update({ cron_enabled, updated_at: new Date().toISOString() })
        .eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["external-api-providers"] });
      toast({ title: "Cron status updated" });
    },
  });

  // Trigger manual run
  const triggerRunMutation = useMutation({
    mutationFn: async (providerId: string) => {
      const response = await supabase.functions.invoke("process-external-orders", {
        body: { provider_id: providerId, manual: true },
      });
      if (response.error) throw response.error;
      return response.data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ["external-api-providers"] });
      toast({ 
        title: "Manual run completed", 
        description: `Processed ${data?.processed || 0} orders` 
      });
    },
    onError: (error: Error) => {
      toast({ title: "Run failed", description: error.message, variant: "destructive" });
    },
  });

  // Delete provider
  const deleteProviderMutation = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("external_api_providers").delete().eq("id", id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["external-api-providers"] });
      toast({ title: "Provider deleted" });
    },
  });

  // Delete all logs for a provider
  const deleteLogsMutation = useMutation({
    mutationFn: async (providerId: string) => {
      const { error, count } = await supabase
        .from("external_api_logs")
        .delete()
        .eq("provider_id", providerId);
      if (error) throw error;
      return count;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["external-api-logs", selectedProvider?.id] });
      toast({ title: "Logs deleted", description: "All logs for this provider have been permanently deleted" });
    },
    onError: (error: Error) => {
      toast({ title: "Failed to delete logs", description: error.message, variant: "destructive" });
    },
  });

  const resetForm = () => {
    setNewProvider({
      name: "",
      slug: "",
      description: "",
      api_url: "",
      api_key: "",
      status_check_url: "",
      network_filter: [],
      min_capacity: 1,
      max_capacity: 40,
      cron_interval_seconds: 60,
      auth_type: "bearer",
      auth_header_name: "Authorization",
      auth_value_prefix: "Bearer ",
      request_method: "POST",
      request_body_template: JSON.stringify(DEFAULT_BODY_TEMPLATE, null, 2),
      response_success_path: "success",
      response_success_value: "true",
      response_reference_path: "data.purchaseId",
      response_message_path: "data.message",
      response_error_path: "message",
      status_check_method: "GET",
      status_check_auth_in_query: true,
      status_response_status_path: "order.status",
      status_response_completed_values: "delivered,completed",
      status_response_failed_values: "failed,cancelled",
      status_response_is_completed_path: "order.is_completed",
    });
  };

  const getStatusBadge = (status: string | null) => {
    switch (status) {
      case "success":
        return (
          <span className="orders-status-badge orders-badge--completed">
            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            Success
          </span>
        );
      case "failed":
        return (
          <span className="orders-status-badge orders-badge--failed">
            <XCircle className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            Failed
          </span>
        );
      case "pending":
        return (
          <span className="orders-status-badge orders-badge--pending">
            <Clock className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            Pending
          </span>
        );
      default:
        return (
          <span className="orders-status-badge orders-badge--muted">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
            Never run
          </span>
        );
    }
  };

  const getLogStatusBadge = (status: string) => {
    switch (status) {
      case "success":
        return <Badge className="bg-green-500/20 text-green-500 border-green-500/30"><CheckCircle2 className="h-3 w-3 mr-1" />Success</Badge>;
      case "failed":
        return <Badge variant="destructive"><XCircle className="h-3 w-3 mr-1" />Failed</Badge>;
      case "pending":
        return <Badge variant="secondary"><Clock className="h-3 w-3 mr-1" />Pending</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const stats = useMemo(() => {
    const active = providers.filter((p) => p.is_active).length;
    const cronRunning = providers.filter((p) => p.cron_enabled && p.is_active).length;
    const totalProcessed = providers.reduce((sum, p) => sum + p.orders_processed, 0);
    const totalFailed = providers.reduce((sum, p) => sum + p.orders_failed, 0);
    return { total: providers.length, active, cronRunning, totalProcessed, totalFailed };
  }, [providers]);

  const filteredProviders = useMemo(() => {
    if (!search.trim()) return providers;
    const q = search.toLowerCase();
    return providers.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q),
    );
  }, [providers, search]);

  const statCards = [
    {
      label: "Total Providers",
      value: String(stats.total),
      meta: `${stats.active} active now`,
      icon: Server,
      cardClass: "border-[#f97316]/20 from-[#eef0ff] to-white",
      accentClass: "bg-[#f97316]",
      chip: "All",
    },
    {
      label: "Active APIs",
      value: String(stats.active),
      meta: "Accepting orders",
      icon: Activity,
      cardClass: "border-emerald-200 from-emerald-50 to-white",
      accentClass: "bg-emerald-500",
      chip: "Live",
    },
    {
      label: "Cron Running",
      value: String(stats.cronRunning),
      meta: "Scheduled processors",
      icon: Zap,
      cardClass: "border-sky-200 from-sky-50 to-white",
      accentClass: "bg-sky-500",
      chip: "Jobs",
    },
    {
      label: "Total Processed",
      value: stats.totalProcessed.toLocaleString(),
      meta: `${stats.totalFailed.toLocaleString()} failed`,
      icon: CheckCircle2,
      cardClass: "border-violet-200 from-violet-50 to-white",
      accentClass: "bg-violet-500",
      chip: "Orders",
    },
  ];

  // Subscribe to realtime updates
  useEffect(() => {
    const channel = supabase
      .channel("external-api-providers-changes")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "external_api_providers" },
        () => {
          queryClient.invalidateQueries({ queryKey: ["external-api-providers"] });
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [queryClient]);

  return (
    <div className="orders-sneat-page wallet-topups-page external-api-page pb-20 md:pb-8">
      <div className="orders-heading">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full border border-[#f97316]/20 bg-[#f97316]/10 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-[#f97316]">
            <Code2 className="h-3.5 w-3.5" />
            External APIs
          </div>
          <p className="text-sm text-[#697a8d] mt-2">
            Manage external order processing APIs with cron jobs and monitor delivery status.
          </p>
        </div>
        <div className="orders-heading-actions flex-wrap w-full sm:w-auto">
          <Button
            className="h-10 flex-1 sm:flex-none rounded-lg bg-[#f97316] hover:bg-[#ea580c] text-white"
            onClick={() => setIsAddDialogOpen(true)}
          >
            <Plus className="h-4 w-4 mr-2" />
            Add API Provider
          </Button>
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

      <div className="wallet-history-card">
        <div className="flex flex-col gap-1 border-b border-[#e6e9ef] px-4 py-4 sm:px-6">
          <h3 className="text-base font-extrabold text-[#233446]">API Providers</h3>
          <p className="text-sm text-[#697a8d]">Configure and manage external order processing APIs.</p>
        </div>

        <div className="wallet-topups-toolbar">
          <div className="wallet-topups-search">
            <Search />
            <input
              type="search"
              placeholder="Search providers..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
          {search.trim() && (
            <button type="button" className="wallet-topups-filter-btn" onClick={() => setSearch("")}>
              Clear
            </button>
          )}
        </div>

        <div className="external-api-provider-list">
          {isLoadingProviders ? (
            <div className="space-y-4 p-4 sm:p-6">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="rounded-xl border border-[#e6e9ef] p-4 space-y-3">
                  <Skeleton className="h-5 w-48" />
                  <Skeleton className="h-4 w-full" />
                  <Skeleton className="h-4 w-2/3" />
                </div>
              ))}
            </div>
          ) : filteredProviders.length === 0 ? (
            <div className="py-16 text-center px-4">
              <div className="mx-auto flex max-w-sm flex-col items-center gap-3 text-[#697a8d]">
                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#f97316]/10 text-[#f97316]">
                  <Server className="h-7 w-7 opacity-80" />
                </div>
                <div>
                  <p className="font-extrabold text-[#233446]">
                    {search.trim() ? "No providers match your search" : "No API providers yet"}
                  </p>
                  <p className="mt-1 text-sm">
                    {search.trim()
                      ? "Try a different name or clear the search."
                      : "Add your first external API provider to start processing orders."}
                  </p>
                </div>
                {!search.trim() && (
                  <Button
                    className="mt-1 rounded-lg bg-[#f97316] hover:bg-[#ea580c]"
                    onClick={() => setIsAddDialogOpen(true)}
                  >
                    <Plus className="h-4 w-4 mr-2" />
                    Add Provider
                  </Button>
                )}
              </div>
            </div>
          ) : (
            <Accordion
              type="single"
              collapsible
              value={expandedProviderId}
              onValueChange={setExpandedProviderId}
              className="external-api-accordion"
            >
              {filteredProviders.map((provider) => {
                const keyWarning = getApiKeyMismatchWarning(provider.slug, provider.api_key_prefix);
                return (
                <AccordionItem
                  key={provider.id}
                  value={provider.id}
                  className={cn(
                    "external-api-accordion-item",
                    provider.is_active ? "is-active" : "is-inactive",
                  )}
                >
                  <AccordionTrigger className="external-api-accordion-trigger hover:no-underline">
                    <div className="external-api-accordion-trigger-main">
                      <div
                        className={cn(
                          "external-api-provider-icon",
                          provider.is_active ? "is-live" : "is-off",
                        )}
                      >
                        <Server className="h-5 w-5" aria-hidden />
                      </div>
                      <div className="min-w-0 flex-1 text-left">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="external-api-provider-name">{provider.name}</span>
                          {provider.is_active ? (
                            <span className="orders-status-badge orders-badge--completed">
                              <CheckCircle2 className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
                              Active
                            </span>
                          ) : (
                            <span className="orders-status-badge orders-badge--muted">
                              <Pause className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
                              Inactive
                            </span>
                          )}
                          {provider.cron_enabled && provider.is_active && (
                            <span className="orders-status-badge orders-badge--pending">
                              <Zap className="h-3.5 w-3.5 shrink-0 opacity-80" aria-hidden />
                              Cron
                            </span>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2">
                          <span className="external-api-provider-slug">{provider.slug}</span>
                          <span className="external-api-accordion-summary">
                            {provider.orders_processed.toLocaleString()} processed ·{" "}
                            {provider.orders_failed.toLocaleString()} failed
                          </span>
                        </div>
                      </div>
                    </div>
                  </AccordionTrigger>

                  <AccordionContent className="external-api-accordion-content">
                    {keyWarning && (
                      <div className="purchase-confirm-alert purchase-confirm-alert--warning mb-4">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden />
                        <p>{keyWarning}</p>
                      </div>
                    )}

                    {provider.description && (
                      <p className="external-api-provider-desc">{provider.description}</p>
                    )}

                    <div className="external-api-provider-meta-grid">
                    <div className="external-api-provider-meta-item">
                      <span>API Key</span>
                      <strong className={cn("font-mono", !isApiKeyConfigured(provider) && "text-amber-600")}>
                        {isApiKeyConfigured(provider) ? provider.api_key_prefix : "Not configured"}
                      </strong>
                    </div>
                      <div className="external-api-provider-meta-item">
                        <span>Capacity</span>
                        <strong>
                          {provider.min_capacity}-{provider.max_capacity}GB
                        </strong>
                      </div>
                      <div className="external-api-provider-meta-item">
                        <span>Interval</span>
                        <strong>{provider.cron_interval_seconds}s</strong>
                      </div>
                      {provider.network_filter && provider.network_filter.length > 0 && (
                        <div className="external-api-provider-meta-item">
                          <span>Networks</span>
                          <strong>{provider.network_filter.map((n) => n.toUpperCase()).join(", ")}</strong>
                        </div>
                      )}
                    </div>

                    <div className="external-api-provider-stats">
                      <div className="external-api-provider-stat is-success">
                        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                        <span>{provider.orders_processed.toLocaleString()} processed</span>
                      </div>
                      <div className="external-api-provider-stat is-failed">
                        <XCircle className="h-4 w-4 shrink-0" aria-hidden />
                        <span>{provider.orders_failed.toLocaleString()} failed</span>
                      </div>
                      <div className="external-api-provider-stat is-run">
                        {provider.last_run_at ? (
                          <>
                            <Clock className="h-4 w-4 shrink-0" aria-hidden />
                            <span>
                              {formatDistanceToNow(new Date(provider.last_run_at), { addSuffix: true })}
                            </span>
                          </>
                        ) : (
                          getStatusBadge(provider.last_run_status)
                        )}
                      </div>
                    </div>

                    <div className="external-api-provider-footer">
                      <div className="external-api-provider-toggles">
                        <div className="external-api-provider-toggle">
                          <Label htmlFor={`active-${provider.id}`}>Active</Label>
                          <Switch
                            id={`active-${provider.id}`}
                            checked={provider.is_active}
                            onCheckedChange={(checked) =>
                              toggleActiveMutation.mutate({ id: provider.id, is_active: checked })
                            }
                          />
                        </div>
                        <div className="external-api-provider-toggle">
                          <Label htmlFor={`cron-${provider.id}`}>Cron</Label>
                          <Switch
                            id={`cron-${provider.id}`}
                            checked={provider.cron_enabled}
                            disabled={!provider.is_active}
                            onCheckedChange={(checked) =>
                              toggleCronMutation.mutate({ id: provider.id, cron_enabled: checked })
                            }
                          />
                        </div>
                      </div>

                      <div className="external-api-provider-buttons">
                        <Button
                          size="sm"
                          variant="outline"
                          className="external-api-action-btn"
                          onClick={() => triggerRunMutation.mutate(provider.id)}
                          disabled={!provider.is_active || triggerRunMutation.isPending}
                        >
                          {triggerRunMutation.isPending ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Play className="h-4 w-4" />
                          )}
                          <span>Run Now</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="external-api-action-btn"
                          onClick={() => {
                            setSelectedProvider(provider);
                            setIsLogsDialogOpen(true);
                          }}
                        >
                          <Activity className="h-4 w-4" />
                          <span>Logs</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          className="external-api-action-btn"
                          onClick={() => openConfigDialog(provider)}
                        >
                          <Settings className="h-4 w-4" />
                          <span>Config</span>
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className="external-api-action-btn is-danger"
                          onClick={() => {
                            if (confirm("Are you sure you want to delete this provider?")) {
                              deleteProviderMutation.mutate(provider.id);
                            }
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                          <span>Delete</span>
                        </Button>
                      </div>
                    </div>
                  </AccordionContent>
                </AccordionItem>
                );
              })}
            </Accordion>
          )}
        </div>
      </div>

      <Dialog open={isAddDialogOpen} onOpenChange={setIsAddDialogOpen}>
        <DialogContent className="max-w-2xl w-[calc(100vw-1.5rem)] sm:w-full max-h-[90vh] overflow-y-auto">
          <DialogHeader>
              <DialogTitle>Add External API Provider</DialogTitle>
              <DialogDescription>
                Configure a new external API for order processing
              </DialogDescription>
            </DialogHeader>
            <div className="grid gap-4 py-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="name">Provider Name</Label>
                  <Input
                    id="name"
                    placeholder="Databundles Hub"
                    value={newProvider.name}
                    onChange={(e) => setNewProvider({ ...newProvider, name: e.target.value, slug: e.target.value.toLowerCase().replace(/\s+/g, "-") })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="slug">Slug</Label>
                  <Input
                    id="slug"
                    placeholder="databundles-hub"
                    value={newProvider.slug}
                    onChange={(e) => setNewProvider({ ...newProvider, slug: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="description">Description</Label>
                <Textarea
                  id="description"
                  placeholder="API for MTN data bundles..."
                  value={newProvider.description}
                  onChange={(e) => setNewProvider({ ...newProvider, description: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="api_url">API URL (Purchase Endpoint)</Label>
                <Input
                  id="api_url"
                  placeholder="https://data-bundle.com/api/developer/purchase.php"
                  value={newProvider.api_url}
                  onChange={(e) => setNewProvider({ ...newProvider, api_url: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="api_key">API Key</Label>
                <div className="relative">
                  <Input
                    id="api_key"
                    type={showApiKey ? "text" : "password"}
                    placeholder="Your API key"
                    value={newProvider.api_key}
                    onChange={(e) => setNewProvider({ ...newProvider, api_key: e.target.value })}
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-2 top-1/2 -translate-y-1/2"
                    onClick={() => setShowApiKey(!showApiKey)}
                  >
                    {showApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="status_check_url">Status Check URL (Optional)</Label>
                <Input
                  id="status_check_url"
                  placeholder="https://data-bundle.com/api/check_order_status.php"
                  value={newProvider.status_check_url}
                  onChange={(e) => setNewProvider({ ...newProvider, status_check_url: e.target.value })}
                />
              </div>
              <div className="space-y-2">
                <Label>Network Filter</Label>
                <div className="flex flex-wrap gap-2">
                  {NETWORKS.map((network) => (
                    <Button
                      key={network.value}
                      type="button"
                      variant={newProvider.network_filter.includes(network.value) ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        const isSelected = newProvider.network_filter.includes(network.value);
                        setNewProvider({
                          ...newProvider,
                          network_filter: isSelected
                            ? newProvider.network_filter.filter((n) => n !== network.value)
                            : [...newProvider.network_filter, network.value],
                        });
                      }}
                    >
                      {network.label}
                    </Button>
                  ))}
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="min_capacity">Min Capacity (GB)</Label>
                  <Input
                    id="min_capacity"
                    type="number"
                    min={1}
                    value={newProvider.min_capacity}
                    onChange={(e) => setNewProvider({ ...newProvider, min_capacity: parseInt(e.target.value) || 1 })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="max_capacity">Max Capacity (GB)</Label>
                  <Input
                    id="max_capacity"
                    type="number"
                    min={1}
                    value={newProvider.max_capacity}
                    onChange={(e) => setNewProvider({ ...newProvider, max_capacity: parseInt(e.target.value) || 40 })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="cron_interval">Cron Interval (sec)</Label>
                  <Select
                    value={String(newProvider.cron_interval_seconds)}
                    onValueChange={(v) => setNewProvider({ ...newProvider, cron_interval_seconds: parseInt(v) })}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="60">1 minute</SelectItem>
                      <SelectItem value="120">2 minutes</SelectItem>
                      <SelectItem value="300">5 minutes</SelectItem>
                      <SelectItem value="600">10 minutes</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setIsAddDialogOpen(false)}>
                Cancel
              </Button>
              <Button 
                onClick={() => addProviderMutation.mutate()}
                disabled={addProviderMutation.isPending || !newProvider.name || !newProvider.api_url || !newProvider.api_key}
              >
                {addProviderMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                Add Provider
              </Button>
            </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Logs Dialog */}
      <Dialog
        open={isLogsDialogOpen}
        onOpenChange={(open) => {
          setIsLogsDialogOpen(open);
          if (!open) setPreviewLog(null);
        }}
      >
        <DialogContent className="max-w-4xl w-[calc(100vw-1.5rem)] sm:w-full max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0">
                <DialogTitle className="text-left">API Logs - {selectedProvider?.name}</DialogTitle>
                <DialogDescription className="text-left">Recent processing logs and status checks</DialogDescription>
              </div>
              {logs.length > 0 && (
                <Button
                  variant="destructive"
                  size="sm"
                  className="w-full sm:w-auto shrink-0"
                  onClick={() => {
                    if (selectedProvider && confirm(`Are you sure you want to permanently delete all ${logs.length} logs for ${selectedProvider.name}? This cannot be undone.`)) {
                      deleteLogsMutation.mutate(selectedProvider.id);
                    }
                  }}
                  disabled={deleteLogsMutation.isPending}
                >
                  {deleteLogsMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-1" />
                  ) : (
                    <Trash2 className="h-4 w-4 mr-1" />
                  )}
                  Clear All Logs
                </Button>
              )}
            </div>
          </DialogHeader>
          <div className="mt-4">
            {isLoadingLogs ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : logs.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                No logs available yet
              </div>
            ) : isMobile ? (
              <div className="external-api-logs-mobile space-y-3">
                {logs.map((log) => (
                  <div key={log.id} className="external-api-log-card">
                    <div className="external-api-log-card-head">
                      <div>
                        <p className="external-api-log-time">
                          {format(new Date(log.created_at), "MMM dd, HH:mm:ss")}
                        </p>
                        <Badge variant="outline" className="mt-1">{log.action}</Badge>
                      </div>
                      {getLogStatusBadge(log.status)}
                    </div>
                    <div className="external-api-log-card-body">
                      <div className="external-api-log-row">
                        <span>Reference</span>
                        <strong className="font-mono text-xs break-all">{log.external_reference || "-"}</strong>
                      </div>
                      <div className="external-api-log-row">
                        <span>Duration</span>
                        <strong>{log.processing_time_ms ? `${log.processing_time_ms}ms` : "-"}</strong>
                      </div>
                      <div className="external-api-log-row">
                        <span>Message</span>
                        <strong className="text-muted-foreground">{log.error_message || "OK"}</strong>
                      </div>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full"
                      onClick={() => setPreviewLog(log)}
                    >
                      <Eye className="h-3.5 w-3.5 mr-1.5" />
                      Preview Response
                    </Button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="border rounded-lg overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Time</TableHead>
                      <TableHead>Action</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Duration</TableHead>
                      <TableHead>Response</TableHead>
                      <TableHead>Message</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {logs.map((log) => (
                      <TableRow key={log.id}>
                        <TableCell className="whitespace-nowrap text-sm">
                          {format(new Date(log.created_at), "MMM dd, HH:mm:ss")}
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">{log.action}</Badge>
                        </TableCell>
                        <TableCell>{getLogStatusBadge(log.status)}</TableCell>
                        <TableCell className="font-mono text-xs">
                          {log.external_reference || "-"}
                        </TableCell>
                        <TableCell>
                          {log.processing_time_ms ? `${log.processing_time_ms}ms` : "-"}
                        </TableCell>
                        <TableCell>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2"
                            onClick={() => setPreviewLog(log)}
                          >
                            <Eye className="h-3 w-3 mr-1" />
                            Preview
                          </Button>
                        </TableCell>
                        <TableCell className="max-w-[200px] truncate text-sm text-muted-foreground">
                          {log.error_message || "OK"}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={!!previewLog} onOpenChange={(open) => !open && setPreviewLog(null)}>
        <DialogContent className="max-w-2xl w-[calc(100vw-1.5rem)] sm:w-full max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Response Preview</DialogTitle>
            <DialogDescription>
              {previewLog?.action} - {previewLog && format(new Date(previewLog.created_at), "PPpp")}
            </DialogDescription>
          </DialogHeader>
          {previewLog && (
            <div className="space-y-4 mt-4">
              {previewLog.request_payload && (
                <div>
                  <Label className="text-muted-foreground text-sm">Request Payload</Label>
                  <pre className="mt-1 p-3 bg-muted rounded-lg text-xs font-mono overflow-x-auto max-h-[200px] overflow-y-auto">
                    {formatLogPayload(previewLog.request_payload)}
                  </pre>
                </div>
              )}
              <div>
                <Label className="text-muted-foreground text-sm">Response Payload</Label>
                <pre className="mt-1 p-3 bg-muted rounded-lg text-xs font-mono overflow-x-auto max-h-[300px] overflow-y-auto">
                  {formatLogPayload(previewLog.response_payload)}
                </pre>
              </div>
              {previewLog.error_message && (
                <div>
                  <Label className="text-destructive text-sm">Error Message</Label>
                  <p className="mt-1 p-3 bg-destructive/10 rounded-lg text-sm text-destructive">
                    {previewLog.error_message}
                  </p>
                </div>
              )}
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Configuration Dialog */}
      <Dialog open={isConfigDialogOpen} onOpenChange={setIsConfigDialogOpen}>
        <DialogContent className="max-w-3xl w-[calc(100vw-1.5rem)] sm:w-full max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>API Configuration - {selectedProvider?.name}</DialogTitle>
            <DialogDescription>Configure request/response mappings for this provider</DialogDescription>
          </DialogHeader>
          <Tabs value={activeConfigTab} onValueChange={setActiveConfigTab} className="mt-4">
            <TabsList className="grid w-full grid-cols-2 sm:grid-cols-4 h-auto gap-1">
              <TabsTrigger value="general" className="text-xs sm:text-sm">General</TabsTrigger>
              <TabsTrigger value="request" className="text-xs sm:text-sm">Request</TabsTrigger>
              <TabsTrigger value="response" className="text-xs sm:text-sm">Response</TabsTrigger>
              <TabsTrigger value="status" className="text-xs sm:text-sm">Status Check</TabsTrigger>
            </TabsList>
            <TabsContent value="general" className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Min Capacity (GB)</Label>
                  <Input
                    type="number"
                    min={1}
                    value={configForm.min_capacity}
                    onChange={(e) => setConfigForm({ ...configForm, min_capacity: parseInt(e.target.value) || 1 })}
                    placeholder="1"
                  />
                  <p className="text-xs text-muted-foreground">Minimum bundle size this API can handle</p>
                </div>
                <div className="space-y-2">
                  <Label>Max Capacity (GB)</Label>
                  <Input
                    type="number"
                    min={1}
                    value={configForm.max_capacity}
                    onChange={(e) => setConfigForm({ ...configForm, max_capacity: parseInt(e.target.value) || 100 })}
                    placeholder="100"
                  />
                  <p className="text-xs text-muted-foreground">Maximum bundle size this API can handle</p>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Network Filter</Label>
                <div className="flex flex-wrap gap-2">
                  {NETWORKS.map((network) => (
                    <Button
                      key={network.value}
                      type="button"
                      variant={configForm.network_filter.includes(network.value) ? "default" : "outline"}
                      size="sm"
                      onClick={() => {
                        const newFilter = configForm.network_filter.includes(network.value)
                          ? configForm.network_filter.filter(n => n !== network.value)
                          : [...configForm.network_filter, network.value];
                        setConfigForm({ ...configForm, network_filter: newFilter });
                      }}
                    >
                      {network.label}
                    </Button>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Select networks this API supports (empty = all networks)</p>
              </div>
              <div className="space-y-2">
                <Label>Cron Interval (seconds)</Label>
                <Input
                  type="number"
                  min={30}
                  value={configForm.cron_interval_seconds}
                  onChange={(e) => setConfigForm({ ...configForm, cron_interval_seconds: parseInt(e.target.value) || 60 })}
                  placeholder="60"
                />
                <p className="text-xs text-muted-foreground">How often to check for new orders (minimum 30 seconds)</p>
              </div>
              <div className="space-y-2">
                <Label>API URL</Label>
                <Input
                  value={configForm.api_url}
                  onChange={(e) => setConfigForm({ ...configForm, api_url: e.target.value })}
                  placeholder="https://api.example.com/orders"
                />
                <p className="text-xs text-muted-foreground">Endpoint for sending orders</p>
              </div>
              <div className="space-y-2">
                <Label>API Key</Label>
                {selectedProvider && isApiKeyConfigured(selectedProvider) ? (
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
                    <span className="font-semibold">Saved key:</span>{" "}
                    <span className="font-mono">{selectedProvider.api_key_prefix}</span>
                  </div>
                ) : (
                  <p className="text-xs text-amber-700 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2">
                    No API key saved yet. Paste your provider key below and save.
                  </p>
                )}
                <div className="relative">
                  <Input
                    type={showConfigApiKey ? "text" : "password"}
                    value={configForm.api_key}
                    onChange={(e) => setConfigForm({ ...configForm, api_key: e.target.value })}
                    placeholder="Paste API key to save or replace"
                    className="pr-10"
                    autoComplete="off"
                  />
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="absolute right-0 top-0 h-full px-3"
                    onClick={() => setShowConfigApiKey(!showConfigApiKey)}
                  >
                    {showConfigApiKey ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">
                  Leave blank to keep the existing saved key. The input clears after save — check the green saved key badge above.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Status Check URL</Label>
                <Input
                  value={configForm.status_check_url}
                  onChange={(e) => setConfigForm({ ...configForm, status_check_url: e.target.value })}
                  placeholder="https://api.example.com/status"
                />
                <p className="text-xs text-muted-foreground">
                  Endpoint for checking order status (leave empty for webhook-driven providers like Dakazina)
                </p>
                {selectedProvider?.slug === "dakazina-mtn" && (
                  <p className="text-xs text-muted-foreground rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
                    Dakazina webhook URL (set in Dakazina dashboard):{" "}
                    <span className="font-mono break-all">
                      {`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/dakazina-webhook`}
                    </span>
                  </p>
                )}
                {selectedProvider?.slug === "kuntanii" && (
                  <p className="text-xs text-muted-foreground rounded-md border border-amber-200 bg-amber-50 px-3 py-2">
                    Kuntanii webhook URL (optional — status polling also runs via cron):{" "}
                    <span className="font-mono break-all">
                      {`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/kuntanii-webhook`}
                    </span>
                  </p>
                )}
              </div>
            </TabsContent>
            <TabsContent value="request" className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Auth Type</Label>
                  <Select value={configForm.auth_type} onValueChange={(v) => setConfigForm({ ...configForm, auth_type: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {AUTH_TYPES.map((t) => (
                        <SelectItem key={t.value} value={t.value}>{t.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>HTTP Method</Label>
                  <Select value={configForm.request_method} onValueChange={(v) => setConfigForm({ ...configForm, request_method: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {REQUEST_METHODS.map((m) => (
                        <SelectItem key={m} value={m}>{m}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Auth Header Name</Label>
                  <Input value={configForm.auth_header_name} onChange={(e) => setConfigForm({ ...configForm, auth_header_name: e.target.value })} placeholder="Authorization" />
                </div>
                <div className="space-y-2">
                  <Label>Auth Value Prefix</Label>
                  <Input value={configForm.auth_value_prefix} onChange={(e) => setConfigForm({ ...configForm, auth_value_prefix: e.target.value })} placeholder="Bearer " />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Request Body Template (JSON)</Label>
                <Textarea className="font-mono text-sm h-32" value={configForm.request_body_template} onChange={(e) => setConfigForm({ ...configForm, request_body_template: e.target.value })} placeholder='{"phoneNumber": "{{phone_number}}", "capacity": "{{size_gb}}"}' />
                <p className="text-xs text-muted-foreground">Variables: {"{{phone_number}}, {{size_gb}}, {{size_mb}}, {{network}}, {{amount}}, {{order_id}}, {{api_key}}"}</p>
              </div>
            </TabsContent>
            <TabsContent value="response" className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Success Path</Label>
                  <Input value={configForm.response_success_path} onChange={(e) => setConfigForm({ ...configForm, response_success_path: e.target.value })} placeholder="success" />
                </div>
                <div className="space-y-2">
                  <Label>Success Value</Label>
                  <Input value={configForm.response_success_value} onChange={(e) => setConfigForm({ ...configForm, response_success_value: e.target.value })} placeholder="true" />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Reference ID Path</Label>
                  <Input value={configForm.response_reference_path} onChange={(e) => setConfigForm({ ...configForm, response_reference_path: e.target.value })} placeholder="data.purchaseId" />
                </div>
                <div className="space-y-2">
                  <Label>Message Path</Label>
                  <Input value={configForm.response_message_path} onChange={(e) => setConfigForm({ ...configForm, response_message_path: e.target.value })} placeholder="data.message" />
                </div>
              </div>
              <div className="space-y-2">
                <Label>Error Path</Label>
                <Input value={configForm.response_error_path} onChange={(e) => setConfigForm({ ...configForm, response_error_path: e.target.value })} placeholder="message" />
              </div>
            </TabsContent>
            <TabsContent value="status" className="space-y-4 mt-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Status Check Method</Label>
                  <Select value={configForm.status_check_method} onValueChange={(v) => setConfigForm({ ...configForm, status_check_method: v })}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="GET">GET</SelectItem>
                      <SelectItem value="POST">POST</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2 pt-6">
                  <Switch checked={configForm.status_check_auth_in_query} onCheckedChange={(c) => setConfigForm({ ...configForm, status_check_auth_in_query: c })} />
                  <Label>API Key in Query String</Label>
                </div>
              </div>
              {configForm.status_check_method === "POST" && (
                <div className="space-y-2">
                  <Label>Status Check Body Template (JSON)</Label>
                  <Textarea
                    className="font-mono text-sm h-24"
                    value={configForm.status_check_body_template}
                    onChange={(e) => setConfigForm({ ...configForm, status_check_body_template: e.target.value })}
                    placeholder='{"reference_id": "{{order_id}}", "agent_api": "{{api_key}}"}'
                  />
                  <p className="text-xs text-muted-foreground">Variables: {"{{order_id}}, {{external_reference}}, {{api_key}}"}</p>
                </div>
              )}
              <div className="space-y-2">
                <Label>Status Path</Label>
                <Input value={configForm.status_response_status_path} onChange={(e) => setConfigForm({ ...configForm, status_response_status_path: e.target.value })} placeholder="order.status" />
                <p className="text-xs text-muted-foreground">Path to the order status value in the response</p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Completed Values (comma-separated)</Label>
                  <Input value={configForm.status_response_completed_values} onChange={(e) => setConfigForm({ ...configForm, status_response_completed_values: e.target.value })} placeholder="delivered,completed,successful" />
                  <p className="text-xs text-muted-foreground">Status values that indicate success</p>
                </div>
                <div className="space-y-2">
                  <Label>Failed Values (comma-separated)</Label>
                  <Input value={configForm.status_response_failed_values} onChange={(e) => setConfigForm({ ...configForm, status_response_failed_values: e.target.value })} placeholder="failed,cancelled" />
                  <p className="text-xs text-muted-foreground">Status values that indicate failure</p>
                </div>
              </div>
            </TabsContent>
          </Tabs>
          <DialogFooter className="mt-4 flex-col-reverse gap-2 sm:flex-row">
            <Button variant="outline" className="w-full sm:w-auto" onClick={() => setIsConfigDialogOpen(false)}>Cancel</Button>
            <Button className="w-full sm:w-auto" onClick={() => updateConfigMutation.mutate()} disabled={updateConfigMutation.isPending}>
              {updateConfigMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Configuration
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
