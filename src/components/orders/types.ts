import { Database } from "@/integrations/supabase/types";

export const ORDER_STATUSES = [
  { value: "pending", label: "Pending", icon: "Clock", color: "bg-blue-500/10 text-blue-600 border-blue-500/20" },
  { value: "processing", label: "Processing", icon: "RefreshCw", color: "bg-yellow-500/10 text-yellow-600 border-yellow-500/20" },
  { value: "initiated", label: "Initiated", icon: "Play", color: "bg-purple-500/10 text-purple-600 border-purple-500/20" },
  { value: "in_progress", label: "In Progress", icon: "Loader2", color: "bg-indigo-500/10 text-indigo-600 border-indigo-500/20" },
  { value: "completed", label: "Completed", icon: "CheckCircle", color: "bg-green-500/10 text-green-600 border-green-500/20" },
  { value: "failed", label: "Failed", icon: "XCircle", color: "bg-red-500/10 text-red-600 border-red-500/20" },
  { value: "refunded", label: "Refunded", icon: "DollarSign", color: "bg-orange-500/10 text-orange-600 border-orange-500/20" },
  { value: "cancelled", label: "Cancelled", icon: "Ban", color: "bg-gray-500/10 text-gray-600 border-gray-500/20" },
  { value: "on_hold", label: "On Hold", icon: "Pause", color: "bg-amber-500/10 text-amber-600 border-amber-500/20" },
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number]["value"];

export interface Transaction {
  id: string;
  user_id: string;
  amount: number;
  type: string;
  status: string;
  source?: string;
  reference: string | null;
  phone_number: string | null;
  plan_id: string | null;
  created_at: string;
  refunded_at: string | null;
  refund_reference: string | null;
  refunded_by: string | null;
  refund_reason: string | null;
  trashed_at: string | null;
  trashed_by: string | null;
  metadata?: Record<string, any> | null;
  profiles?: {
    email: string;
    full_name: string | null;
    parent_id: string | null;
    avatar_url: string | null;
  };
  vendor_profile?: {
    email: string;
    full_name: string | null;
    avatar_url: string | null;
  };
  data_plans?: {
    size_gb: number;
    networks: {
      name: string;
    };
  } | null;
}

export interface OrderNote {
  id: string;
  transaction_id: string;
  user_id: string;
  note_type: string;
  message: string;
  created_at: string;
  profiles?: {
    full_name: string | null;
    email: string;
  };
}

export const REQUIRES_REASON = ["refunded", "cancelled"];
export const RISKY_TRANSITIONS = [
  { from: "completed", to: "failed" },
  { from: "completed", to: "refunded" },
];
