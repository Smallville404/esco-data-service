import { useState, useEffect } from "react";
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
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Loader2, AlertTriangle } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Transaction } from "./types";

interface EditOrderDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  order: Transaction | null;
  availablePlans: { id: string; size_gb: number; network_name: string }[];
  onSave: (orderId: string, data: { phone_number: string; plan_id: string }) => Promise<void>;
  isLoading: boolean;
}

// Normalize phone number to start with 0
export function normalizePhoneNumber(phone: string): string {
  const cleaned = phone.replace(/[^0-9]/g, "");
  
  // If starts with 233 (Ghana country code), replace with 0
  if (cleaned.startsWith("233") && cleaned.length >= 12) {
    return "0" + cleaned.slice(3);
  }
  
  // If starts with +233
  if (phone.startsWith("+233")) {
    return "0" + cleaned.slice(3);
  }
  
  // If doesn't start with 0 but is 9 digits, add 0
  if (!cleaned.startsWith("0") && cleaned.length === 9) {
    return "0" + cleaned;
  }
  
  // Already starts with 0 or other format
  return cleaned;
}

export function EditOrderDialog({
  open,
  onOpenChange,
  order,
  availablePlans,
  onSave,
  isLoading,
}: EditOrderDialogProps) {
  const [phoneNumber, setPhoneNumber] = useState("");
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [error, setError] = useState<string | null>(null);

  // Initialize form when order changes
  useEffect(() => {
    if (order) {
      // Normalize the phone number when loading
      setPhoneNumber(normalizePhoneNumber(order.phone_number || ""));
      setSelectedPlanId(order.plan_id || "");
      setError(null);
    }
  }, [order]);

  const handlePhoneChange = (value: string) => {
    // Only allow digits
    const cleaned = value.replace(/[^0-9]/g, "");
    setPhoneNumber(cleaned);
    setError(null);
  };

  const validateForm = (): boolean => {
    // Validate phone number
    if (!phoneNumber || phoneNumber.length !== 10) {
      setError("Phone number must be exactly 10 digits");
      return false;
    }

    if (!phoneNumber.startsWith("0")) {
      setError("Phone number must start with 0");
      return false;
    }

    if (!selectedPlanId) {
      setError("Please select a data plan");
      return false;
    }

    return true;
  };

  const handleSave = async () => {
    if (!order || !validateForm()) return;

    try {
      await onSave(order.id, {
        phone_number: phoneNumber,
        plan_id: selectedPlanId,
      });
      onOpenChange(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to update order");
    }
  };

  const currentPlan = availablePlans.find((p) => p.id === selectedPlanId);
  const originalPlan = order?.data_plans;
  const hasChanges =
    phoneNumber !== normalizePhoneNumber(order?.phone_number || "") ||
    selectedPlanId !== order?.plan_id;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Edit Order</DialogTitle>
          <DialogDescription>
            Update the phone number or data plan for order #{order?.id.slice(0, 8)}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={(e) => { e.preventDefault(); handleSave(); }}>
          <div className="space-y-4 py-4">
            {error && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            )}

            <div className="space-y-2">
              <Label htmlFor="phone">Phone Number</Label>
              <Input
                id="phone"
                value={phoneNumber}
                onChange={(e) => handlePhoneChange(e.target.value)}
                placeholder="0241234567"
                maxLength={10}
              />
              <p className="text-xs text-muted-foreground">
                Must be 10 digits starting with 0
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="plan">Data Plan (GB)</Label>
              <Select value={selectedPlanId} onValueChange={setSelectedPlanId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select data plan" />
                </SelectTrigger>
                <SelectContent>
                  {availablePlans.map((plan) => (
                    <SelectItem key={plan.id} value={plan.id}>
                      {plan.size_gb} GB - {plan.network_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {originalPlan && currentPlan && selectedPlanId !== order?.plan_id && (
                <p className="text-xs text-muted-foreground">
                  Changing from {originalPlan.size_gb}GB to {currentPlan.size_gb}GB
                </p>
              )}
            </div>

            {!hasChanges && (
              <p className="text-sm text-muted-foreground text-center">
                No changes made
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isLoading}>
              Cancel
            </Button>
            <Button type="submit" disabled={isLoading || !hasChanges}>
              {isLoading && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save Changes
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
