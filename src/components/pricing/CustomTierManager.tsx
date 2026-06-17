import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Plus, Trash2, Loader2, Tags } from "lucide-react";
import { useCustomAgentTiers } from "@/hooks/useCustomAgentTiers";
import { cn } from "@/lib/utils";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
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

const COLOR_OPTIONS = [
  { value: "bg-blue-500/10 text-blue-600", label: "Blue" },
  { value: "bg-purple-500/10 text-purple-600", label: "Purple" },
  { value: "bg-emerald-500/10 text-emerald-600", label: "Green" },
  { value: "bg-amber-500/10 text-amber-600", label: "Amber" },
  { value: "bg-rose-500/10 text-rose-600", label: "Rose" },
  { value: "bg-cyan-500/10 text-cyan-600", label: "Cyan" },
  { value: "bg-violet-500/10 text-violet-600", label: "Violet" },
  { value: "bg-orange-500/10 text-orange-600", label: "Orange" },
  { value: "bg-pink-500/10 text-pink-600", label: "Pink" },
  { value: "bg-teal-500/10 text-teal-600", label: "Teal" },
  { value: "bg-gray-500/10 text-gray-600", label: "Gray" },
];

export function CustomTierManager() {
  const { allTiers, isLoading, addTier, isAdding, deleteTier, isDeleting } = useCustomAgentTiers();
  const [open, setOpen] = useState(false);
  const [newTier, setNewTier] = useState({ label: "", description: "", color: "bg-blue-500/10 text-blue-600" });

  const handleAdd = () => {
    if (!newTier.label.trim()) return;
    addTier(
      {
        value: newTier.label.trim(),
        label: newTier.label.trim(),
        description: newTier.description.trim(),
        color: newTier.color,
      },
      {
        onSuccess: () => {
          setNewTier({ label: "", description: "", color: "bg-blue-500/10 text-blue-600" });
          setOpen(false);
        },
      }
    );
  };

  return (
    <Card className="glass">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="flex items-center gap-2">
              <Tags className="h-5 w-5" />
              Agent Pricing Tiers
            </CardTitle>
            <CardDescription>
              Manage custom pricing tiers for your agents
            </CardDescription>
          </div>
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger asChild>
              <Button size="sm" className="gap-2">
                <Plus className="h-4 w-4" />
                Add Tier
              </Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Custom Tier</DialogTitle>
                <DialogDescription>
                  Create a new pricing tier for your agents
                </DialogDescription>
              </DialogHeader>
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label>Tier Name</Label>
                  <Input
                    placeholder="e.g. Gold, Silver, VIP"
                    value={newTier.label}
                    onChange={(e) => setNewTier({ ...newTier, label: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Description (optional)</Label>
                  <Input
                    placeholder="Brief description of this tier"
                    value={newTier.description}
                    onChange={(e) => setNewTier({ ...newTier, description: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label>Color</Label>
                  <Select value={newTier.color} onValueChange={(v) => setNewTier({ ...newTier, color: v })}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {COLOR_OPTIONS.map((c) => (
                        <SelectItem key={c.value} value={c.value}>
                          <div className="flex items-center gap-2">
                            <Badge className={cn("text-xs", c.value)}>{c.label}</Badge>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <DialogFooter>
                <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
                <Button onClick={handleAdd} disabled={!newTier.label.trim() || isAdding}>
                  {isAdding ? <Loader2 className="h-4 w-4 animate-spin" /> : "Add Tier"}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </div>
      </CardHeader>
      <CardContent>
        {isLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {allTiers.map((tier) => (
              <div
                key={tier.value}
                className="flex items-center justify-between p-3 rounded-lg border border-border bg-card"
              >
                <div className="flex items-center gap-3 min-w-0">
                  <Badge className={cn("shrink-0", tier.color)}>{tier.label}</Badge>
                  <div className="min-w-0">
                    <p className="text-xs text-muted-foreground truncate">
                      {tier.description || (tier.isCustom ? "Custom tier" : "Default tier")}
                    </p>
                  </div>
                </div>
                {tier.isCustom && tier.id && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button variant="ghost" size="icon" className="shrink-0 h-8 w-8 text-destructive hover:text-destructive">
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Delete "{tier.label}" tier?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Agents currently assigned to this tier will keep their assignment but pricing may not resolve correctly. Consider reassigning agents first.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          onClick={() => deleteTier(tier.id!)}
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                        >
                          {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Delete"}
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
