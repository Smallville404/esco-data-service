import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "@/hooks/use-toast";
import { Copy, Share2, QrCode, Loader2, RefreshCw, Link } from "lucide-react";
import { ReferralShare } from "@/components/referral/ReferralShare";

export function AdminReferralCode() {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();

  const { data: referralCode, isLoading: codeLoading } = useQuery({
    queryKey: ["admin-referral-code", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("admin_referral_codes")
        .select("*")
        .eq("admin_id", user?.id)
        .eq("is_active", true)
        .maybeSingle();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id && profile?.role === "admin",
  });

  const generateCodeMutation = useMutation({
    mutationFn: async () => {
      await supabase
        .from("admin_referral_codes")
        .update({ is_active: false })
        .eq("admin_id", user?.id);

      const newCode = Math.random().toString(36).substring(2, 10).toUpperCase();
      const { error } = await supabase.from("admin_referral_codes").insert({
        admin_id: user?.id,
        code: newCode,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "New code generated", description: "Your referral code has been updated." });
      queryClient.invalidateQueries({ queryKey: ["admin-referral-code"] });
    },
    onError: (error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const copyCode = () => {
    if (referralCode?.code) {
      navigator.clipboard.writeText(referralCode.code);
      toast({ title: "Copied!", description: "Referral code copied to clipboard." });
    }
  };

  const shareCode = () => {
    if (referralCode?.code) {
      const shareUrl = `${window.location.origin}/auth?ref=${referralCode.code}`;
      navigator.clipboard.writeText(shareUrl);
      toast({ title: "Copied!", description: "Signup link copied to clipboard." });
    }
  };

  if (profile?.role !== "admin") return null;

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Link className="h-5 w-5" />
          Agent Referral Code
        </CardTitle>
        <CardDescription>
          Share this code with agents so they register under you
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {codeLoading ? (
          <div className="flex justify-center py-4">
            <Loader2 className="h-6 w-6 animate-spin text-primary" />
          </div>
        ) : referralCode ? (
          <>
            <div className="flex items-center gap-2">
              <div className="flex-1 p-4 bg-secondary/50 rounded-lg border border-border">
                <p className="text-xs text-muted-foreground mb-1">Your Referral Code</p>
                <p className="text-2xl font-mono font-bold text-primary tracking-widest">
                  {referralCode.code}
                </p>
              </div>
              <Button variant="outline" size="icon" onClick={copyCode}>
                <Copy className="h-4 w-4" />
              </Button>
            </div>
            <div className="text-sm text-muted-foreground">
              Used {referralCode.uses_count} time(s)
            </div>
            <div className="flex gap-2 flex-wrap">
              <ReferralShare
                referralCode={referralCode.code}
                userName={profile?.full_name || undefined}
                trigger={
                  <Button variant="default" className="flex-1 gap-2">
                    <QrCode className="h-4 w-4" />
                    Share with QR Code
                  </Button>
                }
              />
              <Button variant="outline" onClick={shareCode} className="flex-1">
                <Share2 className="h-4 w-4 mr-2" />
                Copy Link
              </Button>
              <Button
                variant="outline"
                size="icon"
                onClick={() => generateCodeMutation.mutate()}
                disabled={generateCodeMutation.isPending}
              >
                {generateCodeMutation.isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <RefreshCw className="h-4 w-4" />
                )}
              </Button>
            </div>
          </>
        ) : (
          <Button onClick={() => generateCodeMutation.mutate()} disabled={generateCodeMutation.isPending}>
            {generateCodeMutation.isPending && <Loader2 className="h-4 w-4 animate-spin mr-2" />}
            Generate Referral Code
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
