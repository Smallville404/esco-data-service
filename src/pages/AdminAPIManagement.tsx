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
  Users,
  Shield,
  Activity,
  Ban,
  CheckCircle2,
  AlertTriangle,
  Search,
  MoreVertical,
  Eye,
  Settings,
  RefreshCw,
  Pause,
  Play,
  TrendingUp
} from "lucide-react";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

interface Agent {
  id: string;
  full_name: string | null;
  email: string;
  phone_number: string | null;
  is_approved: boolean;
  pricing_tier: string | null;
}

interface AgentApiKey {
  id: string;
  admin_id: string;
  created_for_agent_id: string | null;
  created_by_admin_id: string | null;
  api_key_prefix: string;
  name: string;
  is_active: boolean;
  is_blacklisted: boolean;
  is_suspended: boolean;
  blacklisted_reason: string | null;
  suspended_reason: string | null;
  last_used_at: string | null;
  created_at: string;
  request_count: number;
  rate_limit_per_minute: number;
  expires_at: string | null;
  test_mode: boolean;
  agent?: Agent;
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

export default function AdminAPIManagement() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedAgent, setSelectedAgent] = useState<string>("");
  const [newKeyName, setNewKeyName] = useState("");
  const [createKeyOpen, setCreateKeyOpen] = useState(false);
  const [blacklistOpen, setBlacklistOpen] = useState(false);
  const [suspendOpen, setSuspendOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<AgentApiKey | null>(null);
  const [actionReason, setActionReason] = useState("");

  // Fetch agents under this admin
  const { data: agents } = useQuery({
    queryKey: ["admin-agents", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("profiles")
        .select("id, full_name, email, phone_number, is_approved, pricing_tier")
        .eq("parent_id", user?.id)
        .eq("role", "agent")
        .order("full_name");
      if (error) throw error;
      return data as Agent[];
    },
    enabled: !!user?.id,
  });

  // Fetch API keys created by this admin or for agents under this admin
  const { data: apiKeys, isLoading } = useQuery({
    queryKey: ["admin-managed-api-keys", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_api_keys")
        .select("*")
        .eq("created_by_admin_id", user?.id)
        .order("created_at", { ascending: false });
      if (error) throw error;
      
      // Enrich with agent info
      const enrichedKeys = await Promise.all(
        (data || []).map(async (key) => {
          if (key.created_for_agent_id) {
            const agent = agents?.find(a => a.id === key.created_for_agent_id);
            return { ...key, agent };
          }
          return key;
        })
      );
      
      return enrichedKeys as AgentApiKey[];
    },
    enabled: !!user?.id && !!agents,
  });

  // Fetch usage metrics for agent keys
  const { data: usageMetrics } = useQuery({
    queryKey: ["admin-api-usage", user?.id],
    queryFn: async () => {
      const keyIds = apiKeys?.map(k => k.id) || [];
      if (keyIds.length === 0) return [];
      
      const { data, error } = await supabase
        .from("api_usage_metrics")
        .select("*")
        .in("api_key_id", keyIds)
        .order("created_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data as ApiUsageMetric[];
    },
    enabled: !!apiKeys && apiKeys.length > 0,
  });

  // Create key for agent mutation
  const createKeyMutation = useMutation({
    mutationFn: async ({ agentId, name }: { agentId: string; name: string }) => {
      // First create the key
      const { data, error } = await supabase.rpc("create_admin_api_key", {
        _admin_id: agentId,
        _name: name || "Agent API Key",
      });
      if (error) throw error;
      
      // Then update it to mark as created by admin
      const keyData = data as { id: string; api_key: string };
      await supabase
        .from("admin_api_keys")
        .update({ 
          created_by_admin_id: user?.id,
          created_for_agent_id: agentId 
        })
        .eq("id", keyData.id);
      
      return keyData;
    },
    onSuccess: (data) => {
      toast({ title: "API Key Created for Agent", description: `Key: ${data.api_key.substring(0, 12)}...` });
      queryClient.invalidateQueries({ queryKey: ["admin-managed-api-keys"] });
      setCreateKeyOpen(false);
      setSelectedAgent("");
      setNewKeyName("");
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Blacklist key mutation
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
    onSuccess: () => {
      toast({ title: "API Key Blacklisted" });
      queryClient.invalidateQueries({ queryKey: ["admin-managed-api-keys"] });
      setBlacklistOpen(false);
      setSelectedKey(null);
      setActionReason("");
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Suspend key mutation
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
    onSuccess: () => {
      toast({ title: "API Key Suspended" });
      queryClient.invalidateQueries({ queryKey: ["admin-managed-api-keys"] });
      setSuspendOpen(false);
      setSelectedKey(null);
      setActionReason("");
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  // Reactivate key mutation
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
    onSuccess: () => {
      toast({ title: "API Key Reactivated" });
      queryClient.invalidateQueries({ queryKey: ["admin-managed-api-keys"] });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const filteredKeys = apiKeys?.filter(key => {
    if (!searchTerm) return true;
    const agentName = key.agent?.full_name || key.agent?.email || "";
    return agentName.toLowerCase().includes(searchTerm.toLowerCase()) ||
           key.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
           key.api_key_prefix.toLowerCase().includes(searchTerm.toLowerCase());
  });

  const totalRequests = apiKeys?.reduce((sum, k) => sum + (k.request_count || 0), 0) || 0;
  const activeKeys = apiKeys?.filter(k => k.is_active && !k.is_suspended && !k.is_blacklisted).length || 0;
  const suspendedKeys = apiKeys?.filter(k => k.is_suspended || k.is_blacklisted).length || 0;

  return (
    <div className="space-y-8 animate-fade-in">
      <div>
        <h1 className="text-3xl font-bold text-foreground">Agent API Console</h1>
        <p className="text-muted-foreground">
          Manage and monitor API keys for your agents
        </p>
      </div>

      {/* Stats Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Users className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{agents?.length || 0}</p>
                <p className="text-xs text-muted-foreground">Total Agents</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-success/10 flex items-center justify-center">
                <Key className="h-5 w-5 text-success" />
              </div>
              <div>
                <p className="text-2xl font-bold">{activeKeys}</p>
                <p className="text-xs text-muted-foreground">Active Keys</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-destructive/10 flex items-center justify-center">
                <Ban className="h-5 w-5 text-destructive" />
              </div>
              <div>
                <p className="text-2xl font-bold">{suspendedKeys}</p>
                <p className="text-xs text-muted-foreground">Suspended/Blocked</p>
              </div>
            </div>
          </CardContent>
        </Card>
        <Card className="glass">
          <CardContent className="pt-6">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-blue-500/10 flex items-center justify-center">
                <TrendingUp className="h-5 w-5 text-blue-500" />
              </div>
              <div>
                <p className="text-2xl font-bold">{totalRequests.toLocaleString()}</p>
                <p className="text-xs text-muted-foreground">Total Requests</p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <Tabs defaultValue="keys" className="space-y-6">
        <TabsList>
          <TabsTrigger value="keys" className="gap-2">
            <Key className="h-4 w-4" />
            Agent Keys
          </TabsTrigger>
          <TabsTrigger value="activity" className="gap-2">
            <Activity className="h-4 w-4" />
            Activity Log
          </TabsTrigger>
        </TabsList>

        <TabsContent value="keys" className="space-y-4">
          {/* Actions Bar */}
          <div className="flex items-center gap-4 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by agent name or key..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-10"
              />
            </div>
            <Button onClick={() => setCreateKeyOpen(true)}>
              <Key className="h-4 w-4 mr-2" />
              Create Key for Agent
            </Button>
          </div>

          {/* Keys List */}
          <Card className="glass">
            <CardHeader>
              <CardTitle>Agent API Keys</CardTitle>
              <CardDescription>Keys created for your agents</CardDescription>
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
                </div>
              ) : !filteredKeys || filteredKeys.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Key className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>No agent API keys yet. Create one to get started.</p>
                </div>
              ) : (
                <div className="space-y-3">
                  {filteredKeys.map((key) => (
                    <div key={key.id} className="p-4 bg-secondary/50 rounded-lg border border-border">
                      <div className="flex items-start justify-between gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 flex-wrap mb-1">
                            <p className="font-medium text-foreground">
                              {key.agent?.full_name || key.agent?.email || "Unknown Agent"}
                            </p>
                            {key.is_blacklisted ? (
                              <Badge variant="destructive">Blacklisted</Badge>
                            ) : key.is_suspended ? (
                              <Badge variant="outline" className="bg-amber-500/10 text-amber-600 border-amber-500/20">Suspended</Badge>
                            ) : key.is_active ? (
                              <Badge variant="outline" className="bg-success/10 text-success border-success/20">Active</Badge>
                            ) : (
                              <Badge variant="secondary">Inactive</Badge>
                            )}
                            {key.test_mode && (
                              <Badge variant="outline" className="text-xs">Test Mode</Badge>
                            )}
                          </div>
                          <code className="text-sm font-mono text-muted-foreground block">
                            {key.api_key_prefix}••••••••••••••••
                          </code>
                          <div className="flex items-center gap-4 mt-2 text-xs text-muted-foreground">
                            <span>{(key.request_count || 0).toLocaleString()} requests</span>
                            {key.last_used_at && (
                              <span>Last: {format(new Date(key.last_used_at), "MMM dd HH:mm")}</span>
                            )}
                            <span>Created {format(new Date(key.created_at), "MMM dd")}</span>
                          </div>
                          {(key.blacklisted_reason || key.suspended_reason) && (
                            <p className="text-xs text-destructive mt-1">
                              Reason: {key.blacklisted_reason || key.suspended_reason}
                            </p>
                          )}
                        </div>
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon">
                              <MoreVertical className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem>
                              <Eye className="h-4 w-4 mr-2" />
                              View Details
                            </DropdownMenuItem>
                            <DropdownMenuItem>
                              <Settings className="h-4 w-4 mr-2" />
                              Settings
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            {(key.is_suspended || key.is_blacklisted) ? (
                              <DropdownMenuItem 
                                onClick={() => reactivateMutation.mutate(key.id)}
                                className="text-success"
                              >
                                <Play className="h-4 w-4 mr-2" />
                                Reactivate
                              </DropdownMenuItem>
                            ) : (
                              <>
                                <DropdownMenuItem 
                                  onClick={() => { setSelectedKey(key); setSuspendOpen(true); }}
                                  className="text-amber-600"
                                >
                                  <Pause className="h-4 w-4 mr-2" />
                                  Suspend
                                </DropdownMenuItem>
                                <DropdownMenuItem 
                                  onClick={() => { setSelectedKey(key); setBlacklistOpen(true); }}
                                  className="text-destructive"
                                >
                                  <Ban className="h-4 w-4 mr-2" />
                                  Blacklist
                                </DropdownMenuItem>
                              </>
                            )}
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="activity" className="space-y-4">
          <Card className="glass">
            <CardHeader>
              <CardTitle>Recent API Activity</CardTitle>
              <CardDescription>API calls made by your agents</CardDescription>
            </CardHeader>
            <CardContent>
              {!usageMetrics || usageMetrics.length === 0 ? (
                <div className="text-center py-8 text-muted-foreground">
                  <Activity className="h-12 w-12 mx-auto mb-3 opacity-50" />
                  <p>No API activity yet</p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[500px] overflow-y-auto">
                  {usageMetrics.map((metric) => (
                    <div key={metric.id} className="flex items-center gap-4 p-3 bg-secondary/30 rounded-lg text-sm">
                      <div className={`h-2 w-2 rounded-full ${metric.status_code < 400 ? 'bg-success' : 'bg-destructive'}`} />
                      <div className="flex-1 min-w-0">
                        <p className="font-mono truncate">{metric.endpoint}</p>
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(metric.created_at), "MMM dd HH:mm:ss")} • {metric.response_time_ms}ms
                        </p>
                      </div>
                      <Badge variant={metric.status_code < 400 ? "outline" : "destructive"}>
                        {metric.status_code}
                      </Badge>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      {/* Create Key Dialog */}
      <Dialog open={createKeyOpen} onOpenChange={setCreateKeyOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create API Key for Agent</DialogTitle>
            <DialogDescription>
              Generate a new API key for one of your agents
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); createKeyMutation.mutate({ agentId: selectedAgent, name: newKeyName }); }}>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Select Agent</Label>
                <Select value={selectedAgent} onValueChange={setSelectedAgent}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose an agent..." />
                  </SelectTrigger>
                  <SelectContent>
                    {agents?.map((agent) => (
                      <SelectItem key={agent.id} value={agent.id}>
                        {agent.full_name || agent.email}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Key Name (optional)</Label>
                <Input
                  placeholder="e.g., Website Integration"
                  value={newKeyName}
                  onChange={(e) => setNewKeyName(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setCreateKeyOpen(false)}>Cancel</Button>
              <Button 
                type="submit"
                disabled={!selectedAgent || createKeyMutation.isPending}
              >
                {createKeyMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Create Key
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Suspend Dialog */}
      <Dialog open={suspendOpen} onOpenChange={setSuspendOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Suspend API Key</DialogTitle>
            <DialogDescription>
              Temporarily disable this API key. It can be reactivated later.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); selectedKey && suspendMutation.mutate({ keyId: selectedKey.id, reason: actionReason }); }}>
            <div className="space-y-4">
              <div className="space-y-2">
                <Label>Reason for Suspension</Label>
                <Textarea
                  placeholder="Enter reason..."
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setSuspendOpen(false)}>Cancel</Button>
              <Button 
                type="submit"
                variant="destructive"
                disabled={!actionReason || suspendMutation.isPending}
              >
                {suspendMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Suspend Key
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Blacklist Dialog */}
      <Dialog open={blacklistOpen} onOpenChange={setBlacklistOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Blacklist API Key</DialogTitle>
            <DialogDescription>
              Permanently disable this API key. This action is severe.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => { e.preventDefault(); selectedKey && blacklistMutation.mutate({ keyId: selectedKey.id, reason: actionReason }); }}>
            <div className="space-y-4">
              <div className="p-3 bg-destructive/10 border border-destructive/20 rounded-lg">
                <p className="text-sm text-destructive flex items-center gap-2">
                  <AlertTriangle className="h-4 w-4" />
                  This will permanently block this key from making any API calls.
                </p>
              </div>
              <div className="space-y-2">
                <Label>Reason for Blacklisting</Label>
                <Textarea
                  placeholder="Enter reason..."
                  value={actionReason}
                  onChange={(e) => setActionReason(e.target.value)}
                />
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setBlacklistOpen(false)}>Cancel</Button>
              <Button 
                type="submit"
                variant="destructive"
                disabled={!actionReason || blacklistMutation.isPending}
              >
                {blacklistMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
                Blacklist Key
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
