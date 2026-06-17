import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { Sparkles, ArrowRight, Zap, TrendingUp, Shield, Loader2, CheckCircle, Phone } from "lucide-react";
import { cn } from "@/lib/utils";

const UPGRADE_BENEFITS = [
  { icon: TrendingUp, text: "Better wholesale pricing" },
  { icon: Zap, text: "Priority order processing" },
  { icon: Shield, text: "Super Agent badge & status" },
];

export function TierUpgradeCard() {
  const { user, profile, refreshProfile } = useAuth();
  const [loading, setLoading] = useState(false);
  const [phone, setPhone] = useState("");
  const [polling, setPolling] = useState(false);
  const [pollRef, setPollRef] = useState<string | null>(null);
  const pollTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const pollCount = useRef(0);

  // Pre-fill phone from profile
  useEffect(() => {
    if (profile?.phone_number && !phone) {
      setPhone(profile.phone_number);
    }
  }, [profile]);

  // Cleanup polling on unmount
  useEffect(() => {
    return () => {
      if (pollTimer.current) clearInterval(pollTimer.current);
    };
  }, []);

  const isEligible = profile?.role === "admin" && 
    (profile?.pricing_tier === "customer" || !profile?.pricing_tier);

  const startPolling = (reference: string) => {
    setPollRef(reference);
    setPolling(true);
    pollCount.current = 0;

    pollTimer.current = setInterval(async () => {
      pollCount.current++;
      if (pollCount.current > 40) { // ~2 minutes
        clearInterval(pollTimer.current!);
        pollTimer.current = null;
        setPolling(false);
        setPollRef(null);
        toast({ title: "Timeout", description: "Payment verification timed out. If you paid, it will be processed shortly.", variant: "destructive" });
        return;
      }

      try {
        const { data, error } = await supabase.functions.invoke("tier-upgrade-payment", {
          body: { action: "verify", reference, userId: user?.id },
        });

        if (error) return; // keep polling

        if (data?.success) {
          clearInterval(pollTimer.current!);
          pollTimer.current = null;
          setPolling(false);
          setPollRef(null);
          toast({ title: "🎉 Tier Upgraded!", description: "You are now a Super Agent! Enjoy better pricing." });
          await refreshProfile();
          return;
        }

        if (data?.error === "Payment failed") {
          clearInterval(pollTimer.current!);
          pollTimer.current = null;
          setPolling(false);
          setPollRef(null);
          toast({ title: "Payment failed", description: "The payment was not completed. Please try again.", variant: "destructive" });
          return;
        }

        // Still pending - continue polling
      } catch {
        // Network error, keep polling
      }
    }, 3000);
  };

  const handleUpgrade = async () => {
    if (!user?.id) return;
    if (!phone || phone.replace(/\D/g, "").length < 10) {
      toast({ title: "Invalid phone", description: "Please enter a valid mobile money number.", variant: "destructive" });
      return;
    }

    setLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("tier-upgrade-payment", {
        body: { action: "initialize", userId: user.id, phone },
      });
      if (error) throw error;
      if (data?.success && data?.reference) {
        toast({ title: "Payment prompt sent!", description: "Please approve the payment on your phone." });
        startPolling(data.reference);
      } else {
        toast({ title: "Error", description: data?.error || "Could not initialize payment.", variant: "destructive" });
      }
    } catch (err: any) {
      toast({ title: "Error", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  if (!isEligible) return null;

  return (
    <Card className="relative overflow-hidden border-2 border-primary/30 bg-gradient-to-br from-primary/5 via-background to-accent/10">
      <div className="absolute top-0 right-0 w-32 h-32 bg-primary/10 rounded-full -translate-y-1/2 translate-x-1/2 blur-2xl" />
      <div className="absolute bottom-0 left-0 w-24 h-24 bg-accent/15 rounded-full translate-y-1/2 -translate-x-1/2 blur-xl" />
      
      <CardContent className="relative p-6 space-y-5">
        {/* Header */}
        <div className="flex items-start justify-between">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <div className="h-10 w-10 rounded-xl bg-gradient-to-br from-primary to-primary/70 flex items-center justify-center shadow-lg shadow-primary/25">
                <Sparkles className="h-5 w-5 text-primary-foreground" />
              </div>
              <div>
                <h3 className="font-bold text-lg text-foreground">Upgrade to Super Agent</h3>
                <p className="text-xs text-muted-foreground">Unlock premium pricing & features</p>
              </div>
            </div>
          </div>
          <Badge className="bg-primary/10 text-primary border-primary/20 font-bold text-sm px-3 py-1">
            GHS 100
          </Badge>
        </div>

        {/* Benefits */}
        <div className="space-y-3">
          {UPGRADE_BENEFITS.map((benefit, i) => (
            <div key={i} className="flex items-center gap-3">
              <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <benefit.icon className="h-4 w-4 text-primary" />
              </div>
              <span className="text-sm text-foreground font-medium">{benefit.text}</span>
              <CheckCircle className="h-4 w-4 text-primary/50 ml-auto" />
            </div>
          ))}
        </div>

        {/* Current vs New tier */}
        <div className="flex items-center gap-3 p-3 rounded-xl bg-muted/50 border border-border/50">
          <Badge variant="outline" className="bg-muted text-muted-foreground">
            Customer
          </Badge>
          <ArrowRight className="h-4 w-4 text-primary animate-pulse" />
          <Badge className={cn("bg-cyan-500/10 text-cyan-600 border-cyan-500/20")}>
            ⭐ Super Agent
          </Badge>
        </div>

        {/* Phone input */}
        {!polling && (
          <div className="space-y-2">
            <Label htmlFor="upgrade-phone" className="text-sm font-medium flex items-center gap-1.5">
              <Phone className="h-3.5 w-3.5" />
              Mobile Money Number
            </Label>
            <Input
              id="upgrade-phone"
              type="tel"
              placeholder="e.g. 0241234567"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={loading}
              className="h-11"
            />
          </div>
        )}

        {/* Polling state */}
        {polling && (
          <div className="flex items-center gap-3 p-4 rounded-xl bg-primary/5 border border-primary/20">
            <Loader2 className="h-5 w-5 animate-spin text-primary" />
            <div>
              <p className="text-sm font-medium text-foreground">Waiting for payment approval...</p>
              <p className="text-xs text-muted-foreground">Please check your phone and approve the prompt</p>
            </div>
          </div>
        )}

        {/* CTA Button */}
        <Button
          onClick={handleUpgrade}
          disabled={loading || polling}
          className="w-full h-12 text-base font-semibold gap-2 bg-gradient-to-r from-primary to-primary/80 hover:from-primary/90 hover:to-primary/70 shadow-lg shadow-primary/20 transition-all duration-300 hover:shadow-xl hover:shadow-primary/30"
        >
          {loading ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : polling ? (
            <>
              <Loader2 className="h-5 w-5 animate-spin" />
              Verifying Payment...
            </>
          ) : (
            <>
              <Zap className="h-5 w-5" />
              Pay GHS 100 & Upgrade Now
            </>
          )}
        </Button>

        <p className="text-xs text-center text-muted-foreground">
          Secure payment via Mobile Money • Instant upgrade
        </p>
      </CardContent>
    </Card>
  );
}
