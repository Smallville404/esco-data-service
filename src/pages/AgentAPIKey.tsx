import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { 
  Loader2, 
  Key, 
  Copy, 
  RefreshCw,
  Shield,
  Activity,
  CheckCircle2,
  AlertTriangle,
  Zap
} from "lucide-react";
import { format } from "date-fns";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

interface ApiKey {
  id: string;
  admin_id: string;
  api_key_prefix: string;
  name: string;
  is_active: boolean;
  last_used_at: string | null;
  created_at: string;
  request_count: number;
  last_error: string | null;
  test_mode: boolean;
  is_blacklisted: boolean;
  is_suspended: boolean;
}

export default function AgentAPIKey() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [newKeyName, setNewKeyName] = useState("");
  const [createdKey, setCreatedKey] = useState<string | null>(null);
  const [createdKeyOpen, setCreatedKeyOpen] = useState(false);
  const [twoFactorOpen, setTwoFactorOpen] = useState(false);
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorVerifying, setTwoFactorVerifying] = useState(false);
  const [pendingAction, setPendingAction] = useState<null | (() => Promise<unknown>)>(null);

  const { data: apiKey, isLoading } = useQuery({
    queryKey: ["agent-api-key", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_api_keys")
        .select("*")
        .or(`admin_id.eq.${user?.id},created_for_agent_id.eq.${user?.id}`)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw error;
      return data as ApiKey | null;
    },
    enabled: !!user?.id,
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
      const { data, error } = await supabase.rpc("create_agent_api_key", {
        _agent_id: user?.id,
        _name: name || "Agent API Key",
      });
      if (error) throw error;
      const result = data as { success: boolean; api_key?: string; error?: string };
      if (!result.success) throw new Error(result.error || "Failed to create API key");
      return { api_key: result.api_key! };
    },
    onSuccess: (data) => {
      toast({ title: "API Key Created", description: "Your API key is ready to use" });
      queryClient.invalidateQueries({ queryKey: ["agent-api-key"] });
      setNewKeyName("");
      setCreatedKey(data.api_key);
      setCreatedKeyOpen(true);
    },
    onError: (error: Error) => {
      if (error.message.includes("2FA verification required")) {
        runWithTwoFactor(() => generateKeyMutation.mutateAsync(newKeyName));
        return;
      }
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const regenerateKeyMutation = useMutation({
    mutationFn: async () => {
      // Delete existing key first
      if (apiKey) {
        await supabase.rpc("revoke_agent_api_key", { _key_id: apiKey.id });
      }
      // Create new key
      const { data, error } = await supabase.rpc("create_agent_api_key", {
        _agent_id: user?.id,
        _name: "Agent API Key",
      });
      if (error) throw error;
      const result = data as { success: boolean; api_key?: string; error?: string };
      if (!result.success) throw new Error(result.error || "Failed to create API key");
      return { api_key: result.api_key! };
    },
    onSuccess: (data) => {
      toast({ title: "API Key Regenerated" });
      queryClient.invalidateQueries({ queryKey: ["agent-api-key"] });
      setCreatedKey(data.api_key);
      setCreatedKeyOpen(true);
    },
    onError: (error: Error) => {
      if (error.message.includes("2FA verification required")) {
        runWithTwoFactor(() => regenerateKeyMutation.mutateAsync());
        return;
      }
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text);
    toast({ title: "Copied!", description: "Copied to clipboard" });
  };

  const isKeyActive = apiKey && apiKey.is_active && !apiKey.is_blacklisted && !apiKey.is_suspended;

  return (
    <div className="space-y-8 animate-fade-in max-w-3xl">
      <div>
        <h1 className="text-3xl font-bold text-foreground">My API Key</h1>
        <p className="text-muted-foreground">
          Your personal API key for integrating with external systems
        </p>
      </div>

      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Activity className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{(apiKey?.request_count || 0).toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">Total Requests</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className={`h-10 w-10 rounded-lg flex items-center justify-center ${isKeyActive ? 'bg-success/10' : 'bg-destructive/10'}`}>
                {isKeyActive ? (
                  <CheckCircle2 className="h-5 w-5 text-success" />
                ) : (
                  <AlertTriangle className="h-5 w-5 text-destructive" />
                )}
              </div>
              <div>
                <p className="text-2xl font-bold">{isKeyActive ? 'Active' : apiKey ? 'Inactive' : 'None'}</p>
                <p className="text-xs text-muted-foreground">Key Status</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <Zap className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <p className="text-2xl font-bold truncate text-sm">
                  {apiKey?.last_used_at ? format(new Date(apiKey.last_used_at), "MMM dd") : 'Never'}
                </p>
                <p className="text-xs text-muted-foreground">Last Used</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* API Key Card */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Key className="h-5 w-5" />
            API Key
          </CardTitle>
          <CardDescription>
            Use this key to authenticate API requests from your website or application
          </CardDescription>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <div className="flex justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : !apiKey ? (
            <div className="space-y-4">
              <div className="text-center py-6 text-muted-foreground">
                <Shield className="h-12 w-12 mx-auto mb-3 opacity-50" />
                <p className="mb-4">You don't have an API key yet. Generate one to get started.</p>
              </div>
              <div className="flex gap-3">
                <Input
                  placeholder="Key name (optional)"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                  className="flex-1"
                />
                <Button 
                  onClick={() => generateKeyMutation.mutate(newKeyName)}
                  disabled={generateKeyMutation.isPending}
                >
                  {generateKeyMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Key className="h-4 w-4 mr-2" />
                  )}
                  Generate Key
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="p-4 bg-secondary/50 rounded-lg border border-border">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-2">
                      <p className="font-medium text-foreground">{apiKey.name}</p>
                      {apiKey.is_blacklisted ? (
                        <Badge variant="destructive">Blacklisted</Badge>
                      ) : apiKey.is_suspended ? (
                        <Badge variant="destructive">Suspended</Badge>
                      ) : apiKey.is_active ? (
                        <Badge variant="outline" className="bg-success/10 text-success border-success/20">Active</Badge>
                      ) : (
                        <Badge variant="destructive">Inactive</Badge>
                      )}
                      {apiKey.test_mode && (
                        <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20">
                          Test Mode
                        </Badge>
                      )}
                    </div>
                    <code className="text-sm font-mono text-muted-foreground block mb-2">
                      {apiKey.api_key_prefix}••••••••••••••••••••••••••••••
                    </code>
                    <div className="flex items-center gap-4 text-xs text-muted-foreground">
                      <span>Created {format(new Date(apiKey.created_at), "MMM dd, yyyy")}</span>
                      {apiKey.last_used_at && (
                        <span>Last used {format(new Date(apiKey.last_used_at), "MMM dd HH:mm")}</span>
                      )}
                    </div>
                    {apiKey.last_error && (
                      <div className="flex items-center gap-1 mt-2 text-xs text-destructive">
                        <AlertTriangle className="h-3 w-3" />
                        Last error: {apiKey.last_error.substring(0, 80)}...
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex gap-3">
                <Button 
                  variant="outline" 
                  onClick={() => regenerateKeyMutation.mutate()}
                  disabled={regenerateKeyMutation.isPending}
                  className="flex-1"
                >
                  {regenerateKeyMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  ) : (
                    <RefreshCw className="h-4 w-4 mr-2" />
                  )}
                  Regenerate Key
                </Button>
              </div>

              <p className="text-xs text-muted-foreground">
                ⚠️ Regenerating will invalidate your current key. Make sure to update your integrations.
              </p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Quick Start Guide */}
      <Card className="glass">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Zap className="h-5 w-5" />
            Quick Start
          </CardTitle>
          <CardDescription>Get started with the API in 3 simple steps</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex gap-4">
              <div className="flex-shrink-0 h-8 w-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-sm">1</div>
              <div>
                <p className="font-medium">Generate your API key</p>
                <p className="text-sm text-muted-foreground">Create an API key above if you haven't already</p>
              </div>
            </div>
            <div className="flex gap-4">
              <div className="flex-shrink-0 h-8 w-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-sm">2</div>
              <div>
                <p className="font-medium">Read the documentation</p>
                <p className="text-sm text-muted-foreground">Check out the full API documentation for code examples</p>
              </div>
            </div>
            <div className="flex gap-4">
              <div className="flex-shrink-0 h-8 w-8 rounded-full bg-primary text-primary-foreground flex items-center justify-center font-bold text-sm">3</div>
              <div>
                <p className="font-medium">Make your first request</p>
                <p className="text-sm text-muted-foreground">Use the X-API-Key header to authenticate your requests</p>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Created Key Dialog */}
      <Dialog open={createdKeyOpen} onOpenChange={setCreatedKeyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>API Key Created</DialogTitle>
            <DialogDescription>
              Copy your API key now. You won't be able to see it again!
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="p-3 bg-secondary rounded-lg font-mono text-sm break-all">
              {createdKey}
            </div>
            <Button onClick={() => createdKey && copyToClipboard(createdKey)} className="w-full">
              <Copy className="h-4 w-4 mr-2" />
              Copy to Clipboard
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 2FA Dialog */}
      <Dialog open={twoFactorOpen} onOpenChange={setTwoFactorOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Two-Factor Authentication</DialogTitle>
            <DialogDescription>
              Enter your 2FA code to continue with this action
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <Input
              placeholder="Enter 6-digit code"
              value={twoFactorCode}
              onChange={(e) => setTwoFactorCode(e.target.value)}
              maxLength={6}
            />
            <Button onClick={verifyTwoFactor} disabled={twoFactorVerifying} className="w-full">
              {twoFactorVerifying ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : null}
              Verify
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
