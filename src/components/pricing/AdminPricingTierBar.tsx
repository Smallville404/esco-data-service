import { useState } from "react";
import { Plus, Trash2, Loader2, Tags, Users } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import {
  useAdminPricingTiers,
  type AdminPricingTierRow,
} from "@/hooks/useAdminPricingTiers";

const COLOR_OPTIONS = [
  { value: "bg-blue-500/10 text-blue-600", label: "Blue" },
  { value: "bg-purple-500/10 text-purple-600", label: "Purple" },
  { value: "bg-emerald-500/10 text-emerald-600", label: "Green" },
  { value: "bg-amber-500/10 text-amber-600", label: "Amber" },
  { value: "bg-rose-500/10 text-rose-600", label: "Rose" },
  { value: "bg-cyan-500/10 text-cyan-600", label: "Cyan" },
  { value: "bg-violet-500/10 text-violet-600", label: "Violet" },
  { value: "bg-orange-500/10 text-orange-600", label: "Orange" },
  { value: "bg-gray-500/10 text-gray-600", label: "Gray" },
];

function TierChip({
  tier,
  onDelete,
  isDeleting,
}: {
  tier: AdminPricingTierRow;
  onDelete: (tier: AdminPricingTierRow) => void;
  isDeleting: boolean;
}) {
  const canDelete = !tier.is_system && tier.userCount === 0;

  return (
    <span className="pricing-console-tier-chip">
      <Badge className={cn("shrink-0 border-0", tier.color)}>{tier.label}</Badge>
      <span className="pricing-console-tier-chip-meta">
        <Users className="h-3 w-3" />
        {tier.userCount}
      </span>
      {canDelete ? (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              className="pricing-console-tier-chip-remove"
              aria-label={`Remove ${tier.label} tier`}
              disabled={isDeleting}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Remove &quot;{tier.label}&quot; tier?</AlertDialogTitle>
              <AlertDialogDescription>
                This removes package and AFA pricing for this tier. It cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => onDelete(tier)}
                className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              >
                {isDeleting ? <Loader2 className="h-4 w-4 animate-spin" /> : "Remove Tier"}
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      ) : tier.userCount > 0 ? (
        <span
          className="pricing-console-tier-chip-locked"
          title="Users assigned — reassign before removing"
        >
          <Users className="h-3 w-3" />
        </span>
      ) : null}
    </span>
  );
}

export function AdminPricingTierBar() {
  const { tiers, isLoading, addTier, isAddingTier, deleteTier, isDeletingTier } =
    useAdminPricingTiers();
  const [open, setOpen] = useState(false);
  const [newTier, setNewTier] = useState({
    label: "",
    description: "",
    color: "bg-blue-500/10 text-blue-600",
  });

  const handleAdd = () => {
    if (!newTier.label.trim()) return;
    addTier(
      {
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
    <div className="pricing-console-tiers-bar">
      <div className="pricing-console-tiers-bar-head">
        <div className="min-w-0">
          <p className="pricing-console-tiers-bar-title">
            <Tags className="h-4 w-4 text-[#f97316]" />
            Pricing tiers
          </p>
          <p className="pricing-console-tiers-bar-sub">
            Add or remove admin pricing tiers. Remove only when no users are assigned.
          </p>
        </div>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <button type="button" className="pricing-console-outline-btn shrink-0">
              <Plus className="h-4 w-4" />
              Add Tier
            </button>
          </DialogTrigger>
          <DialogContent className="sm:max-w-md bg-background">
            <DialogHeader>
              <DialogTitle>Add Pricing Tier</DialogTitle>
              <DialogDescription>
                Creates tier rows for all packages and AFA registration pricing.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-2">
              <div className="space-y-2">
                <Label htmlFor="tier-label">Tier name</Label>
                <Input
                  id="tier-label"
                  placeholder="e.g. Gold, VIP Plus"
                  value={newTier.label}
                  onChange={(e) => setNewTier((p) => ({ ...p, label: e.target.value }))}
                  className="bg-input"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="tier-desc">Description (optional)</Label>
                <Input
                  id="tier-desc"
                  placeholder="Brief description"
                  value={newTier.description}
                  onChange={(e) => setNewTier((p) => ({ ...p, description: e.target.value }))}
                  className="bg-input"
                />
              </div>
              <div className="space-y-2">
                <Label>Color</Label>
                <Select
                  value={newTier.color}
                  onValueChange={(value) => setNewTier((p) => ({ ...p, color: value }))}
                >
                  <SelectTrigger className="bg-input">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {COLOR_OPTIONS.map((option) => (
                      <SelectItem key={option.value} value={option.value}>
                        <Badge className={cn("text-xs", option.value)}>{option.label}</Badge>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={handleAdd}
                disabled={!newTier.label.trim() || isAddingTier}
              >
                {isAddingTier ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Adding...
                  </>
                ) : (
                  "Add Tier"
                )}
              </Button>
            </DialogFooter>
          </DialogContent>
        </Dialog>
      </div>

      {isLoading ? (
        <div className="flex justify-center py-4">
          <Loader2 className="h-5 w-5 animate-spin text-[#f97316]" />
        </div>
      ) : (
        <div className="pricing-console-tiers-chip-list">
          {tiers.map((tier) => (
            <TierChip
              key={tier.id}
              tier={tier}
              onDelete={deleteTier}
              isDeleting={isDeletingTier}
            />
          ))}
        </div>
      )}
    </div>
  );
}
