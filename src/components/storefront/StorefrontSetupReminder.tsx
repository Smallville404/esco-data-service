import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Store, ExternalLink, Sparkles, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";

interface StorefrontSetupReminderProps {
  variant?: "dashboard" | "sidebar" | "toast";
  className?: string;
}

export function useStorefrontSetupStatus() {
  const { user, role } = useAuth();
  
  const { data: storeProfile, isLoading } = useQuery({
    queryKey: ["storefront-setup-status", user?.id],
    queryFn: async () => {
      if (!user?.id) return null;
      const { data, error } = await supabase
        .from("profiles")
        .select("store_name, store_username, store_is_active")
        .eq("id", user.id)
        .single();
      if (error) throw error;
      return data;
    },
    enabled: !!user?.id && (role === "admin" || role === "agent"),
  });
  
  // Check if storefront is set up based on required fields
  const isStorefrontSetup = Boolean(
    storeProfile?.store_name &&
    storeProfile?.store_username &&
    storeProfile?.store_is_active !== false
  );
  
  // Only show for admin and agent roles
  const shouldShowReminder = (role === "admin" || role === "agent") && !isStorefrontSetup && !isLoading;
  
  return {
    isStorefrontSetup,
    shouldShowReminder,
    storeName: storeProfile?.store_name,
    storeUsername: storeProfile?.store_username,
    storeIsActive: storeProfile?.store_is_active,
    isLoading,
  };
}

export function StorefrontSetupReminder({ variant = "dashboard", className }: StorefrontSetupReminderProps) {
  const { shouldShowReminder, isStorefrontSetup } = useStorefrontSetupStatus();
  const { role } = useAuth();
  
  if (!shouldShowReminder || isStorefrontSetup) return null;

  const settingsLink = "/my-storefront";

  if (variant === "sidebar") {
    return (
      <div className={cn(
        "mx-3 mb-3 p-3 rounded-xl bg-gradient-to-br from-primary/10 via-primary/5 to-transparent border border-primary/20",
        className
      )}>
        <div className="flex items-start gap-2">
          <div className="h-8 w-8 rounded-lg bg-primary/20 flex items-center justify-center flex-shrink-0">
            <Store className="h-4 w-4 text-primary" />
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-xs font-semibold text-foreground">Setup Your Store</p>
            <p className="text-[10px] text-muted-foreground mt-0.5 leading-tight">
              Let customers buy directly without wallet top-up
            </p>
            <Button asChild size="sm" variant="link" className="h-auto p-0 text-xs mt-1">
              <Link to={settingsLink}>
                Set Up Now <ArrowRight className="h-3 w-3 ml-1" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  // Dashboard card variant
  return (
    <Card className={cn(
      "overflow-hidden border-primary/20 bg-gradient-to-br from-primary/5 via-transparent to-accent/5",
      className
    )}>
      <CardContent className="p-4 sm:p-6">
        <div className="flex flex-col sm:flex-row items-start gap-4">
          <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-primary to-primary/80 flex items-center justify-center shadow-lg shadow-primary/20">
            <Store className="h-6 w-6 text-primary-foreground" />
          </div>
          
          <div className="flex-1 space-y-2">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-semibold text-foreground">Set Up Your Storefront</h3>
              <Badge variant="secondary" className="text-xs bg-primary/10 text-primary border-0">
                <Sparkles className="h-3 w-3 mr-1" />
                New Feature
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Create your own store link and share it with customers. They can buy data bundles directly 
              and pay via mobile money — <strong>no wallet top-up required!</strong>
            </p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button asChild size="sm" className="shadow-sm">
                <Link to={settingsLink}>
                  <Store className="h-4 w-4 mr-2" />
                  Setup Storefront
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link to={settingsLink}>
                  <ExternalLink className="h-4 w-4 mr-2" />
                  Learn More
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// Toast reminder - call this function periodically
const TOAST_SHOWN_KEY = "storefront_toast_shown";
const TOAST_INTERVAL = 24 * 60 * 60 * 1000; // 24 hours

export function showStorefrontToastReminder(isStorefrontSetup: boolean, role: string | null) {
  if (isStorefrontSetup || (role !== "admin" && role !== "agent")) return;
  
  const lastShown = localStorage.getItem(TOAST_SHOWN_KEY);
  if (lastShown) {
    const elapsed = Date.now() - parseInt(lastShown, 10);
    if (elapsed < TOAST_INTERVAL) return;
  }
  
  localStorage.setItem(TOAST_SHOWN_KEY, Date.now().toString());
  
  const settingsLink = "/my-storefront";
  
  toast.info("💡 Did you know?", {
    description: "You can set up a storefront and share a link with customers. They pay directly via mobile money!",
    duration: 8000,
    action: {
      label: "Set Up Now",
      onClick: () => {
        window.location.href = settingsLink;
      },
    },
  });
}
