import { useState, useRef } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { Edit2, Save, X, Settings, AlertCircle, ClipboardPaste, Trash2, Check, Loader2 } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

interface Network {
  id: string;
  name: string;
}

interface DataPlan {
  id: string;
  network_id: string;
  size_gb: number;
  base_price: number;
  networks: { name: string } | null;
}

interface ProviderCost {
  id: string;
  network_id: string;
  size_gb: number;
  provider_cost: number;
  notes: string | null;
}

interface ParsedCost {
  size_gb: number;
  cost: number;
  isValid: boolean;
}

interface ProviderCostEditorProps {
  networks: Network[];
  dataPlans: DataPlan[];
  providerCosts: ProviderCost[];
  isLoading: boolean;
}

export function ProviderCostEditor({
  networks,
  dataPlans,
  providerCosts,
  isLoading,
}: ProviderCostEditorProps) {
  const [selectedNetwork, setSelectedNetwork] = useState<string>("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editValues, setEditValues] = useState<Record<string, string>>({});
  const [pasteText, setPasteText] = useState<string>("");
  const [parsedCosts, setParsedCosts] = useState<ParsedCost[]>([]);
  const [pasteNetwork, setPasteNetwork] = useState<string>("");
  const [isPasting, setIsPasting] = useState(false);
  
  const queryClient = useQueryClient();
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Create a map of existing costs
  const costMap = new Map(
    providerCosts.map((cost) => [`${cost.network_id}-${cost.size_gb}`, cost])
  );

  // Filter plans by selected network
  const filteredPlans = selectedNetwork === "all" 
    ? dataPlans 
    : dataPlans.filter((plan) => plan.network_id === selectedNetwork);

  // Group plans by network
  const plansByNetwork = filteredPlans.reduce((acc, plan) => {
    const networkName = plan.networks?.name || "Unknown";
    if (!acc[networkName]) {
      acc[networkName] = [];
    }
    acc[networkName].push(plan);
    return acc;
  }, {} as Record<string, DataPlan[]>);

  const upsertCostMutation = useMutation({
    mutationFn: async ({ network_id, size_gb, provider_cost }: { network_id: string; size_gb: number; provider_cost: number }) => {
      const { error } = await supabase
        .from("provider_costs")
        .upsert(
          { network_id, size_gb, provider_cost },
          { onConflict: "network_id,size_gb" }
        );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["provider-costs"] });
      toast.success("Provider cost updated");
      setEditingId(null);
      setEditValues({});
    },
    onError: (error) => {
      toast.error("Failed to update cost: " + error.message);
    },
  });

  const bulkUpsertMutation = useMutation({
    mutationFn: async (costs: { network_id: string; size_gb: number; provider_cost: number }[]) => {
      const { error } = await supabase
        .from("provider_costs")
        .upsert(costs, { onConflict: "network_id,size_gb" });
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["provider-costs"] });
      toast.success(`${parsedCosts.length} costs updated successfully`);
      setPasteText("");
      setParsedCosts([]);
    },
    onError: (error) => {
      toast.error("Failed to update costs: " + error.message);
    },
  });

  const handleStartEdit = (planId: string, currentCost: number) => {
    setEditingId(planId);
    setEditValues({ [planId]: currentCost.toString() });
  };

  const handleSave = (plan: DataPlan) => {
    const cost = parseFloat(editValues[plan.id] || "0");
    if (isNaN(cost) || cost < 0) {
      toast.error("Please enter a valid cost");
      return;
    }
    upsertCostMutation.mutate({
      network_id: plan.network_id,
      size_gb: plan.size_gb,
      provider_cost: cost,
    });
  };

  const handleCancel = () => {
    setEditingId(null);
    setEditValues({});
  };

  // Parse pasted text to extract costs
  const parsePastedText = (text: string): ParsedCost[] => {
    const lines = text.split('\n').filter(line => line.trim());
    const parsed: ParsedCost[] = [];

    for (const line of lines) {
      // Try multiple patterns:
      // "1GB - 5.50", "1GB = 5.50", "1GB: 5.50"
      // "1 5.50", "1  5.50" (tab or spaces)
      // "1GB 5.50"
      // "1 - 5.50"
      
      const cleanLine = line.trim()
        .replace(/GH[₵¢CS]?/gi, '')
        .replace(/[₵¢$]/g, '')
        .replace(/GB/gi, '')
        .replace(/[-=:]/g, ' ')
        .replace(/\t/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      
      const parts = cleanLine.split(' ').filter(p => p);
      
      if (parts.length >= 2) {
        const size = parseFloat(parts[0]);
        const cost = parseFloat(parts[parts.length - 1]);
        
        if (!isNaN(size) && !isNaN(cost) && size > 0 && cost >= 0) {
          parsed.push({ size_gb: size, cost, isValid: true });
        } else {
          parsed.push({ size_gb: 0, cost: 0, isValid: false });
        }
      } else if (parts.length === 1 && !isNaN(parseFloat(parts[0]))) {
        // Single number - might be just cost, mark as invalid for manual review
        parsed.push({ size_gb: 0, cost: parseFloat(parts[0]), isValid: false });
      }
    }

    return parsed;
  };

  const handlePasteChange = (value: string) => {
    setPasteText(value);
    const parsed = parsePastedText(value);
    setParsedCosts(parsed);
  };

  const handleApplyPastedCosts = () => {
    if (!pasteNetwork) {
      toast.error("Please select a network first");
      return;
    }

    const validCosts = parsedCosts.filter(c => c.isValid);
    if (validCosts.length === 0) {
      toast.error("No valid costs to apply");
      return;
    }

    setIsPasting(true);
    const costsToUpsert = validCosts.map(c => ({
      network_id: pasteNetwork,
      size_gb: c.size_gb,
      provider_cost: c.cost,
    }));

    bulkUpsertMutation.mutate(costsToUpsert, {
      onSettled: () => setIsPasting(false),
    });
  };

  const handleClearPaste = () => {
    setPasteText("");
    setParsedCosts([]);
  };

  const validParsedCount = parsedCosts.filter(c => c.isValid).length;
  const invalidParsedCount = parsedCosts.filter(c => !c.isValid).length;

  if (isLoading) {
    return (
      <Card className="border-border/50 shadow-sm">
        <CardHeader className="pb-4">
          <Skeleton className="h-6 w-48" />
          <Skeleton className="h-4 w-64" />
        </CardHeader>
        <CardContent>
          <Skeleton className="h-[400px] w-full rounded-lg" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="border-border/50 shadow-sm overflow-hidden">
      <CardHeader className="pb-4 bg-gradient-to-r from-muted/30 to-transparent">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-primary/10 border border-primary/20">
            <Settings className="h-5 w-5 text-primary" />
          </div>
          <div>
            <CardTitle className="text-lg">Manage Provider Costs</CardTitle>
            <CardDescription className="text-sm">
              Set costs per data bundle to calculate profit margins
            </CardDescription>
          </div>
        </div>
      </CardHeader>
      <CardContent className="p-0">
        <Tabs defaultValue="manual" className="w-full">
          <div className="px-6 pt-4 border-b border-border/50">
            <TabsList className="w-full grid grid-cols-2 h-10 bg-muted/50">
              <TabsTrigger value="manual" className="text-sm gap-2">
                <Edit2 className="h-4 w-4" />
                Manual Entry
              </TabsTrigger>
              <TabsTrigger value="paste" className="text-sm gap-2">
                <ClipboardPaste className="h-4 w-4" />
                Bulk Paste
              </TabsTrigger>
            </TabsList>
          </div>

          <TabsContent value="manual" className="p-6 pt-4 space-y-4 mt-0">
            <div className="flex items-center gap-4">
              <div className="w-64">
                <Label className="text-xs font-medium text-muted-foreground">Filter by Network</Label>
                <Select value={selectedNetwork} onValueChange={setSelectedNetwork}>
                  <SelectTrigger className="mt-1.5 h-9">
                    <SelectValue placeholder="All Networks" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Networks</SelectItem>
                    {networks.map((network) => (
                      <SelectItem key={network.id} value={network.id}>
                        {network.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div className="flex-1 flex items-center gap-2 text-sm text-muted-foreground bg-muted/30 rounded-lg px-3 py-2">
                <AlertCircle className="h-4 w-4 text-amber-500" />
                <span>
                  <strong className="text-foreground">{providerCosts.length}</strong> costs configured out of{" "}
                  <strong className="text-foreground">{dataPlans.length}</strong> total plans
                </span>
              </div>
            </div>

            <div className="space-y-6 max-h-[500px] overflow-y-auto pr-2">
              {Object.entries(plansByNetwork).map(([networkName, plans]) => (
                <div key={networkName} className="space-y-3">
                  <div className="flex items-center gap-2 sticky top-0 bg-background py-2 z-10">
                    <h3 className="font-semibold text-base">{networkName}</h3>
                    <Badge variant="secondary" className="text-xs">{plans.length} plans</Badge>
                  </div>
                  <div className="rounded-lg border border-border/50 overflow-hidden">
                    <Table>
                      <TableHeader>
                        <TableRow className="bg-muted/30 hover:bg-muted/30">
                          <TableHead className="font-medium">Data Size</TableHead>
                          <TableHead className="text-right font-medium">Base Price</TableHead>
                          <TableHead className="text-right font-medium">Provider Cost</TableHead>
                          <TableHead className="text-right font-medium">Est. Profit</TableHead>
                          <TableHead className="text-right font-medium w-24">Actions</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {plans
                          .sort((a, b) => a.size_gb - b.size_gb)
                          .map((plan) => {
                            const costKey = `${plan.network_id}-${plan.size_gb}`;
                            const existingCost = costMap.get(costKey);
                            const providerCost = existingCost?.provider_cost || 0;
                            const estimatedProfit = plan.base_price - providerCost;
                            const isEditing = editingId === plan.id;
                            const profitMargin = plan.base_price > 0 ? (estimatedProfit / plan.base_price) * 100 : 0;

                            return (
                              <TableRow key={plan.id} className="group">
                                <TableCell className="font-medium">
                                  <Badge variant="outline" className="font-mono">
                                    {plan.size_gb}GB
                                  </Badge>
                                </TableCell>
                                <TableCell className="text-right font-mono text-sm">
                                  GH₵{plan.base_price.toFixed(2)}
                                </TableCell>
                                <TableCell className="text-right">
                                  {isEditing ? (
                                    <div className="flex items-center justify-end gap-1">
                                      <span className="text-xs text-muted-foreground">GH₵</span>
                                      <Input
                                        type="number"
                                        step="0.01"
                                        min="0"
                                        value={editValues[plan.id] || ""}
                                        onChange={(e) => setEditValues({ ...editValues, [plan.id]: e.target.value })}
                                        className="w-24 h-8 text-right text-sm font-mono"
                                        autoFocus
                                      />
                                    </div>
                                  ) : (
                                    <span className={cn(
                                      "font-mono text-sm",
                                      providerCost === 0 ? "text-muted-foreground italic" : ""
                                    )}>
                                      {providerCost === 0 ? "Not set" : `GH₵${providerCost.toFixed(2)}`}
                                    </span>
                                  )}
                                </TableCell>
                                <TableCell className="text-right">
                                  {providerCost > 0 ? (
                                    <div className="flex items-center justify-end gap-2">
                                      <span className={cn(
                                        "font-mono text-sm font-medium",
                                        estimatedProfit >= 0 ? "text-green-600 dark:text-green-400" : "text-red-600 dark:text-red-400"
                                      )}>
                                        GH₵{estimatedProfit.toFixed(2)}
                                      </span>
                                      <Badge 
                                        variant={profitMargin >= 20 ? "default" : profitMargin >= 10 ? "secondary" : "destructive"}
                                        className="text-[10px] px-1.5"
                                      >
                                        {profitMargin.toFixed(0)}%
                                      </Badge>
                                    </div>
                                  ) : (
                                    <span className="text-muted-foreground">-</span>
                                  )}
                                </TableCell>
                                <TableCell className="text-right">
                                  {isEditing ? (
                                    <div className="flex justify-end gap-1">
                                      <Button
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8 text-green-600 hover:text-green-700 hover:bg-green-50"
                                        onClick={() => handleSave(plan)}
                                        disabled={upsertCostMutation.isPending}
                                      >
                                        <Save className="h-4 w-4" />
                                      </Button>
                                      <Button
                                        size="icon"
                                        variant="ghost"
                                        className="h-8 w-8 text-muted-foreground hover:text-foreground"
                                        onClick={handleCancel}
                                        disabled={upsertCostMutation.isPending}
                                      >
                                        <X className="h-4 w-4" />
                                      </Button>
                                    </div>
                                  ) : (
                                    <Button
                                      size="icon"
                                      variant="ghost"
                                      className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                                      onClick={() => handleStartEdit(plan.id, providerCost)}
                                    >
                                      <Edit2 className="h-4 w-4" />
                                    </Button>
                                  )}
                                </TableCell>
                              </TableRow>
                            );
                          })}
                      </TableBody>
                    </Table>
                  </div>
                </div>
              ))}

              {Object.keys(plansByNetwork).length === 0 && (
                <div className="text-center py-12 text-muted-foreground">
                  <Settings className="h-12 w-12 mx-auto mb-3 opacity-30" />
                  <p className="font-medium">No data plans found</p>
                  <p className="text-sm">Add data plans in the Global Pricing page first.</p>
                </div>
              )}
            </div>
          </TabsContent>

          <TabsContent value="paste" className="p-6 pt-4 space-y-4 mt-0">
            <div className="grid md:grid-cols-2 gap-6">
              {/* Paste Input */}
              <div className="space-y-3">
                <div>
                  <Label className="text-sm font-medium">Select Network</Label>
                  <Select value={pasteNetwork} onValueChange={setPasteNetwork}>
                    <SelectTrigger className="mt-1.5">
                      <SelectValue placeholder="Choose network for pasted costs" />
                    </SelectTrigger>
                    <SelectContent>
                      {networks.map((network) => (
                        <SelectItem key={network.id} value={network.id}>
                          {network.name}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div>
                  <Label className="text-sm font-medium">Paste Cost Data</Label>
                  <p className="text-xs text-muted-foreground mt-0.5 mb-2">
                    Format: <code className="bg-muted px-1 rounded">1GB - 5.50</code> or <code className="bg-muted px-1 rounded">1 5.50</code> per line
                  </p>
                  <Textarea
                    ref={textareaRef}
                    placeholder={`Paste your costs here. Examples:\n1GB - 5.50\n2GB = 10.00\n5 22.50\n10GB: 40.00`}
                    value={pasteText}
                    onChange={(e) => handlePasteChange(e.target.value)}
                    className="min-h-[250px] font-mono text-sm resize-none"
                  />
                </div>

                <div className="flex gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleClearPaste}
                    disabled={!pasteText}
                    className="gap-2"
                  >
                    <Trash2 className="h-4 w-4" />
                    Clear
                  </Button>
                </div>
              </div>

              {/* Preview */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <Label className="text-sm font-medium">Preview</Label>
                  {parsedCosts.length > 0 && (
                    <div className="flex gap-2">
                      <Badge variant="secondary" className="text-xs">
                        <Check className="h-3 w-3 mr-1 text-green-500" />
                        {validParsedCount} valid
                      </Badge>
                      {invalidParsedCount > 0 && (
                        <Badge variant="destructive" className="text-xs">
                          <X className="h-3 w-3 mr-1" />
                          {invalidParsedCount} invalid
                        </Badge>
                      )}
                    </div>
                  )}
                </div>

                <div className="border border-border rounded-lg overflow-hidden">
                  <div className="max-h-[280px] overflow-y-auto">
                    {parsedCosts.length > 0 ? (
                      <Table>
                        <TableHeader>
                          <TableRow className="bg-muted/30">
                            <TableHead className="text-xs">Size</TableHead>
                            <TableHead className="text-xs text-right">Cost</TableHead>
                            <TableHead className="text-xs text-right w-16">Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {parsedCosts.map((cost, idx) => (
                            <TableRow 
                              key={idx} 
                              className={cn(
                                !cost.isValid && "bg-red-50 dark:bg-red-950/20"
                              )}
                            >
                              <TableCell className="font-mono text-sm">
                                {cost.isValid ? `${cost.size_gb}GB` : "-"}
                              </TableCell>
                              <TableCell className="text-right font-mono text-sm">
                                GH₵{cost.cost.toFixed(2)}
                              </TableCell>
                              <TableCell className="text-right">
                                {cost.isValid ? (
                                  <Check className="h-4 w-4 text-green-500 ml-auto" />
                                ) : (
                                  <X className="h-4 w-4 text-red-500 ml-auto" />
                                )}
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    ) : (
                      <div className="flex flex-col items-center justify-center h-[280px] text-muted-foreground">
                        <ClipboardPaste className="h-10 w-10 mb-2 opacity-30" />
                        <p className="text-sm">Paste costs on the left to preview</p>
                      </div>
                    )}
                  </div>
                </div>

                {validParsedCount > 0 && (
                  <Button
                    className="w-full gap-2"
                    onClick={handleApplyPastedCosts}
                    disabled={!pasteNetwork || isPasting || bulkUpsertMutation.isPending}
                  >
                    {isPasting || bulkUpsertMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Apply {validParsedCount} Costs to {networks.find(n => n.id === pasteNetwork)?.name || "Selected Network"}
                  </Button>
                )}
              </div>
            </div>
          </TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}
