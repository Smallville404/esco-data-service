import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { Eye, EyeOff, Loader2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { signOut } from "@/lib/auth";
import { toast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

interface Session {
  id: string;
  device_info: string | null;
  location: string | null;
  last_active_at: string;
  is_current: boolean;
}

const SNEAT_REQUIREMENTS = [
  {
    label: "Minimum 8 characters long - the more, the better",
    test: (p: string) => p.length >= 8,
  },
  {
    label: "At least one lowercase character",
    test: (p: string) => /[a-z]/.test(p),
  },
  {
    label: "At least one number, symbol, or whitespace character",
    test: (p: string) => /[0-9!@#$%^&*(),.?":{}|<>_\s]/.test(p),
  },
];

function getDeviceInfo() {
  const ua = navigator.userAgent;
  const isMobile = /iPhone|iPad|iPod|Android/i.test(ua);
  const browser = ua.match(/(Chrome|Firefox|Safari|Edge|Opera)/)?.[0] || "Unknown";
  const os = ua.match(/(Windows|Mac|Linux|Android|iOS|iPhone|iPad)/i)?.[0] || "Unknown";
  const normalizedOs = os === "iPhone" || os === "iPad" ? "iOS" : os;
  return `${browser} on ${normalizedOs}${isMobile ? " (Mobile)" : " (Desktop)"}`;
}

function parseBrowserLabel(deviceInfo: string | null) {
  if (!deviceInfo) return "Unknown browser";
  return deviceInfo.replace(/\s*\((Mobile|Desktop)\)\s*$/i, "").trim();
}

function parseDeviceLabel(deviceInfo: string | null) {
  if (!deviceInfo) return "Unknown device";
  if (/mobile/i.test(deviceInfo)) return "Mobile device";
  if (/desktop/i.test(deviceInfo)) return "Desktop";
  return deviceInfo;
}

function getBrowserIconClass(deviceInfo: string | null) {
  const info = (deviceInfo || "").toLowerCase();
  if (info.includes("windows")) return "sneat-browser-icon windows";
  if (info.includes("android")) return "sneat-browser-icon android";
  if (info.includes("ios") || info.includes("iphone") || info.includes("ipad")) return "sneat-browser-icon ios";
  if (info.includes("mac")) return "sneat-browser-icon mac";
  return "sneat-browser-icon default";
}

function PasswordField({
  id,
  label,
  value,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="sneat-floating-field">
      <input
        id={id}
        type={visible ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder=" "
        autoComplete={id.includes("current") ? "current-password" : "new-password"}
        className="sneat-floating-input"
      />
      <label htmlFor={id} className="sneat-floating-label">
        {label}
      </label>
      <button
        type="button"
        className="sneat-password-toggle"
        onClick={() => setVisible((prev) => !prev)}
        aria-label={visible ? "Hide password" : "Show password"}
      >
        {visible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
      </button>
    </div>
  );
}

export function SecurityTabPanel() {
  const { user } = useAuth();
  const queryClient = useQueryClient();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [deactivateConfirmed, setDeactivateConfirmed] = useState(false);

  useEffect(() => {
    if (!user?.id) return;

    const syncSession = async () => {
      const deviceInfo = getDeviceInfo();
      const { data: existing } = await supabase
        .from("user_sessions")
        .select("id")
        .eq("user_id", user.id)
        .eq("is_current", true)
        .maybeSingle();

      if (existing) {
        await supabase
          .from("user_sessions")
          .update({
            last_active_at: new Date().toISOString(),
            device_info: deviceInfo,
          })
          .eq("id", existing.id);
      } else {
        await supabase.from("user_sessions").insert({
          user_id: user.id,
          device_info: deviceInfo,
          is_current: true,
        });
      }
    };

    syncSession().then(() => {
      queryClient.invalidateQueries({ queryKey: ["user-sessions", user.id] });
    });
  }, [user?.id, queryClient]);

  const { data: sessions, isLoading: sessionsLoading } = useQuery({
    queryKey: ["user-sessions", user?.id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("user_sessions")
        .select("id, device_info, location, last_active_at, is_current")
        .eq("user_id", user?.id)
        .order("last_active_at", { ascending: false })
        .limit(4);
      if (error) throw error;
      return data as Session[];
    },
    enabled: !!user?.id,
  });

  const resetPasswordForm = () => {
    setCurrentPassword("");
    setNewPassword("");
    setConfirmPassword("");
  };

  const changePasswordMutation = useMutation({
    mutationFn: async () => {
      if (!user?.email) {
        throw new Error("Unable to verify account. Please sign in again.");
      }

      const { error: verifyError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
      if (verifyError) {
        throw new Error("Current password is incorrect");
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;
    },
    onSuccess: () => {
      toast({ title: "Password changed", description: "Your password has been updated." });
      resetPasswordForm();
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const deactivateMutation = useMutation({
    mutationFn: async () => {
      if (!user?.id) throw new Error("Not signed in");

      const { error } = await supabase
        .from("profiles")
        .update({ session_revoked_at: new Date().toISOString() })
        .eq("id", user.id);
      if (error) throw error;

      await signOut();
    },
    onSuccess: () => {
      toast({
        title: "Account deactivated",
        description: "Your session has been ended. Contact support to reactivate your account.",
      });
    },
    onError: (error: Error) => {
      toast({ title: "Error", description: error.message, variant: "destructive" });
    },
  });

  const handlePasswordSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    if (!currentPassword.trim()) {
      toast({ title: "Error", description: "Enter your current password", variant: "destructive" });
      return;
    }
    if (newPassword !== confirmPassword) {
      toast({ title: "Error", description: "Passwords do not match", variant: "destructive" });
      return;
    }
    if (!SNEAT_REQUIREMENTS.every((req) => req.test(newPassword))) {
      toast({ title: "Error", description: "Password does not meet all requirements", variant: "destructive" });
      return;
    }

    changePasswordMutation.mutate();
  };

  return (
    <div className="sneat-security-page space-y-6">
      <div className="sneat-security-card">
        <h5 className="sneat-security-card-title">Change Password</h5>
        <form onSubmit={handlePasswordSubmit} className="sneat-security-form">
          <PasswordField
            id="currentPassword"
            label="Current Password"
            value={currentPassword}
            onChange={setCurrentPassword}
          />
          <PasswordField
            id="newPassword"
            label="New Password"
            value={newPassword}
            onChange={setNewPassword}
          />
          <PasswordField
            id="confirmPassword"
            label="Confirm New Password"
            value={confirmPassword}
            onChange={setConfirmPassword}
          />

          <div className="sneat-password-requirements">
            <p className="sneat-password-requirements-title">Password Requirements:</p>
            <ul>
              {SNEAT_REQUIREMENTS.map((req) => (
                <li
                  key={req.label}
                  className={cn(newPassword && req.test(newPassword) && "met")}
                >
                  {req.label}
                </li>
              ))}
            </ul>
          </div>

          <div className="sneat-security-actions">
            <button
              type="submit"
              className="sneat-btn sneat-btn-primary"
              disabled={changePasswordMutation.isPending}
            >
              {changePasswordMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
              SAVE CHANGES
            </button>
            <button
              type="button"
              className="sneat-btn sneat-btn-secondary"
              onClick={resetPasswordForm}
              disabled={changePasswordMutation.isPending}
            >
              RESET
            </button>
          </div>
        </form>
      </div>

      <div className="sneat-security-card">
        <h5 className="sneat-security-card-title">Recent Devices</h5>
        <div className="sneat-devices-table-wrap">
          <table className="sneat-devices-table">
            <thead>
              <tr>
                <th>BROWSER</th>
                <th>DEVICE</th>
                <th>LOCATION</th>
                <th>RECENT ACTIVITY</th>
              </tr>
            </thead>
            <tbody>
              {sessionsLoading ? (
                <tr>
                  <td colSpan={4} className="sneat-devices-empty">
                    <Loader2 className="h-5 w-5 animate-spin inline-block mr-2" />
                    Loading devices...
                  </td>
                </tr>
              ) : sessions && sessions.length > 0 ? (
                sessions.map((session) => (
                  <tr key={session.id}>
                    <td>
                      <div className="sneat-device-browser">
                        <span className={getBrowserIconClass(session.device_info)} aria-hidden />
                        <span>{parseBrowserLabel(session.device_info)}</span>
                        {session.is_current && (
                          <span className="sneat-device-current">Current</span>
                        )}
                      </div>
                    </td>
                    <td>{parseDeviceLabel(session.device_info)}</td>
                    <td>{session.location || "—"}</td>
                    <td>{format(new Date(session.last_active_at), "dd MMM yyyy, HH:mm")}</td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={4} className="sneat-devices-empty">
                    No recent devices found
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="sneat-security-card">
        <h5 className="sneat-security-card-title">Deactivate Account</h5>
        <label className="sneat-deactivate-check">
          <input
            type="checkbox"
            checked={deactivateConfirmed}
            onChange={(e) => setDeactivateConfirmed(e.target.checked)}
          />
          <span>I confirm my account deactivation</span>
        </label>
        <button
          type="button"
          className="sneat-btn sneat-btn-danger"
          disabled={!deactivateConfirmed || deactivateMutation.isPending}
          onClick={() => deactivateMutation.mutate()}
        >
          {deactivateMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
          DEACTIVATE ACCOUNT
        </button>
      </div>
    </div>
  );
}
