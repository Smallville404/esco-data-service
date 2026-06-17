import { AlertCircle, Clock, X } from "lucide-react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { format } from "date-fns";
import { useState } from "react";
import type { OperationGate } from "@/hooks/useOperationGates";

interface GateBannerProps {
  gate: OperationGate;
  dismissible?: boolean;
}

export function GateBanner({ gate, dismissible = true }: GateBannerProps) {
  const [dismissed, setDismissed] = useState(false);

  if (gate.is_enabled || dismissed) return null;

  return (
    <Alert variant="destructive" className="mb-4">
      <AlertCircle className="h-4 w-4" />
      <AlertDescription className="flex items-center justify-between w-full">
        <div className="space-y-1">
          <span className="font-medium">{gate.display_name} is currently disabled</span>
          {gate.disabled_reason && (
            <p className="text-sm opacity-90">Reason: {gate.disabled_reason}</p>
          )}
          {gate.scheduled_resume_at && (
            <p className="text-sm flex items-center gap-1 opacity-90">
              <Clock className="w-3 h-3" />
              Expected resume: {format(new Date(gate.scheduled_resume_at), "PPp")}
            </p>
          )}
        </div>
        {dismissible && (
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 shrink-0"
            onClick={() => setDismissed(true)}
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </AlertDescription>
    </Alert>
  );
}

interface GateBlockerProps {
  gate: OperationGate;
  children: React.ReactNode;
}

export function GateBlocker({ gate, children }: GateBlockerProps) {
  if (gate.is_enabled) {
    return <>{children}</>;
  }

  return (
    <div className="space-y-4">
      <GateBanner gate={gate} dismissible={false} />
      <div className="opacity-50 pointer-events-none select-none">
        {children}
      </div>
    </div>
  );
}
