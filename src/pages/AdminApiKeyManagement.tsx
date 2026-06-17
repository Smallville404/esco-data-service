import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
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
  Activity,
  TrendingUp,
  AlertTriangle,
  CheckCircle2,
  FileText
} from "lucide-react";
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Link } from "react-router-dom";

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

export default function AdminApiKeyManagement() {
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
      <div className="flex items-center justify-center h-[50vh]">
        <p className="text-muted-foreground">This feature is only available for Admins and Agents.</p>
      </div>
    );
  }

  const totalRequests = apiKeys?.reduce((sum, key) => sum + (key.request_count || 0), 0) || 0;
  const successRate = usageMetrics?.length 
    ? Math.round((usageMetrics.filter(m => m.status_code < 400).length / usageMetrics.length) * 100)
    : 0;
  const avgResponseTime = usageMetrics?.length
    ? Math.round(usageMetrics.reduce((sum, m) => sum + (m.response_time_ms || 0), 0) / usageMetrics.length)
    : 0;

  return (
    <div className="space-y-8 animate-fade-in max-w-5xl">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-foreground">Manage API Keys</h1>
          <p className="text-muted-foreground">
            Create and manage API keys for your external integrations
          </p>
        </div>
        <Button variant="outline" asChild>
          <Link to="/admin-api-docs" className="gap-2">
            <FileText className="h-4 w-4" />
            View Documentation
          </Link>
        </Button>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Key className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{apiKeys?.length || 0}</p>
                <p className="text-xs text-muted-foreground">Active Keys</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-success/10 flex items-center justify-center">
                <TrendingUp className="h-5 w-5 text-success" />
              </div>
              <div>
                <p className="text-2xl font-bold">{totalRequests.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">Total Requests</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <Activity className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{avgResponseTime}ms</p>
                <p className="text-xs text-muted-foreground">Avg Response</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-emerald-500/10 flex items-center justify-center">
                <CheckCircle2 className="h-5 w-5 text-emerald-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{successRate}%</p>
                <p className="text-xs text-muted-foreground">Success Rate</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="keys" className="space-y-6">
        <TabsList>
          <TabsTrigger value="keys" className="gap-2">
            <Key className="h-4 w-4" />
            API Keys
          </TabsTrigger>
          <TabsTrigger value="analytics" className="gap-2">
            <BarChart3 className="h-4 w-4" />
            Analytics
          </TabsTrigger>
        </TabsList>

        <TabsContent value="keys" className="space-y-6">
          {/* Generate New Key */}
          <Card className="glass">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Plus className="h-5 w-5" />
                Generate New API Key
              </CardTitle>
              <CardDescription>Create a new API key for your integration</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex gap-3">
                <Input
                  placeholder="Key name (e.g., Website Integration)"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  className="flex-1"
                />
                <Button 
                  onClick={async () => {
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
                  }}
                  disabled={generateKeyMutation.isPending}
                >
                  {generateKeyMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Key className="h-4 w-4 mr-2" />
                  )}
                  Generate
                </Button>
              </div>
            </CardContent>
          </Card>

          {/* Existing Keys */}
          <Card className="glass">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Key className="h-5 w-5" />
                Your API Keys
              </CardTitle>
              <CardDescription>Manage your existing API keys</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : !apiKeys || apiKeys.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Key className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>No API keys yet. Generate one above to get started.</p>
                </div>
              ) : (
                <div className="space-y-4">
                  {apiKeys.map((key) => (
                    <div key={key.id} className="p-4 bg-secondary/50 rounded-lg border border-border">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="font-medium text-foreground">{key.name}</p>
                            {key.is_active ? (
                              <Badge variant="outline" className="bg-success/10 text-success border-success/20">Active</Badge>
                            ) : (
                              <Badge variant="destructive">Inactive</Badge>
                            )}
                            {key.test_mode && (
                              <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20">
                                <TestTube className="h-3 w-3 mr-1" />
                                Test Mode
                              </Badge>
                            )}
                            {key.allowed_ips && key.allowed_ips.length > 0 && (
                              <Badge variant="outline" className="bg-blue-500/10 text-blue-600 border-blue-500/20">
                                <Shield className="h-3 w-3 mr-1" />
                                URL Restricted
                              </Badge>
                            )}
                            {key.webhook_url && (
                              <Badge variant="outline" className="bg-purple-500/10 text-purple-600 border-purple-500/20">
                                <Webhook className="h-3 w-3 mr-1" />
                                Webhook
                              </Badge>
                            )}
                          </div>
                          <code className="text-sm font-mono text-muted-foreground mt-1 block">
                            {key.api_key_prefix}••••••••••••••••••••••••••••••
                          </code>
                          <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                            <span>Created {format(new Date(key.created_at), "MMM dd, yyyy")}</span>
                            {key.last_used_at && (
                              <span>Last used {format(new Date(key.last_used_at), "MMM dd HH:mm")}</span>
                            )}
                            <span>{(key.request_count || 0).toLocaleString()} requests</span>
                          </div>
                          {key.last_error && (
                            <div className="flex items-center gap-1 mt-2 text-xs text-destructive">
                              <AlertTriangle className="h-3 w-3" />
                              Last error: {key.last_error.substring(0, 50)}...
                            </div>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <Button variant="outline" size="icon" onClick={() => openSettings(key)}>
                            <Settings className="h-4 w-4" />
                          </Button>
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button variant="outline" size="icon" className="text-destructive hover:text-destructive">
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Delete API Key?</AlertDialogTitle>
                                <AlertDialogDescription>
                                  This will permanently revoke this API key. Any integrations using this key will stop working immediately.
                                </AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction
                                  className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                  onClick={() => deleteKeyMutation.mutate(key.id)}
                                >
                                  Delete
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
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="analytics" className="space-y-6">
          <Card className="glass">
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <BarChart3 className="h-5 w-5" />
                Recent API Activity
              </CardTitle>
              <CardDescription>Last 100 API requests</CardDescription>
            </CardHeader>
            <CardContent>
              {!usageMetrics || usageMetrics.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Activity className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>No API activity yet</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[400px] overflow-y-auto">
                  {usageMetrics.map((metric) => (
                    <div key={metric.id} className="flex items-center gap-3 p-3 bg-secondary/30 rounded-lg text-sm">
                      <Badge variant={metric.status_code < 400 ? "outline" : "destructive"} className="w-14 justify-center">
                        {metric.status_code}
                      </Badge>
                      <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded">{metric.method}</span>
                      <span className="flex-1 font-mono text-xs text-muted-foreground truncate">{metric.endpoint}</span>
                      <span className="text-xs text-muted-foreground">{metric.response_time_ms}ms</span>
                      <span className="text-xs text-muted-foreground">{format(new Date(metric.created_at), "HH:mm:ss")}</span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Created Key Dialog */}
      <Dialog open={createdKeyOpen} onOpenChange={setCreatedKeyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-5 w-5 text-success" />
              API Key Created
            </DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Copy your API key now. For security reasons, it won't be shown again.
            </p>
            <div className="flex items-center gap-2">
              <code className="flex-1 p-3 bg-secondary rounded-lg text-sm font-mono break-all">
                {createdKey}
              </code>
              <Button variant="outline" size="icon" onClick={() => createdKey && copyToClipboard(createdKey)}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      {/* Settings Dialog */}
      <Dialog open={settingsOpen} onOpenChange={setSettingsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>API Key Settings</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <Label>Allowed Website URLs</Label>
              <Textarea
                placeholder="https://mysite.com&#10;https://shop.example.com&#10;(leave empty to allow all)"
                value={allowedIPs}
                onChange={(e) => setAllowedIPs(e.target.value)}
                rows={4}
              />
              <p className="text-xs text-muted-foreground">Restrict this key to specific website URLs (one per line)</p>
            </div>
            <div className="space-y-2">
              <Label>Webhook URL</Label>
              <Input
                placeholder="https://your-site.com/webhook"
                value={webhookUrl}
                onChange={(e) => setWebhookUrl(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">Receive order status updates via webhook</p>
            </div>
            <div className="flex items-center justify-between">
              <div>
                <Label>Test Mode</Label>
                <p className="text-xs text-muted-foreground">Simulate orders without processing</p>
              </div>
              <Switch checked={testMode} onCheckedChange={setTestMode} />
            </div>
            <Button onClick={handleSaveSettings} className="w-full" disabled={updateSettingsMutation.isPending}>
              {updateSettingsMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Save Settings
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 2FA Dialog */}
      <Dialog open={twoFactorOpen} onOpenChange={setTwoFactorOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Two-Factor Authentication</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">
              Enter the 6-digit code from your authenticator app to continue.
            </p>
            <Input
              placeholder="000000"
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              className="text-center text-2xl tracking-widest"
              maxLength={6}
            />
            <Button onClick={verifyTwoFactor} className="w-full" disabled={twoFactorVerifying || twoFactorCode.length !== 6}>
              {twoFactorVerifying ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Verify
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
