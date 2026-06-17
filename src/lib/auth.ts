import { supabase } from "@/integrations/supabase/client";
import type { User, Session } from "@supabase/supabase-js";

/** `admin` = platform user (merchant). `super_admin` = operator. Legacy `agent` may exist in DB only. */
export type AppRole = "super_admin" | "admin" | "agent";

export interface Profile {
  id: string;
  email: string;
  full_name: string | null;
  role: AppRole;
  parent_id: string | null;
  is_approved: boolean | null;
  created_at: string;
  updated_at: string;
  phone_number: string | null;
  pricing_tier: string | null;
  avatar_url: string | null;
  pin_hash: string | null;
  session_revoked_at: string | null;
  can_have_sub_agents: boolean;
}

export async function signUp(
  email: string,
  password: string,
  _role: AppRole = "agent",
  fullName?: string,
  parentId?: string
) {
  const redirectUrl = `${window.location.origin}/`;

  const { data, error } = await supabase.auth.signUp({
    email,
    password,
    options: {
      emailRedirectTo: redirectUrl,
      data: {
        full_name: fullName || email,
        parent_id: parentId,
      },
    },
  });

  return { data, error };
}

export async function signIn(email: string, password: string) {
  const { data, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  return { data, error };
}

export function looksLikePhoneLogin(identifier: string): boolean {
  const trimmed = identifier.trim();
  if (trimmed.includes("@")) return false;
  const digits = trimmed.replace(/\D/g, "");
  return digits.length >= 9;
}

export async function resolveLoginEmail(identifier: string): Promise<string> {
  const trimmed = identifier.trim();
  if (!looksLikePhoneLogin(trimmed)) {
    return trimmed;
  }

  const { data, error } = await supabase.rpc("resolve_login_email_by_phone", {
    p_phone: trimmed,
  });

  const result = data as { found?: boolean; email?: string; error?: string } | null;

  if (error) {
    throw new Error(error.message || "Unable to look up phone number.");
  }

  if (!result?.found || !result.email) {
    throw new Error("No account found with this phone number. Please sign up first.");
  }

  return result.email;
}

export async function signOut() {
  try {
    // Check if there's an active session first
    const { data: { session } } = await supabase.auth.getSession();
    
    // If no session exists, just clear local state and return success
    if (!session) {
      return { error: null };
    }
    
    const { error } = await supabase.auth.signOut();
    
    // Ignore "session_not_found" errors as they mean user is already signed out
    if (error?.message?.includes("session_not_found") || error?.message?.includes("Session not found")) {
      return { error: null };
    }
    
    return { error };
  } catch (err: any) {
    // Handle network errors or other exceptions gracefully
    console.error("Sign out error:", err);
    // If it's a session-related error, treat as success (user is logged out)
    if (err?.message?.includes("session")) {
      return { error: null };
    }
    return { error: err };
  }
}

export async function getSession() {
  const { data, error } = await supabase.auth.getSession();
  return { session: data.session, error };
}

export async function getProfile(userId: string): Promise<Profile | null> {
  // Fetch profile and role in parallel for security
  const [profileResult, roleResult] = await Promise.all([
    supabase
      .from("profiles")
      .select("*")
      .eq("id", userId)
      .maybeSingle(),
    supabase.rpc("get_user_role", { _user_id: userId })
  ]);

  if (profileResult.error) {
    console.error("Error fetching profile:", profileResult.error);
    return null;
  }

  if (!profileResult.data) {
    return null;
  }

  // Use role from secure user_roles table (via RPC) as source of truth
  // Falls back to profile.role for backward compatibility
  const secureRole = roleResult.data as AppRole | null;
  
  return {
    ...profileResult.data,
    role: secureRole || profileResult.data.role,
  } as Profile;
}

export function onAuthStateChange(
  callback: (event: string, session: Session | null) => void
) {
  return supabase.auth.onAuthStateChange(callback);
}
