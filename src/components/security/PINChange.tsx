import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { Loader2, Key } from "lucide-react";

export function PINChange() {
  const { user } = useAuth();
  const [currentPin, setCurrentPin] = useState("");
  const [newPin, setNewPin] = useState("");
  const [confirmPin, setConfirmPin] = useState("");

  const changePinMutation = useMutation({
    mutationFn: async ({ newPin }: { newPin: string }) => {
      // Hash and save the new PIN
      const { data, error } = await supabase.functions.invoke("hash-pin", {
        body: {
          action: "hash",
          pin: newPin,
          user_id: user?.id,
        },
      });

      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data;
    },
    onSuccess: () => {
      toast({ title: "PIN Updated", description: "Your login PIN has been changed successfully." });
      setCurrentPin("");
      setNewPin("");
      setConfirmPin("");
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    
    if (newPin.length < 4 || newPin.length > 6) {
      toast({ title: "Error", description: "PIN must be 4-6 digits", variant: "destructive" });
      return;
    }
    
    if (!/^\d+$/.test(newPin)) {
      toast({ title: "Error", description: "PIN must contain only numbers", variant: "destructive" });
      return;
    }
    
    if (newPin !== confirmPin) {
      toast({ title: "Error", description: "PINs do not match", variant: "destructive" });
      return;
    }
    
    changePinMutation.mutate({ newPin });
  };

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Key className="h-5 w-5" />
          Change Login PIN
        </CardTitle>
        <CardDescription>
          Update your 4-6 digit PIN for phone + PIN authentication
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="newPin">New PIN</Label>
            <Input
              id="newPin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={newPin}
              onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ""))}
              placeholder="Enter 4-6 digit PIN"
              className="bg-background"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="confirmPin">Confirm New PIN</Label>
            <Input
              id="confirmPin"
              type="password"
              inputMode="numeric"
              pattern="[0-9]*"
              maxLength={6}
              value={confirmPin}
              onChange={(e) => setConfirmPin(e.target.value.replace(/\D/g, ""))}
              placeholder="Re-enter PIN"
              className="bg-background"
            />
          </div>
          <div className="flex justify-end">
            <Button type="submit" variant="outline" disabled={changePinMutation.isPending}>
              {changePinMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
              Update PIN
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
