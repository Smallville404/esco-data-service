import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

export interface OperationGate {
  id: string;
  gate_key: string;
  display_name: string;
  description: string | null;
  is_enabled: boolean;
  disabled_reason: string | null;
  disabled_by: string | null;
  disabled_at: string | null;
  scheduled_resume_at: string | null;
  requires_2fa: boolean;
  created_at: string;
  updated_at: string;
}

export interface MaintenanceMode {
  enabled: boolean;
  message: string;
  scheduled_end: string | null;
  enabled_by: string | null;
  enabled_at: string | null;
}

export function useOperationGates() {
  const queryClient = useQueryClient();

  // Fetch all gates
  const { data: gates, isLoading: gatesLoading, error: gatesError } = useQuery({
    queryKey: ["operation-gates"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("operation_gates")
        .select("*")
        .order("display_name");
      
      if (error) throw error;
      return data as OperationGate[];
    },
  });

  // Fetch maintenance mode
  const { data: maintenanceMode, isLoading: maintenanceLoading } = useQuery({
    queryKey: ["maintenance-mode"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("platform_settings")
        .select("value")
        .eq("key", "maintenance_mode")
        .single();
      
      if (error) throw error;
      return data?.value as unknown as MaintenanceMode;
    },
  });

  // Subscribe to realtime updates
  useQuery({
    queryKey: ["operation-gates-realtime"],
    queryFn: async () => {
      const channel = supabase
        .channel("gates-changes")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "operation_gates" },
          () => {
            queryClient.invalidateQueries({ queryKey: ["operation-gates"] });
          }
        )
        .subscribe();

      return () => channel.unsubscribe();
    },
    staleTime: Infinity,
  });

  // Toggle gate mutation
  const toggleGate = useMutation({
    mutationFn: async ({
      gateKey,
      isEnabled,
      reason,
      scheduledResume,
    }: {
      gateKey: string;
      isEnabled: boolean;
      reason?: string;
      scheduledResume?: Date;
    }) => {
      const { data, error } = await supabase.rpc("toggle_operation_gate", {
        _gate_key: gateKey,
        _is_enabled: isEnabled,
        _reason: reason || null,
        _scheduled_resume: scheduledResume?.toISOString() || null,
      });

      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["operation-gates"] });
      toast.success(
        `${variables.gateKey} ${variables.isEnabled ? "enabled" : "disabled"}`
      );
    },
    onError: (error: Error) => {
      if (error.message.includes("2FA")) {
        toast.error("2FA verification required for this action");
      } else {
        toast.error(error.message);
      }
    },
  });

  // Toggle maintenance mode mutation
  const toggleMaintenance = useMutation({
    mutationFn: async ({
      enabled,
      message,
      scheduledEnd,
    }: {
      enabled: boolean;
      message?: string;
      scheduledEnd?: Date;
    }) => {
      const { data, error } = await supabase.rpc("toggle_maintenance_mode", {
        _enabled: enabled,
        _message: message || "System is under maintenance. Please check back soon.",
        _scheduled_end: scheduledEnd?.toISOString() || null,
      });

      if (error) throw error;
      return data;
    },
    onSuccess: (_, variables) => {
      queryClient.invalidateQueries({ queryKey: ["maintenance-mode"] });
      toast.success(
        `Maintenance mode ${variables.enabled ? "enabled" : "disabled"}`
      );
    },
    onError: (error: Error) => {
      if (error.message.includes("2FA")) {
        toast.error("2FA verification required for this action");
      } else {
        toast.error(error.message);
      }
    },
  });

  // Helper to check if a specific gate is open
  const isGateOpen = (gateKey: string): boolean => {
    const gate = gates?.find((g) => g.gate_key === gateKey);
    return gate?.is_enabled ?? true;
  };

  // Get a specific gate's info
  const getGate = (gateKey: string): OperationGate | undefined => {
    return gates?.find((g) => g.gate_key === gateKey);
  };

  return {
    gates,
    gatesLoading,
    gatesError,
    maintenanceMode,
    maintenanceLoading,
    toggleGate,
    toggleMaintenance,
    isGateOpen,
    getGate,
    isMaintenanceMode: maintenanceMode?.enabled ?? false,
  };
}

// Gate keys for type safety
export const GATE_KEYS = {
  NEW_REGISTRATIONS: "new_registrations",
  ORDER_PROCESSING: "order_processing",
  WALLET_DEPOSITS: "wallet_deposits",
  WALLET_WITHDRAWALS: "wallet_withdrawals",
  STOREFRONT_ORDERS: "storefront_orders",
  AFA_REGISTRATIONS: "afa_registrations",
  STREAMING_SUBSCRIPTIONS: "streaming_subscriptions",
} as const;

export type GateKey = (typeof GATE_KEYS)[keyof typeof GATE_KEYS];
