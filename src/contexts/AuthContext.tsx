import React, { createContext, useContext, useEffect, useState } from "react";
import type { User, Session } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Profile, AppRole } from "@/lib/auth";
import { getProfile } from "@/lib/auth";

interface AuthContextType {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  role: AppRole | null;
  isLoading: boolean;
  /** True only when super admin has approved the account. */
  isApproved: boolean;
  /** Platform user (role admin) awaiting first approval (is_approved IS NULL). */
  isPendingApproval: boolean;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const getSessionIssuedAt = (token?: string | null) => {
    if (!token) return null;
    try {
      const payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      return payload?.iat ? payload.iat * 1000 : null;
    } catch {
      return null;
    }
  };

  const fetchProfile = async (userId: string, currentSession?: Session | null) => {
    const profileData = await getProfile(userId);
    if (!profileData) {
      setProfile(null);
      return;
    }

    const issuedAt = getSessionIssuedAt(currentSession?.access_token);
    if (profileData.session_revoked_at && issuedAt) {
      const revokedAt = new Date(profileData.session_revoked_at).getTime();
      if (revokedAt > issuedAt) {
        await supabase.auth.signOut();
        setProfile(null);
        return;
      }
    }

    setProfile(profileData);
  };

  const refreshProfile = async () => {
    if (user?.id) {
      await fetchProfile(user.id);
    }
  };

  useEffect(() => {
    let currentUserId: string | null = null;
    let initialSessionHandled = false;

    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        if (event === "SIGNED_OUT") {
          currentUserId = null;
          initialSessionHandled = false;
          setSession(null);
          setUser(null);
          setProfile(null);
          setIsLoading(false);
          return;
        }

        const nextUserId = session?.user?.id ?? null;
        const isSameUser = !!nextUserId && nextUserId === currentUserId;

        // Ignore benign auth events when the signed-in user hasn't changed.
        // Prevents full-page loading flashes when switching browser tabs.
        if (
          isSameUser &&
          (event === "TOKEN_REFRESHED" ||
            event === "SIGNED_IN" ||
            (event === "INITIAL_SESSION" && initialSessionHandled))
        ) {
          return;
        }

        if (event === "INITIAL_SESSION") {
          initialSessionHandled = true;
        }

        setSession(session);
        setUser(session?.user ?? null);

        if (session?.user) {
          currentUserId = session.user.id;
          setIsLoading(true);
          setTimeout(async () => {
            await fetchProfile(session.user.id, session);
            setIsLoading(false);
          }, 0);
        } else {
          currentUserId = null;
          setProfile(null);
          setIsLoading(false);
        }
      }
    );

    // THEN check for existing session
    supabase.auth.getSession().then(async ({ data: { session }, error }) => {
      if (error) {
        console.warn("Session error, clearing auth state:", error.message);
        setSession(null);
        setUser(null);
        setProfile(null);
        setIsLoading(false);
        supabase.auth.signOut().catch(() => {});
        return;
      }

      setSession(session);
      setUser(session?.user ?? null);
      
      if (session?.user) {
        await fetchProfile(session.user.id, session);
      }
      
      setIsLoading(false);
    }).catch((err) => {
      console.error("Failed to get session:", err);
      setSession(null);
      setUser(null);
      setProfile(null);
      setIsLoading(false);
    });

    return () => subscription.unsubscribe();
  }, []);

  const value: AuthContextType = {
    user,
    session,
    profile,
    role: profile?.role ?? null,
    isLoading,
    isApproved: profile?.is_approved === true,
    isPendingApproval:
      profile?.role === "admin" && profile?.is_approved == null,
    refreshProfile,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
