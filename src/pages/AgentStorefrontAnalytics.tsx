import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import StoreAnalytics from "@/components/storefront/StoreAnalytics";
import { BarChart3 } from "lucide-react";

export default function AgentStorefrontAnalytics() {
  return (
    <div className="w-full max-w-none space-y-6 px-4 pb-8 pt-4 animate-fade-in sm:px-6">
      <div className="rounded-2xl border bg-gradient-to-br from-background via-background to-muted/40 p-4 shadow-sm sm:p-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground">
              <BarChart3 className="h-3.5 w-3.5 text-primary" />
              Analytics Overview
            </div>
            <h1 className="text-2xl font-bold text-foreground sm:text-3xl">
              Storefront Analytics
            </h1>
            <p className="text-sm text-muted-foreground sm:text-base">
              Track store performance and customer activity.
            </p>
          </div>
          <div className="hidden sm:block">
            <div className="rounded-xl border bg-background px-4 py-3 text-sm text-muted-foreground">
              Updated in real time
            </div>
          </div>
        </div>
      </div>

      <StoreAnalytics />
    </div>
  );
}
