import { AlertTriangle, Clock, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { format } from "date-fns";

interface MaintenancePageProps {
  message?: string;
  scheduledEnd?: string | null;
}

export function MaintenancePage({ 
  message = "System is under maintenance. Please check back soon.",
  scheduledEnd 
}: MaintenancePageProps) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardContent className="pt-6 text-center space-y-6">
          <div className="mx-auto w-16 h-16 rounded-full bg-warning/20 flex items-center justify-center">
            <AlertTriangle className="w-8 h-8 text-warning" />
          </div>
          
          <div className="space-y-2">
            <h1 className="text-2xl font-bold">Under Maintenance</h1>
            <p className="text-muted-foreground">{message}</p>
          </div>

          {scheduledEnd && (
            <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground bg-muted/50 rounded-lg p-3">
              <Clock className="w-4 h-4" />
              <span>
                Expected back: {format(new Date(scheduledEnd), "PPp")}
              </span>
            </div>
          )}

          <Button 
            variant="outline" 
            onClick={() => window.location.reload()}
            className="gap-2"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh Page
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
