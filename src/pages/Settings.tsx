import { useState, useEffect } from "react";
import { useSearchParams } from "react-router-dom";
import { useMutation } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { showErrorToast, showSuccessToast } from "@/lib/appToast";
import { assertPhoneNumberAvailable, isValidGhanaPhone, normalizeGhanaPhone } from "@/lib/phoneNumber";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { 
  Loader2, User, Lock,
  Save, BadgeCheck, Send, Calendar,
} from "lucide-react";
import { SecurityTabPanel } from "@/components/settings/SecurityTabPanel";
import { LowBalanceAlert } from "@/components/wallet/LowBalanceAlert";
import { AvatarUpload } from "@/components/profile/AvatarUpload";
import { getTierInfo } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { format } from "date-fns";

function splitFullName(fullName: string | null | undefined) {
  const parts = (fullName || "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: "", lastName: "" };
  if (parts.length === 1) return { firstName: parts[0], lastName: "" };
  return { firstName: parts[0], lastName: parts.slice(1).join(" ") };
}

function normalizeUsername(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9-]/g, "");
}

export default function Settings() {
  const { user, profile, refreshProfile } = useAuth();
  const isSuperAdmin = profile?.role === "super_admin";
  const [searchParams, setSearchParams] = useSearchParams();
  const [firstName, setFirstName] = useState("");
  const [lastName, setLastName] = useState("");
  const [username, setUsername] = useState("");
  const [originalUsername, setOriginalUsername] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [originalPhone, setOriginalPhone] = useState("");
  const [phoneVerified, setPhoneVerified] = useState(true);
  const [verifyTarget, setVerifyTarget] = useState<"phone" | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [verificationSent, setVerificationSent] = useState(false);
  const [verificationLoading, setVerificationLoading] = useState(false);
  const [verificationCountdown, setVerificationCountdown] = useState(0);

  useEffect(() => {
    const fetchProfileData = async () => {
      if (user?.id) {
        const { data } = await supabase
          .from("profiles")
          .select("phone_number, store_username, full_name")
          .eq("id", user.id)
          .maybeSingle();
        const phone = data?.phone_number || "";
        setPhoneNumber(phone);
        setOriginalPhone(phone);
        setPhoneVerified(true);
        setUsername(data?.store_username || "");
        setOriginalUsername(data?.store_username || "");
        const { firstName: first, lastName: last } = splitFullName(data?.full_name);
        setFirstName(first);
        setLastName(last);
      }
    };
    fetchProfileData();
  }, [user?.id]);

  useEffect(() => {
    if (profile?.full_name) {
      const { firstName: first, lastName: last } = splitFullName(profile.full_name);
      setFirstName(first);
      setLastName(last);
    }
  }, [profile?.full_name]);

  // Normalize phone number to +233 format for comparison
  const normalizePhone = normalizeGhanaPhone;

  useEffect(() => {
    const current = phoneNumber.trim();
    const original = originalPhone.trim();
    // Super admins and admins can update phone without verification
    if (profile?.role === "super_admin" || profile?.role === "admin") {
      setPhoneVerified(true);
      return;
    }
    if (!current && !original) {
      setPhoneVerified(true);
      return;
    }
    // Compare normalized phone numbers for agents
    setPhoneVerified(normalizePhone(current) === normalizePhone(original));
  }, [phoneNumber, originalPhone, profile?.role]);

  useEffect(() => {
    if (verificationCountdown <= 0) return;
    const timer = setInterval(() => {
      setVerificationCountdown((prev) => Math.max(prev - 1, 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [verificationCountdown]);

  // Update profile mutation
  const updateProfileMutation = useMutation({
    mutationFn: async ({
      firstName: nextFirstName,
      lastName: nextLastName,
      phone,
      username: nextUsername,
    }: {
      firstName: string;
      lastName: string;
      phone: string;
      username: string;
    }) => {
      const normalizedPhone = phone.trim() ? normalizePhone(phone) : null;
      const full_name = [nextFirstName.trim(), nextLastName.trim()].filter(Boolean).join(" ") || null;

      if (normalizedPhone && !isValidGhanaPhone(phone)) {
        throw new Error("Enter a valid Ghana phone number (9 digits after the country code).");
      }

      if (normalizedPhone && user?.id) {
        await assertPhoneNumberAvailable(supabase, normalizedPhone, user.id);
      }

      const updatePayload: {
        full_name: string | null;
        phone_number: string | null;
        store_username?: string | null;
      } = {
        full_name,
        phone_number: normalizedPhone,
      };

      if (!isSuperAdmin) {
        const normalizedUsername = normalizeUsername(nextUsername);

        if (normalizedUsername && normalizedUsername.length < 3) {
          throw new Error("Username must be at least 3 characters");
        }

        if (normalizedUsername && normalizedUsername !== originalUsername) {
          const { data: isAvailable, error: checkError } = await supabase.rpc(
            "check_store_username_available",
            {
              p_username: normalizedUsername,
              p_user_id: user?.id || "",
            }
          );
          if (checkError || !isAvailable) {
            throw new Error("This username is already taken");
          }
        }

        updatePayload.store_username = normalizedUsername || null;
      }

      const { error } = await supabase
        .from("profiles")
        .update(updatePayload)
        .eq("id", user?.id);
      if (error) throw error;
      return {
        normalizedPhone,
        username: isSuperAdmin ? originalUsername : normalizeUsername(nextUsername) || "",
      };
    },
    onSuccess: (data) => {
      showSuccessToast("Profile updated", "Your changes have been saved.");
      if (data?.normalizedPhone !== undefined) {
        setOriginalPhone(data.normalizedPhone || "");
        setPhoneNumber(data.normalizedPhone || "");
      }
      if (data?.username !== undefined) {
        setUsername(data.username);
        setOriginalUsername(data.username);
      }
      refreshProfile();
    },
    onError: (error) => {
      showErrorToast(error, "Could not update profile");
    },
  });

  const handleProfileSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (phoneNumber.trim() && !phoneVerified) {
      toast({ title: "Verify your phone", description: "Please verify your phone number before saving.", variant: "destructive" });
      return;
    }
    if (!firstName.trim()) {
      toast({ title: "First name required", description: "Please enter your first name.", variant: "destructive" });
      return;
    }
    updateProfileMutation.mutate({
      firstName: firstName.trim(),
      lastName: lastName.trim(),
      phone: phoneNumber.trim(),
      username: username.trim(),
    });
  };

  const getTierInfoForProfile = () => {
    if (profile?.role === "super_admin") {
      return null;
    }
    const isAdmin = profile?.role === "admin";
    return getTierInfo(profile?.pricing_tier || null, isAdmin);
  };

  const validTabs = ["profile", "security"];
  const requestedTab = searchParams.get("tab");
  const normalizedTab = requestedTab === "developer" ? "profile" : requestedTab;
  const safeRequestedTab = normalizedTab && validTabs.includes(normalizedTab) ? normalizedTab : "profile";
  const [activeTab, setActiveTab] = useState<string>(safeRequestedTab);

  useEffect(() => {
    const nextTab =
      requestedTab === "developer"
        ? "profile"
        : requestedTab && validTabs.includes(requestedTab)
          ? requestedTab
          : "profile";
    setActiveTab(nextTab);
  }, [requestedTab]);

  const handleTabChange = (nextTab: string) => {
    setActiveTab(nextTab);

    const nextParams = new URLSearchParams(searchParams);
    if (nextTab === "profile") {
      nextParams.delete("tab");
    } else {
      nextParams.set("tab", nextTab);
    }

    setSearchParams(nextParams, { replace: true });
  };

  const getVerificationNumber = () => phoneNumber.trim();

  const formatPhoneForOtp = (value: string) => {
    const digits = value.replace(/\D/g, "");
    if (!digits) return "";
    const local = digits.slice(-9);
    return `+233${local}`;
  };

  const closeVerificationDialog = () => {
    setVerifyTarget(null);
    setVerificationCode("");
    setVerificationSent(false);
    setVerificationCountdown(0);
    setVerificationLoading(false);
  };

  const handleSendVerification = async () => {
    if (!verifyTarget) return;
    const targetValue = getVerificationNumber();
    if (!targetValue) {
      toast({ title: "Missing number", description: "Please enter a number first.", variant: "destructive" });
      return;
    }

    const formatted = formatPhoneForOtp(targetValue);
    if (formatted.length < 13) {
      toast({ title: "Invalid number", description: "Enter a valid Ghana phone number.", variant: "destructive" });
      return;
    }

    setVerificationLoading(true);
    try {
      if (user?.id) {
        await assertPhoneNumberAvailable(supabase, formatted, user.id);
      }

      const { data, error } = await supabase.functions.invoke("send-otp-moolre", {
        body: { phone: formatted, action: "send" },
      });

      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || "Failed to send OTP.");
      }

      toast({ title: "Code sent", description: "We sent a 6-digit code to your phone.", variant: "success" });
      setVerificationSent(true);
      setVerificationCountdown(60);
    } catch (error: unknown) {
      showErrorToast(error, "Verification failed");
    } finally {
      setVerificationLoading(false);
    }
  };

  const handleVerifyCode = async () => {
    if (!verifyTarget) return;
    const targetValue = getVerificationNumber();
    const formatted = formatPhoneForOtp(targetValue);
    if (!formatted || formatted.length < 13) {
      toast({ title: "Invalid number", description: "Enter a valid Ghana phone number.", variant: "destructive" });
      return;
    }
    if (verificationCode.trim().length !== 6) {
      toast({ title: "Invalid code", description: "Enter the 6-digit code.", variant: "destructive" });
      return;
    }

    setVerificationLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-otp-moolre", {
        body: { phone: formatted, action: "verify", code: verificationCode.trim() },
      });

      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || "Invalid OTP.");
      }

      if (verifyTarget === "phone") {
        setOriginalPhone(phoneNumber.trim());
        setPhoneVerified(true);
      }

      toast({ title: "Verified", description: "Your number has been verified." });
      closeVerificationDialog();
    } catch (error: any) {
      toast({ title: "Verification failed", description: error.message || "Invalid OTP.", variant: "destructive" });
    } finally {
      setVerificationLoading(false);
    }
  };

  const tierInfo = getTierInfoForProfile();

  return (
    <div className="sneat-settings-page animate-fade-in">
      <div className="sneat-settings-page-header">
        <div className="sneat-settings-page-header-icon" aria-hidden>
          <User className="h-5 w-5" />
        </div>
        <div>
          <h4>{isSuperAdmin ? "Profile Settings" : "Account Settings"}</h4>
          <p>
            {isSuperAdmin
              ? "Update your name, photo, and contact details shown to users in live chat"
              : "Manage your profile information and security preferences"}
          </p>
        </div>
      </div>

      <div className="sneat-settings-shell">
        <div className="sneat-settings-profile">
          <div className="sneat-settings-profile-accent" aria-hidden />
          <div className="sneat-settings-profile-inner">
            <AvatarUpload
              currentAvatarUrl={profile?.avatar_url}
              avatarClassName="h-[4.75rem] w-[4.75rem] border-[3px] border-white/90 shadow-lg ring-2 ring-[#f97316]/40 sm:h-20 sm:w-20"
              fallbackClassName="text-lg font-semibold bg-gradient-to-br from-[#f97316] to-[#ea580c] text-white sm:text-xl"
            />
            <div className="sneat-settings-profile-content">
              <div className="sneat-settings-profile-identity">
                <div className="sneat-settings-profile-name-row">
                  <h2>{profile?.full_name || "Account"}</h2>
                  {profile?.is_approved && (
                    <span className="sneat-profile-verified" title="Verified account" aria-label="Verified account">
                      <BadgeCheck className="h-[1.125rem] w-[1.125rem]" />
                    </span>
                  )}
                </div>
                <p>{user?.email}</p>
              </div>
              <div className="sneat-settings-profile-meta">
                {isSuperAdmin && (
                  <span className="sneat-profile-pill sneat-pill-admin">Platform Admin</span>
                )}
                {tierInfo && (
                  <span className={cn("sneat-tier-badge", tierInfo.color)}>{tierInfo.label}</span>
                )}
                {!isSuperAdmin && !profile?.is_approved && (
                  <span className="sneat-profile-pill sneat-pill-pending">Pending Approval</span>
                )}
                {profile?.created_at && (
                  <>
                    {(tierInfo || isSuperAdmin || (!isSuperAdmin && !profile?.is_approved)) && (
                      <span className="sneat-settings-profile-divider" aria-hidden />
                    )}
                    <span className="sneat-settings-profile-joined">
                      <Calendar className="h-3.5 w-3.5" />
                      Member since {format(new Date(profile.created_at), "MMMM yyyy")}
                    </span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>

        <Tabs value={activeTab} onValueChange={handleTabChange} className="sneat-settings-tabs w-full">
          <div className="sneat-settings-tabs-bar">
            <TabsList className="sneat-settings-nav-tabs mb-0 w-full">
              <TabsTrigger value="profile" className="gap-2">
                <User className="h-[18px] w-[18px]" />
                <span>Account</span>
              </TabsTrigger>
              <TabsTrigger value="security" className="gap-2">
                <Lock className="h-[18px] w-[18px]" />
                <span>Security</span>
              </TabsTrigger>
            </TabsList>
          </div>

          <div className="sneat-settings-tab-content">
            <TabsContent value="profile" className="space-y-6">
              <div className="sneat-security-card sneat-settings-section-card">
                <div className="sneat-settings-section-head">
                  <div className="sneat-settings-section-icon" aria-hidden>
                    <User className="h-5 w-5" />
                  </div>
                  <div>
                    <h5 className="sneat-security-card-title">Personal Information</h5>
                    <p className="sneat-settings-section-desc">
                      Keep your profile details accurate for support, recovery, and live chat.
                    </p>
                  </div>
                </div>
                <form onSubmit={handleProfileSubmit} className="sneat-settings-form">
                <div className="sneat-settings-name-grid">
                  <div className="sneat-settings-field">
                    <Label htmlFor="firstName">First Name</Label>
                    <Input
                      id="firstName"
                      type="text"
                      value={firstName}
                      onChange={(e) => setFirstName(e.target.value)}
                      placeholder="John"
                      className="sneat-settings-input"
                    />
                  </div>
                  <div className="sneat-settings-field">
                    <Label htmlFor="lastName">Last Name</Label>
                    <Input
                      id="lastName"
                      type="text"
                      value={lastName}
                      onChange={(e) => setLastName(e.target.value)}
                      placeholder="Doe"
                      className="sneat-settings-input"
                    />
                  </div>
                </div>
                {!isSuperAdmin && (
                  <div className="sneat-settings-field">
                    <Label htmlFor="username">Username</Label>
                    <Input
                      id="username"
                      type="text"
                      value={username}
                      onChange={(e) => setUsername(e.target.value)}
                      placeholder="your-username"
                      className="sneat-settings-input"
                    />
                    <p className="sneat-settings-field-note">
                      Lowercase letters, numbers, and hyphens only. Used for your public profile link.
                    </p>
                  </div>
                )}
                {tierInfo && (
                  <div className="sneat-settings-field">
                    <Label>Account Tier</Label>
                    <div className="sneat-settings-tier-card">
                      <span className={cn("sneat-tier-badge sneat-tier-badge-lg", tierInfo.color)}>
                        {tierInfo.label}
                      </span>
                    </div>
                  </div>
                )}
                <div className="sneat-settings-field">
                  <Label htmlFor="email">Email Address</Label>
                  <Input
                    id="email"
                    type="email"
                    value={user?.email || ""}
                    disabled
                    className="sneat-settings-input sneat-settings-input-disabled"
                  />
                </div>
                <div className="sneat-settings-field">
                  <Label htmlFor="phone">Phone Number</Label>
                  <div className="sneat-settings-input-row">
                    <Input
                      id="phone"
                      type="tel"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(e.target.value)}
                      placeholder="+233..."
                      className="sneat-settings-input"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => setVerifyTarget("phone")}
                      disabled={!phoneNumber.trim() || phoneVerified}
                      className="sneat-settings-verify-btn shrink-0"
                    >
                      {phoneVerified ? "Verified" : "Verify"}
                    </Button>
                  </div>
                  <div className="sneat-settings-field-hint">
                    {phoneNumber.trim() ? (
                      phoneVerified ? (
                        <Badge variant="outline" className="text-success border-success">Verified</Badge>
                      ) : (
                        <Badge variant="outline" className="text-amber-500 border-amber-200">Needs verification</Badge>
                      )
                    ) : (
                      <span className="text-muted-foreground">Add a phone number for account recovery.</span>
                    )}
                  </div>
                </div>

                <div className="sneat-security-actions">
                  <button
                    type="submit"
                    className="sneat-btn sneat-btn-primary"
                    disabled={
                      updateProfileMutation.isPending ||
                      (phoneNumber.trim() && !phoneVerified)
                    }
                  >
                    {updateProfileMutation.isPending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    SAVE CHANGES
                  </button>
                </div>
              </form>
              </div>

          {/* Agent Context Info removed - no agents in platform */}

          {/* Low Balance Alert */}
          {!isSuperAdmin && <LowBalanceAlert />}

            </TabsContent>

            <TabsContent value="security">
              <SecurityTabPanel />
            </TabsContent>
          </div>
        </Tabs>
      </div>

      <Dialog open={!!verifyTarget} onOpenChange={(open) => !open && closeVerificationDialog()}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Verify Phone Number</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-lg border border-border bg-muted/50 p-3 text-sm text-muted-foreground">
              We will send a 6-digit code to {getVerificationNumber() || "your number"}.
            </div>
            <div className="space-y-2">
              <Label htmlFor="verificationCode">Verification Code</Label>
              <Input
                id="verificationCode"
                inputMode="numeric"
                value={verificationCode}
                onChange={(e) => setVerificationCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                placeholder="Enter 6-digit code"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={handleSendVerification}
                disabled={verificationLoading || verificationCountdown > 0}
                className="gap-2"
              >
                {verificationLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                {verificationCountdown > 0 ? `Resend in ${verificationCountdown}s` : verificationSent ? "Resend Code" : "Send Code"}
              </Button>
              <Button
                type="button"
                onClick={handleVerifyCode}
                disabled={verificationLoading || verificationCode.trim().length !== 6}
              >
                Verify
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
