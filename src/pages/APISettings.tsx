import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { ApiSettingsPanel, ApiSettingsShell } from "@/components/api-settings/ApiSettingsShell";
import { cn } from "@/lib/utils";
import {
  Loader2,
  Key,
  Copy,
  Plus,
  Trash2,
  Settings,
  BarChart3,
  Shield,
  Webhook,
  TestTube,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  BookOpen,
} from "lucide-react";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";

interface ApiKey {
  id: string;
  admin_id: string;
  api_key_prefix: string;
  name: string;
  is_active: boolean;
  last_used_at: string | null;
  created_at: string;
  allowed_ips: string[] | null;
  webhook_url: string | null;
  test_mode: boolean;
  request_count: number;
  last_error: string | null;
  last_error_at: string | null;
}

interface ApiUsageMetric {
  id: string;
  endpoint: string;
  method: string;
  status_code: number;
  response_time_ms: number;
  ip_address: string;
  created_at: string;
  error_message: string | null;
}

export default function APISettings() {
  const { user, role } = useAuth();
  const queryClient = useQueryClient();
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [createdKeyOpen, setCreatedKeyOpen] = useState(false);
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorVerifying, setTwoFactorVerifying] = useState(false);
  const [pendingAction, setPendingAction] = useState<null | (() => Promise<unknown>)>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<ApiKey | null>(null);
  const [allowedIPs, setAllowedIPs] = useState("");
  const [webhookUrl, setWebhookUrl] = useState("");
  const [testMode, setTestMode] = useState(false);
  const [activeTab, setActiveTab] = useState<"keys" | "analytics">("keys");

  const sneatInput =
    "h-10 rounded-lg border-[#e4e6eb] bg-white text-sm text-[#384152] placeholder:text-[#b0b8c4] focus-visible:ring-[#f97316]/30";
  const sneatLabel = "text-[11px] font-semibold uppercase tracking-wide text-[#8a94a6]";

  // Allow both admins and agents to use API features
  const canAccessApi = role === "admin" || role === "agent";

  const { data: apiKeys, isLoading } = useQuery({
    queryKey: ["api-keys", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_api_keys")
        .select("*")
        .eq("admin_id", user?.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data as ApiKey[];
    },
    enabled: !!user?.id && canAccessApi,
  });

  const { data: usageMetrics } = useQuery({
    queryKey: ["api-usage", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("api_usage_metrics")
        .select("*")
        .eq("admin_id", user?.id)
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data as ApiUsageMetric[];
    },
    enabled: !!user?.id && canAccessApi,
  });

  const runWithTwoFactor = (action: () => Promise<unknown>) => {
    setPendingAction(() => action);
    setTwoFactorOpen(true);
  };

  const verifyTwoFactor = async () => {
    if (!twoFactorCode.trim()) return;
    setTwoFactorVerifying(true);
    try {
      const { data, error } = await supabase.functions.invoke("verify-2fa", {
        body: { code: twoFactorCode.trim() },
      });
      if (error || !data?.success) throw new Error(data?.error || "Invalid code");
      setTwoFactorOpen(false);
      setTwoFactorCode("");
      if (pendingAction) {
        await pendingAction();
        setPendingAction(null);
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to verify 2FA";
      toast({ title: "2FA Verification Failed", description: message, variant: "destructive" });
    } finally {
      setTwoFactorVerifying(false);
    }
  };

  const generateKeyMutation = useMutation({
    mutationFn: async (name: string) => {
      const { data, error } = await supabase.rpc("create_admin_api_key", {
        _admin_id: user?.id,
        _name: name || "Default API Key",
      });
      if (error) throw error;
      return data as { api_key: string };
    },
    onSuccess: (data) => {
      toast({ title: "API Key Created", description: "Your new API key is ready to use" });
      queryClient.invalidateQueries({ queryKey: ["api-keys"] });
      setNewKeyName("");
      setCreatedKey(data.api_key);
      setCreatedKeyOpen(true);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deleteKeyMutation = useMutation({
    mutationFn: async (keyId: string) => {
      const { error } = await supabase.rpc("revoke_admin_api_key", { _key_id: keyId });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "API Key Deleted" });
      queryClient.invalidateQueries({ queryKey: ["api-keys", user?.id] });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const updateSettingsMutation = useMutation({
    mutationFn: async ({ keyId, ips, webhook, testModeEnabled }: { 
      keyId: string; 
      ips: string[]; 
      webhook: string; 
      testModeEnabled: boolean;
    }) => {
      const { error } = await supabase.rpc("update_admin_api_key_settings", {
        p_key_id: keyId,
        p_allowed_ips: ips.length > 0 ? ips : null,
        p_webhook_url: webhook || null,
        p_test_mode: testModeEnabled,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Settings Updated" });
      queryClient.invalidateQueries({ queryKey: ["api-keys"] });
      setSettingsOpen(false);
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copied!", description: "Copied to clipboard" });
  };

  const openSettings = (key: ApiKey) => {
    setSelectedKey(key);
    setAllowedIPs(key.allowed_ips?.join("\n") || "");
    setWebhookUrl(key.webhook_url || "");
    setTestMode(key.test_mode);
    setSettingsOpen(true);
  };

  const handleSaveSettings = () => {
    if (!selectedKey) return;
    const ips = allowedIPs.split("\n").map(ip => ip.trim()).filter(Boolean);
    updateSettingsMutation.mutate({
      keyId: selectedKey.id,
      ips,
      webhook: webhookUrl.trim(),
      testModeEnabled: testMode,
    });
  };

  if (!canAccessApi) {
    return (
      <div className="flex min-h-[40vh] items-center justify-center rounded-xl border border-[#e4e6eb] bg-white p-8">
        <p className="text-sm text-[#697a8d]">This feature is only available for merchants and agents.</p>
      </div>
    );
  }

  const totalRequests = apiKeys?.reduce((sum, key) => sum + (key.request_count || 0), 0) || 0;
  const successRate = usageMetrics?.length
    ? Math.round((usageMetrics.filter((m) => m.status_code < 400).length / usageMetrics.length) * 100)
    : 0;
  const avgResponseTime = usageMetrics?.length
    ? Math.round(usageMetrics.reduce((sum, m) => sum + (m.response_time_ms || 0), 0) / usageMetrics.length)
    : 0;

  const keyPrefix = apiKeys?.[0]?.api_key_prefix?.replace(/_+$/, "") || (role === "agent" ? "agk" : "adk");

  const handleGenerate = async () => {
    try {
      await generateKeyMutation.mutateAsync(newKeyName);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to create API key";
      if (message.includes("2FA verification required")) {
        runWithTwoFactor(() => generateKeyMutation.mutateAsync(newKeyName));
        return;
      }
      toast({ title: "Error", description: message, variant: "destructive" });
    }
  };

  const handleDelete = async (keyId: string) => {
    try {
      await deleteKeyMutation.mutateAsync(keyId);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to delete API key";
      if (message.includes("2FA verification required")) {
        runWithTwoFactor(() => deleteKeyMutation.mutateAsync(keyId));
        return;
      }
      toast({ title: "Error", description: message, variant: "destructive" });
    }
  };

  return (
    <ApiSettingsShell
      title="API Settings"
      description="Create and manage API keys, restrict access, configure webhooks, and monitor request activity."
      keyPrefix={`${keyPrefix}_`}
      stats={[
        { label: "API keys", value: String(apiKeys?.length || 0) },
        { label: "Total requests", value: totalRequests.toLocaleString() },
        { label: "Avg response", value: `${avgResponseTime}ms` },
        { label: "Success rate", value: `${successRate}%` },
      ]}
      tabs={[
        { id: "keys", label: "API Keys", icon: <Key className="h-4 w-4" /> },
        { id: "analytics", label: "Analytics", icon: <BarChart3 className="h-4 w-4" /> },
      ]}
      activeTab={activeTab}
      onTabChange={(id) => setActiveTab(id as "keys" | "analytics")}
    >
      {activeTab === "keys" && (
        <>
          <ApiSettingsPanel title="Create API key" description="Name your key, then copy it once — it won't be shown again.">
            <div className="flex flex-col gap-3 sm:flex-row">
              <div className="flex-1 space-y-1.5">
                <Label className={sneatLabel}>Key name</Label>
                <Input
                  placeholder="e.g. Website integration"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  className={sneatInput}
                />
              </div>
              <Button
                onClick={handleGenerate}
                disabled={generateKeyMutation.isPending}
                className="mt-auto shrink-0 rounded-lg bg-[#f97316] font-semibold text-white hover:bg-[#ea580c] sm:mt-6"
              >
                {generateKeyMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <>
                    <Plus className="mr-2 h-4 w-4" />
                    Generate key
                  </>
                )}
              </Button>
            </div>
          </ApiSettingsPanel>

          <ApiSettingsPanel title="Your API keys" description="Configure security options or revoke keys you no longer use." className="!p-0">
            <div className="p-0">
              {isLoading ? (
                <div className="flex justify-center py-14">
                  <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
                </div>
              ) : !apiKeys?.length ? (
                <div className="px-5 py-14 text-center">
                  <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#fff7ed]">
                    <Key className="h-7 w-7 text-[#f97316]" />
                  </div>
                  <p className="text-sm font-semibold text-[#384152]">No API keys yet</p>
                  <p className="mt-1 text-xs text-[#697a8d]">Generate a key above to connect your app or website.</p>
                </div>
              ) : (
                <div className="divide-y divide-[#e4e6eb]">
                  {apiKeys.map((key) => (
                    <div key={key.id} className="p-4 sm:p-5 hover:bg-[#fafbff] transition-colors">
                      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-[#384152]">{key.name}</p>
                            {key.is_active ? (
                              <span className="rounded-md bg-[#e8f8ef] px-2 py-0.5 text-[10px] font-bold uppercase text-[#00a76f]">
                                Active
                              </span>
                            ) : (
                              <span className="rounded-md bg-[#ffe7e7] px-2 py-0.5 text-[10px] font-bold uppercase text-[#ff3e1d]">
                                Inactive
                              </span>
                            )}
                            {key.test_mode && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#fff1dc] px-2 py-0.5 text-[10px] font-bold uppercase text-[#e69a00]">
                                <TestTube className="h-3 w-3" />
                                Test
                              </span>
                            )}
                            {key.allowed_ips && key.allowed_ips.length > 0 && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#e0f5fb] px-2 py-0.5 text-[10px] font-bold uppercase text-[#03a9f4]">
                                <Shield className="h-3 w-3" />
                                Restricted
                              </span>
                            )}
                            {key.webhook_url && (
                              <span className="inline-flex items-center gap-1 rounded-md bg-[#e7e7ff] px-2 py-0.5 text-[10px] font-bold uppercase text-[#f97316]">
                                <Webhook className="h-3 w-3" />
                                Webhook
                              </span>
                            )}
                          </div>
                          <code className="mt-2 block font-mono text-xs text-[#697a8d]">
                            {key.api_key_prefix}••••••••••••••••••••••••••••••
                          </code>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#8a94a6]">
                            <span>Created {format(new Date(key.created_at), "MMM d, yyyy")}</span>
                            {key.last_used_at && (
                              <span>Last used {format(new Date(key.last_used_at), "MMM d, HH:mm")}</span>
                            )}
                            <span>{(key.request_count || 0).toLocaleString()} requests</span>
                          </div>
                          {key.last_error && (
                            <p className="mt-2 flex items-center gap-1 text-xs text-[#ff3e1d]">
                              <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                              {key.last_error.substring(0, 80)}
                              {key.last_error.length > 80 ? "…" : ""}
                            </p>
                          )}
                        </div>
                        <div className="flex shrink-0 gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="icon"
                            className="rounded-lg border-[#e4e6eb] text-[#697a8d] hover:text-[#f97316]"
                            onClick={() => openSettings(key)}
                          >
                            <Settings className="h-4 w-4" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                className="rounded-lg border-[#ffe0e0] text-[#ff3e1d] hover:bg-[#fff0f0]"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent className="rounded-xl border-[#e4e6eb]">
                              <AlertDialogHeader>
                                <AlertDialogTitle className="text-[#384152]">Revoke API key?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  Integrations using this key will stop working immediately.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel className="rounded-lg">Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  onClick={() => handleDelete(key.id)}
                                  className="rounded-lg bg-[#ff3e1d] hover:bg-[#e6381a]"
                                >
                                  Revoke key
                                </AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </ApiSettingsPanel>

          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { icon: Shield, title: "IP / URL restrictions", desc: "Limit which origins can use each key." },
              { icon: Webhook, title: "Webhooks", desc: "Receive order status updates on your server." },
              { icon: TestTube, title: "Test mode", desc: "Validate integrations without live debits." },
              {
                icon: BookOpen,
                title: "Full API reference",
                desc: "Endpoints, examples, and error codes.",
                link: "/api-docs",
              },
            ].map((item) => (
              <div
                key={item.title}
                className="rounded-xl border border-[#e4e6eb] bg-white p-4 shadow-sm"
              >
                <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-[#eef0ff] text-[#f97316]">
                  <item.icon className="h-4 w-4" />
                </div>
                <p className="mt-3 text-sm font-semibold text-[#384152]">{item.title}</p>
                <p className="mt-1 text-xs text-[#697a8d]">{item.desc}</p>
                {"link" in item && item.link && (
                  <Link
                    to={item.link}
                    className="mt-2 inline-flex text-xs font-semibold text-[#f97316] hover:underline"
                  >
                    Open documentation →
                  </Link>
                )}
              </div>
            ))}
          </div>
        </>
      )}

      {activeTab === "analytics" && (
        <ApiSettingsPanel
          title="Recent API activity"
          description="Last 100 requests across all keys."
          className="!p-0"
        >
          {!usageMetrics?.length ? (
            <div className="px-5 py-14 text-center">
              <BarChart3 className="mx-auto mb-3 h-12 w-12 text-[#c5cdd8]" />
              <p className="text-sm text-[#697a8d]">No API activity recorded yet.</p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm">
                <thead>
                  <tr className="border-b border-[#e4e6eb] bg-[#f8f9fb]">
                    <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">
                      Status
                    </th>
                    <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">
                      Request
                    </th>
                    <th className="px-4 py-2.5 text-left text-xs font-bold uppercase tracking-wide text-[#697a8d]">
                      Time
                    </th>
                    <th className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-[#697a8d]">
                      Latency
                    </th>
                    <th className="px-4 py-2.5 text-right text-xs font-bold uppercase tracking-wide text-[#697a8d]">
                      Code
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {usageMetrics.map((metric) => (
                    <tr key={metric.id} className="border-b border-[#e4e6eb] last:border-0 hover:bg-[#fafbff]">
                      <td className="px-4 py-3">
                        {metric.status_code < 400 ? (
                          <CheckCircle2 className="h-4 w-4 text-[#00a76f]" />
                        ) : (
                          <XCircle className="h-4 w-4 text-[#ff3e1d]" />
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          <span className="rounded bg-[#f1f2f6] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#697a8d]">
                            {metric.method}
                          </span>
                          <span className="truncate font-mono text-xs text-[#384152]">{metric.endpoint}</span>
                        </div>
                        {metric.error_message && (
                          <p className="mt-1 truncate text-xs text-[#ff3e1d]">{metric.error_message}</p>
                        )}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#697a8d] whitespace-nowrap">
                        {format(new Date(metric.created_at), "MMM d, HH:mm:ss")}
                      </td>
                      <td className="px-4 py-3 text-right font-mono text-xs text-[#384152]">
                        {metric.response_time_ms}ms
                      </td>
                      <td className="px-4 py-3 text-right">
                        <span
                          className={cn(
                            "rounded-md px-2 py-0.5 font-mono text-xs font-bold",
                            metric.status_code < 400
                              ? "bg-[#e8f8ef] text-[#00a76f]"
                              : "bg-[#ffe7e7] text-[#ff3e1d]",
                          )}
                        >
                          {metric.status_code}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </ApiSettingsPanel>
      )}

      <Dialog open={createdKeyOpen} onOpenChange={setCreatedKeyOpen}>
        <DialogContent className="max-w-lg rounded-xl border-[#e4e6eb]">
          <DialogHeader>
            <DialogTitle className="text-[#384152]">Copy your API key</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg border border-[#fff1dc] bg-[#fff8eb] px-3 py-2.5 text-sm text-[#8b6914]">
              This is the only time the full key is shown. Store it in a secure vault or password manager.
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-[#e4e6eb] bg-[#1e1e2e] p-3">
              <code className="min-w-0 flex-1 break-all font-mono text-xs text-[#cdd6f4]">{createdKey}</code>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="shrink-0 text-[#a6adc8] hover:text-white"
                onClick={() => createdKey && copyToClipboard(createdKey)}
              >
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md rounded-xl border-[#e4e6eb]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-[#384152]">
              <Settings className="h-5 w-5 text-[#f97316]" />
              Key settings
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label className={sneatLabel}>Allowed URLs (one per line)</Label>
              <Textarea
                placeholder={"https://mysite.com\nhttps://shop.example.com"}
                value={allowedIPs}
                onChange={(e) => setAllowedIPs(e.target.value)}
                rows={3}
                className="rounded-lg border-[#e4e6eb] bg-white text-sm resize-none"
              />
              <p className="text-xs text-[#8a94a6]">Leave empty to allow all origins</p>
            </div>
            <div className="space-y-1.5">
              <Label className={sneatLabel}>Webhook URL</Label>
              <Input
                placeholder="https://your-server.com/webhook"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
                className={sneatInput}
              />
            </div>
            <div className="flex items-center justify-between rounded-lg border border-[#e4e6eb] bg-[#f8f9fb] px-3 py-3">
              <div>
                <Label className="text-sm font-semibold text-[#384152]">Test mode</Label>
                <p className="text-xs text-[#697a8d]">Mock responses without live wallet debits</p>
              </div>
              <Switch checked={testMode} onCheckedChange={setTestMode} />
            </div>
            <Button
              onClick={handleSaveSettings}
              disabled={updateSettingsMutation.isPending}
              className="w-full rounded-lg bg-[#f97316] font-semibold hover:bg-[#ea580c]"
            >
              {updateSettingsMutation.isPending ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : null}
              Save settings
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={twoFactorOpen} onOpenChange={setTwoFactorOpen}>
        <DialogContent className="max-w-sm rounded-xl border-[#e4e6eb]">
          <DialogHeader>
            <DialogTitle className="text-[#384152]">Two-factor verification</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Label htmlFor="twoFactorCode" className={sneatLabel}>
              Authentication code
            </Label>
            <Input
              id="twoFactorCode"
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value.replace(/\s/g, "").toUpperCase())}
              placeholder="000000"
              className={cn(sneatInput, "text-center font-mono tracking-widest")}
            />
            <div className="flex gap-2 pt-1">
              <Button
                onClick={verifyTwoFactor}
                disabled={twoFactorVerifying || !twoFactorCode.trim()}
                className="flex-1 rounded-lg bg-[#f97316] hover:bg-[#ea580c]"
              >
                {twoFactorVerifying ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
              </Button>
              <Button variant="outline" className="rounded-lg border-[#e4e6eb]" onClick={() => setTwoFactorOpen(false)}>
                Cancel
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </ApiSettingsShell>
  );
}
