import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { CheckCircle2, Clock, LogOut, Mail, ShieldAlert, Sparkles } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { signOut } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { LiveChatWidget } from "@/components/chat/LiveChatWidget";
import { ChatRealtimeBridge } from "@/components/chat/ChatRealtimeBridge";
import { APP_BRAND_NAME, APP_BRAND_TAGLINE } from "@/lib/branding";
import logo from "@/assets/logo.png";
import { cn } from "@/lib/utils";

type PendingApprovalScreenProps = {
  variant?: "pending" | "suspended";
  onRefresh?: () => Promise<void>;
};

export function PendingApprovalScreen({
  variant = "pending",
  onRefresh,
}: PendingApprovalScreenProps) {
  const navigate = useNavigate();
  const { user, profile, refreshProfile } = useAuth();
  const refresh = onRefresh ?? refreshProfile;

  useEffect(() => {
    if (variant !== "pending" || !user?.id) return;

    const poll = window.setInterval(() => {
      void refresh();
    }, 12_000);

    const channel = supabase
      .channel(`profile-approval-${user.id}`)
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "profiles",
          filter: `id=eq.${user.id}`,
        },
        () => {
          void refresh();
        },
      )
      .subscribe();

    return () => {
      window.clearInterval(poll);
      void supabase.removeChannel(channel);
    };
  }, [variant, user?.id, refresh]);

  const handleLogout = async () => {
    await signOut();
    navigate("/auth");
  };

  const isSuspended = variant === "suspended";

  return (
    <div
      className={cn(
        "pending-approval-page",
        isSuspended ? "pending-approval-page--suspended" : "pending-approval-page--pending",
      )}
    >
      <div className="pending-approval-backdrop" aria-hidden="true">
        <div className="pending-approval-backdrop__gradient" />
        <span className="pending-approval-backdrop__glow pending-approval-backdrop__glow--a" />
        <span className="pending-approval-backdrop__glow pending-approval-backdrop__glow--b" />
        <span className="pending-approval-backdrop__glow pending-approval-backdrop__glow--c" />
      </div>

      <div className="pending-approval-card">
        <div className="pending-approval-card__shine" aria-hidden="true" />

        <div className="pending-approval-brand pending-approval-animate pending-approval-animate--1">
          <img src={logo} alt="" className="pending-approval-brand__logo" />
          <div>
            <p className="pending-approval-brand__name">{APP_BRAND_NAME}</p>
            <p className="pending-approval-brand__tagline">{APP_BRAND_TAGLINE}</p>
          </div>
        </div>

        <div className="pending-approval-icon pending-approval-animate pending-approval-animate--2">
          <span className="pending-approval-icon__ring pending-approval-icon__ring--outer" />
          <span className="pending-approval-icon__ring pending-approval-icon__ring--inner" />
          <span className="pending-approval-icon__core">
            {isSuspended ? (
              <ShieldAlert className="h-9 w-9" strokeWidth={1.75} />
            ) : (
              <Clock className="h-9 w-9" strokeWidth={1.75} />
            )}
          </span>
        </div>

        <div className="pending-approval-heading pending-approval-animate pending-approval-animate--3">
          <h1>{isSuspended ? "Account Suspended" : "Pending Approval"}</h1>
          <p>
            {isSuspended
              ? "Your account access has been suspended. Contact support for help."
              : "Your account is awaiting approval from the platform team."}
          </p>
        </div>

        {!isSuspended && (
          <ol className="pending-approval-steps pending-approval-animate pending-approval-animate--4">
            <li className="pending-approval-step pending-approval-step--done">
              <span className="pending-approval-step__dot">
                <CheckCircle2 className="h-3.5 w-3.5" />
              </span>
              <span className="pending-approval-step__label">Account created</span>
            </li>
            <li className="pending-approval-step pending-approval-step--active">
              <span className="pending-approval-step__dot">
                <span className="pending-approval-step__pulse" />
              </span>
              <span className="pending-approval-step__label">Under review</span>
            </li>
            <li className="pending-approval-step">
              <span className="pending-approval-step__dot" />
              <span className="pending-approval-step__label">Access granted</span>
            </li>
          </ol>
        )}

        <div className="pending-approval-user pending-approval-animate pending-approval-animate--5">
          <div className="pending-approval-user__icon">
            <Mail className="h-4 w-4" />
          </div>
          <div className="min-w-0">
            <p className="pending-approval-user__label">Logged in as</p>
            <p className="pending-approval-user__name truncate">
              {profile?.full_name || user?.email}
            </p>
            <p className="pending-approval-user__email truncate">{user?.email}</p>
          </div>
        </div>

        {!isSuspended && (
          <div className="pending-approval-status pending-approval-animate pending-approval-animate--6">
            <Sparkles className="h-4 w-4 shrink-0" />
            <p>
              This page refreshes automatically. You&apos;ll be redirected as soon as your account
              is approved.
            </p>
          </div>
        )}

        <Button
          variant="outline"
          onClick={handleLogout}
          className="pending-approval-signout pending-approval-animate pending-approval-animate--7 w-full gap-2"
        >
          <LogOut className="h-4 w-4" />
          Sign Out
        </Button>
      </div>

      <ChatRealtimeBridge />
      <LiveChatWidget />
    </div>
  );
}
