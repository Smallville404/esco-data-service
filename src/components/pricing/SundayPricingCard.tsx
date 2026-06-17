import { useState } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { useSundayPricing } from "@/hooks/useSundayPricing";
import { useAuth } from "@/contexts/AuthContext";
import { Sun, Calendar, Copy, ChevronDown, ChevronUp, Loader2, Power, PowerOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { SundayPricingTable } from "./SundayPricingTable";

export function SundayPricingCard() {
  const { user, profile } = useAuth();
  const [isExpanded, setIsExpanded] = useState(false);
  const {
    settings,
    settingsLoading,
    isSundayPricingActive,
    mtnPlans,
    plansLoading,
    sundayPricing,
    sundayPricingLoading,
    toggleForceOverride,
    copyRegularToSunday,
    isUpdating,
  } = useSundayPricing();

  const isSuperAdmin = profile?.role === "super_admin";
  const today = new Date();
  const isSunday = today.getDay() === 0;

  const handleForceOn = () => {
    if (!user?.id) return;
    toggleForceOverride({ enabled: true, value: true, userId: user.id });
  };

  const handleForceOff = () => {
    if (!user?.id) return;
    toggleForceOverride({ enabled: true, value: false, userId: user.id });
  };

  const handleAutoMode = () => {
    if (!user?.id) return;
    toggleForceOverride({ enabled: false, value: null, userId: user.id });
  };

  if (settingsLoading) {
    return (
      <Card className="glass border-mtn/20">
        <CardContent className="flex items-center justify-center py-8">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        </CardContent>
      </Card>
    );
  }

  const getOverrideStatus = () => {
    if (!settings?.force_override) return "auto";
    return settings.force_override_value ? "forced_on" : "forced_off";
  };

  const overrideStatus = getOverrideStatus();

  return (
    <Card className="glass border-mtn/20">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-mtn/10">
              <Sun className="h-5 w-5 text-mtn" />
            </div>
            <div>
              <CardTitle className="text-lg flex items-center gap-2">
                Sunday MTN Pricing
                {isSundayPricingActive && (
                  <Badge className="bg-mtn text-primary-foreground">
                    ACTIVE
                  </Badge>
                )}
              </CardTitle>
              <CardDescription>
                Automatically applies special prices every Sunday at midnight
              </CardDescription>
            </div>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setIsExpanded(!isExpanded)}
          >
            {isExpanded ? (
              <ChevronUp className="h-4 w-4" />
            ) : (
              <ChevronDown className="h-4 w-4" />
            )}
          </Button>
        </div>

        {/* Status badges */}
        <div className="flex flex-wrap gap-2 mt-3">
          <Badge
            variant="outline"
            className={cn(
              "gap-1",
              isSunday ? "border-mtn text-mtn" : "border-muted-foreground"
            )}
          >
            <Calendar className="h-3 w-3" />
            {isSunday ? "Today is Sunday" : "Mon-Sat (Regular prices)"}
          </Badge>

          {overrideStatus === "forced_on" && (
            <Badge className="bg-green-500/10 text-green-600 border-green-500/30">
              <Power className="h-3 w-3 mr-1" />
              Force ON
            </Badge>
          )}
          {overrideStatus === "forced_off" && (
            <Badge className="bg-red-500/10 text-red-600 border-red-500/30">
              <PowerOff className="h-3 w-3 mr-1" />
              Force OFF
            </Badge>
          )}
          {overrideStatus === "auto" && (
            <Badge variant="secondary">Auto Mode</Badge>
          )}
        </div>
      </CardHeader>

      {isExpanded && (
        <CardContent className="space-y-4 pt-0">
          <Separator />

          {/* Super Admin Override Controls */}
          {isSuperAdmin && (
            <div className="space-y-3">
              <Label className="text-sm font-medium">Override Controls</Label>
              <div className="flex flex-wrap gap-2">
                <Button
                  size="sm"
                  variant={overrideStatus === "forced_on" ? "default" : "outline"}
                  onClick={handleForceOn}
                  disabled={isUpdating}
                  className={cn(
                    overrideStatus === "forced_on" && "bg-green-600 hover:bg-green-700"
                  )}
                >
                  <Power className="h-4 w-4 mr-1" />
                  Force ON
                </Button>
                <Button
                  size="sm"
                  variant={overrideStatus === "forced_off" ? "default" : "outline"}
                  onClick={handleForceOff}
                  disabled={isUpdating}
                  className={cn(
                    overrideStatus === "forced_off" && "bg-red-600 hover:bg-red-700"
                  )}
                >
                  <PowerOff className="h-4 w-4 mr-1" />
                  Force OFF
                </Button>
                <Button
                  size="sm"
                  variant={overrideStatus === "auto" ? "default" : "outline"}
                  onClick={handleAutoMode}
                  disabled={isUpdating}
                >
                  Auto Mode
                </Button>
              </div>
              <p className="text-xs text-muted-foreground">
                Override the automatic Sunday schedule. When set to Auto, pricing switches based on the day of the week.
              </p>
              <Separator />
            </div>
          )}

          {/* Quick actions */}
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              onClick={() => copyRegularToSunday()}
              disabled={isUpdating || !mtnPlans?.length}
            >
              <Copy className="h-4 w-4 mr-1" />
              Copy Regular → Sunday
            </Button>
          </div>

          {/* Sunday Pricing Table */}
          {plansLoading || sundayPricingLoading ? (
            <div className="flex items-center justify-center py-8">
              <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
            </div>
          ) : (
            <SundayPricingTable />
          )}
        </CardContent>
      )}
    </Card>
  );
}
