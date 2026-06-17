import { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useOperationGates, type OperationGate } from "@/hooks/useOperationGates";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { 
  Dialog, 
  DialogContent, 
  DialogDescription, 
  DialogFooter, 
  DialogHeader, 
  DialogTitle 
} from "@/components/ui/dialog";
import { 
  AlertTriangle, 
  Clock, 
  Lock, 
  Power, 
  PowerOff, 
  RefreshCw, 
  Settings, 
  Shield,
  Zap
} from "lucide-react";
import { format } from "date-fns";

export default function OperationGates() {
  const { profile } = useAuth();
  const { 
    gates, 
    gatesLoading, 
    maintenanceMode, 
    maintenanceLoading,
    toggleGate,
    toggleMaintenance,
  } = useOperationGates();

  const [selectedGate, setSelectedGate] = useState<OperationGate | null>(null);
  const [disableReason, setDisableReason] = useState("");
  const [scheduledResume, setScheduledResume] = useState("");
  const [showMaintenanceDialog, setShowMaintenanceDialog] = useState(false);
  const [maintenanceMessage, setMaintenanceMessage] = useState("");
  const [maintenanceEnd, setMaintenanceEnd] = useState("");

  if (profile?.role !== "super_admin") {
    return (
      <div className="p-6">
        <Card>
          <CardContent className="pt-6 text-center">
            <Shield className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
            <h2 className="text-xl font-semibold">Access Denied</h2>
            <p className="text-muted-foreground">
              Only Super Admins can access Operation Gates.
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const handleToggleGate = (gate: OperationGate) => {
    if (gate.is_enabled) {
      // Opening disable dialog
      setSelectedGate(gate);
      setDisableReason("");
      setScheduledResume("");
    } else {
      // Re-enabling gate
      toggleGate.mutate({ gateKey: gate.gate_key, isEnabled: true });
    }
  };

  const confirmDisableGate = () => {
    if (!selectedGate) return;
    
    toggleGate.mutate({
      gateKey: selectedGate.gate_key,
      isEnabled: false,
      reason: disableReason || undefined,
      scheduledResume: scheduledResume ? new Date(scheduledResume) : undefined,
    });
    setSelectedGate(null);
  };

  const handleToggleMaintenance = () => {
    if (maintenanceMode?.enabled) {
      toggleMaintenance.mutate({ enabled: false });
    } else {
      setShowMaintenanceDialog(true);
      setMaintenanceMessage(maintenanceMode?.message || "");
      setMaintenanceEnd("");
    }
  };

  const confirmEnableMaintenance = () => {
    toggleMaintenance.mutate({
      enabled: true,
      message: maintenanceMessage || undefined,
      scheduledEnd: maintenanceEnd ? new Date(maintenanceEnd) : undefined,
    });
    setShowMaintenanceDialog(false);
  };

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold flex items-center gap-2">
            <Settings className="w-6 h-6" />
            Operation Gates
          </h1>
          <p className="text-muted-foreground">
            Control platform features and maintenance mode
          </p>
        </div>
      </div>

      {/* Maintenance Mode Card */}
      <Card className={maintenanceMode?.enabled ? "border-destructive" : ""}>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5" />
            Maintenance Mode
          </CardTitle>
          <CardDescription>
            When enabled, all users see a maintenance page and APIs return 503
          </CardDescription>
        </CardHeader>
        <CardContent>
          {maintenanceLoading ? (
            <Skeleton className="h-10 w-full" />
          ) : (
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <Badge variant={maintenanceMode?.enabled ? "destructive" : "secondary"}>
                    {maintenanceMode?.enabled ? "ACTIVE" : "OFF"}
                  </Badge>
                  {maintenanceMode?.scheduled_end && (
                    <span className="text-sm text-muted-foreground flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      Ends: {format(new Date(maintenanceMode.scheduled_end), "PPp")}
                    </span>
                  )}
                </div>
                {maintenanceMode?.enabled && maintenanceMode.message && (
                  <p className="text-sm text-muted-foreground">
                    Message: {maintenanceMode.message}
                  </p>
                )}
              </div>
              <Button
                variant={maintenanceMode?.enabled ? "destructive" : "default"}
                onClick={handleToggleMaintenance}
                disabled={toggleMaintenance.isPending}
                className="gap-2"
              >
                {maintenanceMode?.enabled ? (
                  <>
                    <Power className="w-4 h-4" />
                    Disable
                  </>
                ) : (
                  <>
                    <PowerOff className="w-4 h-4" />
                    Enable
                  </>
                )}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Operation Gates Grid */}
      <div className="grid gap-4 md:grid-cols-2">
        {gatesLoading ? (
          Array.from({ length: 6 }).map((_, i) => (
            <Card key={i}>
              <CardContent className="pt-6">
                <Skeleton className="h-20 w-full" />
              </CardContent>
            </Card>
          ))
        ) : (
          gates?.map((gate) => (
            <Card 
              key={gate.id} 
              className={!gate.is_enabled ? "border-destructive/50 bg-destructive/5" : ""}
            >
              <CardContent className="pt-6">
                <div className="flex items-start justify-between gap-4">
                  <div className="space-y-2 flex-1">
                    <div className="flex items-center gap-2">
                      <h3 className="font-medium">{gate.display_name}</h3>
                      {gate.requires_2fa && (
                        <Lock className="w-3.5 h-3.5 text-muted-foreground" />
                      )}
                    </div>
                    <p className="text-sm text-muted-foreground">{gate.description}</p>
                    
                    {!gate.is_enabled && (
                      <div className="space-y-1 pt-2 border-t">
                        {gate.disabled_reason && (
                          <p className="text-sm text-destructive">
                            Reason: {gate.disabled_reason}
                          </p>
                        )}
                        {gate.scheduled_resume_at && (
                          <p className="text-sm text-muted-foreground flex items-center gap-1">
                            <RefreshCw className="w-3 h-3" />
                            Resumes: {format(new Date(gate.scheduled_resume_at), "PPp")}
                          </p>
                        )}
                        {gate.disabled_at && (
                          <p className="text-xs text-muted-foreground">
                            Disabled: {format(new Date(gate.disabled_at), "PPp")}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                  
                  <Switch
                    checked={gate.is_enabled}
                    onCheckedChange={() => handleToggleGate(gate)}
                    disabled={toggleGate.isPending}
                  />
                </div>
              </CardContent>
            </Card>
          ))
        )}
      </div>

      {/* Info Card */}
      <Card>
        <CardContent className="pt-6">
          <div className="flex items-start gap-3">
            <Zap className="w-5 h-5 text-primary mt-0.5" />
            <div className="space-y-1">
              <h4 className="font-medium">How Operation Gates Work</h4>
              <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
                <li>Disabled gates block related UI flows and API calls</li>
                <li>Gates with <Lock className="w-3 h-3 inline" /> require 2FA verification to toggle</li>
                <li>All toggle actions are logged in the audit trail</li>
                <li>Scheduled resume times automatically re-enable gates</li>
                <li>Agents see banners when features are disabled</li>
              </ul>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Disable Gate Dialog */}
      <Dialog open={!!selectedGate} onOpenChange={() => setSelectedGate(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <PowerOff className="w-5 h-5 text-destructive" />
              Disable {selectedGate?.display_name}
            </DialogTitle>
            <DialogDescription>
              This will prevent users from using this feature until re-enabled.
              {selectedGate?.requires_2fa && " You'll need to verify with 2FA."}
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="reason">Reason (optional)</Label>
              <Textarea
                id="reason"
                placeholder="Enter reason for disabling..."
                value={disableReason}
                onChange={(e) => setDisableReason(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="resume">Scheduled Resume (optional)</Label>
              <Input
                id="resume"
                type="datetime-local"
                value={scheduledResume}
                onChange={(e) => setScheduledResume(e.target.value)}
              />
              <p className="text-xs text-muted-foreground">
                Gate will automatically re-enable at this time
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedGate(null)}>
              Cancel
            </Button>
            <Button 
              variant="destructive" 
              onClick={confirmDisableGate}
              disabled={toggleGate.isPending}
            >
              {toggleGate.isPending ? "Disabling..." : "Disable Gate"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Enable Maintenance Dialog */}
      <Dialog open={showMaintenanceDialog} onOpenChange={setShowMaintenanceDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-destructive" />
              Enable Maintenance Mode
            </DialogTitle>
            <DialogDescription>
              All users will see a maintenance page. APIs will return 503 status.
              You'll need to verify with 2FA.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="message">Maintenance Message</Label>
              <Textarea
                id="message"
                placeholder="System is under maintenance..."
                value={maintenanceMessage}
                onChange={(e) => setMaintenanceMessage(e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="end">Scheduled End (optional)</Label>
              <Input
                id="end"
                type="datetime-local"
                value={maintenanceEnd}
                onChange={(e) => setMaintenanceEnd(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowMaintenanceDialog(false)}>
              Cancel
            </Button>
            <Button 
              variant="destructive" 
              onClick={confirmEnableMaintenance}
              disabled={toggleMaintenance.isPending}
            >
              {toggleMaintenance.isPending ? "Enabling..." : "Enable Maintenance"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
