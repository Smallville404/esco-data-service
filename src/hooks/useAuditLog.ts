import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import type { Json } from "@/integrations/supabase/types";

interface AuditLogParams {
  action: string;
  entityType: string;
  entityId?: string;
  oldData?: Record<string, unknown>;
  newData?: Record<string, unknown>;
}

export function useAuditLog() {
  const { user } = useAuth();

  const logEvent = async ({ action, entityType, entityId, oldData, newData }: AuditLogParams) => {
    if (!user?.id) return;

    try {
      const { error } = await supabase.rpc("log_audit_event", {
        _user_id: user.id,
        _action: action,
        _entity_type: entityType,
        _entity_id: entityId || null,
        _old_data: (oldData || null) as Json,
        _new_data: (newData || null) as Json,
      });

      if (error) {
        console.error("Failed to log audit event:", error);
      }
    } catch (err) {
      console.error("Audit log error:", err);
    }
  };

  return { logEvent };
}
