import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Users, Crown, TrendingUp, Loader2, MessageCircle, ArrowUpRight } from "lucide-react";
import { useCustomAgentTiers } from "@/hooks/useCustomAgentTiers";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

export function AgentContextInfo() {
  const { user, profile } = useAuth();

  const { data: parentAdmin, isLoading } = useQuery({
    queryKey: ["parent-admin", profile?.parent_id],
    queryFn: async () => {
      if (!profile?.parent_id) return null;
      
      const { data, error } = await supabase
        .from("profiles")
        .select("id, email, full_name, avatar_url, whatsapp_number, phone_number")
        .eq("id", profile.parent_id)
        .maybeSingle();
      
      if (error) throw error;
      return data;
    },
    enabled: !!profile?.parent_id,
  });

  const getInitials = (name: string | null | undefined, email?: string) => {
    if (name) {
      return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
    }
    return email?.slice(0, 2).toUpperCase() || "AD";
  };

  const { getTierInfo } = useCustomAgentTiers();
  const tierInfo = getTierInfo(profile?.pricing_tier || null);

  const openWhatsApp = () => {
    if (parentAdmin?.whatsapp_number) {
      const phone = parentAdmin.whatsapp_number.replace(/\D/g, "");
      window.open(`https://wa.me/${phone}`, "_blank");
    }
  };

  const requestTierUpgrade = () => {
    if (parentAdmin?.whatsapp_number) {
      const phone = parentAdmin.whatsapp_number.replace(/\D/g, "");
      const message = encodeURIComponent(
        `Hi ${parentAdmin.full_name || "Admin"}, I would like to request a tier upgrade from ${tierInfo.label}. My current account: ${profile?.full_name || profile?.email}`
      );
      window.open(`https://wa.me/${phone}?text=${message}`, "_blank");
    }
  };

  if (isLoading) {
    return (
      <Card className="glass">
        <CardContent className="pt-6 flex justify-center">
          <Loader2 className="h-6 w-6 animate-spin" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Users className="h-5 w-5" />
          Your Account Info
        </CardTitle>
        <CardDescription>
          Your pricing tier and admin details
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Pricing Tier */}
        <div className="p-4 rounded-lg bg-gradient-to-r from-primary/5 to-primary/10 border border-primary/20">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <TrendingUp className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-sm text-muted-foreground">Your Pricing Tier</p>
                <p className="font-semibold text-lg">{tierInfo.label}</p>
              </div>
            </div>
            <Badge className={cn("text-sm", tierInfo.color)}>
              {tierInfo.label}
            </Badge>
          </div>
          
          {/* Request Upgrade Button */}
          {parentAdmin?.whatsapp_number && (
            <Button
              variant="outline"
              size="sm"
              onClick={requestTierUpgrade}
              className="w-full mt-4 gap-2"
            >
              <ArrowUpRight className="h-4 w-4" />
              Request Tier Upgrade
            </Button>
          )}
          
          {!parentAdmin?.whatsapp_number && (
            <p className="text-xs text-muted-foreground mt-3">
              Contact your admin to upgrade your tier.
            </p>
          )}
        </div>

        {/* Parent Admin */}
        {parentAdmin ? (
          <div className="p-4 rounded-lg border border-border bg-card">
            <div className="flex items-center gap-2 mb-3">
              <Crown className="h-4 w-4 text-warning" />
              <span className="text-sm font-medium text-muted-foreground">Your Admin</span>
            </div>
            <div className="flex items-center gap-3">
              <Avatar className="h-12 w-12 border-2 border-primary/20">
                <AvatarImage src={parentAdmin.avatar_url || undefined} />
                <AvatarFallback className="bg-primary/10 text-primary font-bold">
                  {getInitials(parentAdmin.full_name, parentAdmin.email)}
                </AvatarFallback>
              </Avatar>
              <div className="flex-1">
                <p className="font-medium">{parentAdmin.full_name || "Admin"}</p>
                <p className="text-sm text-muted-foreground">{parentAdmin.email}</p>
              </div>
            </div>
            
            {parentAdmin.whatsapp_number && (
              <Button
                variant="outline"
                size="sm"
                onClick={openWhatsApp}
                className="w-full mt-4 gap-2"
              >
                <MessageCircle className="h-4 w-4 text-success" />
                Contact via WhatsApp
              </Button>
            )}

            {parentAdmin.phone_number && !parentAdmin.whatsapp_number && (
              <p className="text-xs text-muted-foreground mt-3">
                📞 {parentAdmin.phone_number}
              </p>
            )}
          </div>
        ) : (
          <div className="p-4 rounded-lg border border-border bg-muted/30 text-center">
            <Users className="h-8 w-8 text-muted-foreground mx-auto mb-2" />
            <p className="text-sm text-muted-foreground">No admin assigned</p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}