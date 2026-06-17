import { useState, useEffect } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { Loader2, ArrowLeft, ShieldCheck } from "lucide-react";
import ghanaFlag from "@/assets/ghana-flag.svg";
import { useAuth } from "@/contexts/AuthContext";
import { signIn, signUp, resolveLoginEmail, type AppRole } from "@/lib/auth";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "@/hooks/use-toast";
import { PasswordReset } from "@/components/auth/PasswordReset";
import { PasswordStrengthIndicator } from "@/components/ui/password-strength-indicator";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { sendWelcomeEmail } from "@/lib/email";
import { fetchRegistrationCodeRequired } from "@/lib/platformSettings";
import { isPhoneNumberRegistered, normalizeGhanaPhone, isValidGhanaPhone } from "@/lib/phoneNumber";
import {
  SneatAuthPage,
  SneatAuthBrand,
  SneatAuthHeading,
  SneatAuthField,
  SneatAuthPasswordField,
  SneatAuthCheckbox,
  SneatAuthSubmit,
  SneatAuthFooterLink,
  SneatAuthSecondaryButton,
  SneatAuthStepDots,
} from "@/components/auth/SneatAuthUi";

type LoginMethod = "email" | "phone";
type AuthStep = "code" | "phone" | "profile";
type TwoFactorStatus = "idle" | "checking" | "required" | "verified";
type AuthMode = "login" | "reset-password";

export default function Auth() {
  const [isLogin, setIsLogin] = useState(true);
  const [loginMethod, setLoginMethod] = useState<LoginMethod>("phone");
  const [loginPhone, setLoginPhone] = useState("");
  const [step, setStep] = useState<AuthStep>("phone");
  const [isLoading, setIsLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showPasswordReset, setShowPasswordReset] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("login");
  const [newResetPassword, setNewResetPassword] = useState("");
  const [confirmResetPassword, setConfirmResetPassword] = useState("");
  const [isResettingPassword, setIsResettingPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [twoFactorStatus, setTwoFactorStatus] = useState<TwoFactorStatus>("idle");
  const [twoFactorCode, setTwoFactorCode] = useState("");
  const [twoFactorBackupCodes, setTwoFactorBackupCodes] = useState<string[]>([]);
  const [twoFactorUserId, setTwoFactorUserId] = useState<string | null>(null);
  const [twoFactorVerifying, setTwoFactorVerifying] = useState(false);

  // Form data
  const [phoneNumber, setPhoneNumber] = useState("");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [registerCode, setRegisterCode] = useState("");
  const [codeValidated, setCodeValidated] = useState(false);
  const [isValidatingCode, setIsValidatingCode] = useState(false);
  const [agreeToTerms, setAgreeToTerms] = useState(false);
  const [registrationCodeRequired, setRegistrationCodeRequired] = useState(true);
  const [settingsLoaded, setSettingsLoaded] = useState(false);

  // Auth is always light — ignore global dark mode (including portaled dialogs)
  useEffect(() => {
    const root = document.documentElement;
    const hadDark = root.classList.contains("dark");
    root.classList.remove("dark");
    root.style.colorScheme = "light";
    return () => {
      root.style.colorScheme = "";
      if (hadDark) root.classList.add("dark");
    };
  }, []);

  const { user, isLoading: authLoading } = useAuth();
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const codeFromUrl = searchParams.get("ref") || searchParams.get("promo") || searchParams.get("code");

  // Detect mode=reset from URL
  useEffect(() => {
    const mode = searchParams.get("mode");
    if (mode === "reset") setAuthMode("reset-password");
  }, [searchParams]);

  // Listen for PASSWORD_RECOVERY event
  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
      if (event === "PASSWORD_RECOVERY") setAuthMode("reset-password");
    });
    return () => subscription.unsubscribe();
  }, []);

  // Set code from URL on mount
  useEffect(() => {
    if (codeFromUrl && !isLogin) {
      setRegisterCode(codeFromUrl.toUpperCase());
    }
  }, [codeFromUrl, isLogin]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const required = await fetchRegistrationCodeRequired();
        if (!cancelled) setRegistrationCodeRequired(required);
      } catch {
        if (!cancelled) setRegistrationCodeRequired(true);
      } finally {
        if (!cancelled) setSettingsLoaded(true);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  const registerSteps: AuthStep[] = registrationCodeRequired
    ? ["code", "phone", "profile"]
    : ["phone", "profile"];

  useEffect(() => {
    if (!settingsLoaded || isLogin) return;
    setStep(registrationCodeRequired ? "code" : "phone");
  }, [settingsLoaded, registrationCodeRequired, isLogin]);

  // Validate registration code
  const validateRegistrationCode = async () => {
    if (!registerCode || registerCode.length < 3) {
      toast({ title: "Enter a valid registration code", variant: "destructive" });
      return;
    }

    setIsValidatingCode(true);
    try {
      const { data, error: rpcError } = await supabase.rpc("validate_promotion_code", { p_code: registerCode });

      if (rpcError) {
        toast({ title: "Failed to validate code", variant: "destructive" });
        setIsValidatingCode(false);
        return;
      }

      const result = data as unknown as {
        success: boolean;
        error?: string;
        rate_limited?: boolean;
        type?: string;
      };

      if (!result.success) {
        if (result.rate_limited) {
          toast({ title: "Too many attempts", description: "Please wait before trying again.", variant: "destructive" });
        } else {
          toast({ title: "Invalid registration code", description: result.error || "The code you entered is not valid.", variant: "destructive" });
        }
        setCodeValidated(false);
        setIsValidatingCode(false);
        return;
      }

      setCodeValidated(true);
      toast({ title: "Code verified!", description: "You can now proceed with registration." });
      setStep("phone");
    } catch {
      toast({ title: "Validation failed", variant: "destructive" });
      setCodeValidated(false);
    } finally {
      setIsValidatingCode(false);
    }
  };

  useEffect(() => {
    if (authMode === "reset-password") return;
    if (!authLoading && user && twoFactorStatus !== "checking" && twoFactorStatus !== "required") {
      const checkSession = async () => {
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.access_token) navigate("/dashboard");
      };
      checkSession();
    }
  }, [user, authLoading, navigate, twoFactorStatus, authMode]);

  const handleResetPassword = async () => {
    if (!newResetPassword || !confirmResetPassword) {
      toast({ title: "Please fill in both fields", variant: "destructive" });
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      toast({ title: "Passwords do not match", variant: "destructive" });
      return;
    }
    if (newResetPassword.length < 6) {
      toast({ title: "Password must be at least 6 characters", variant: "destructive" });
      return;
    }

    setIsResettingPassword(true);
    try {
      const { error } = await supabase.auth.updateUser({ password: newResetPassword });
      if (error) throw error;
      toast({ title: "Password updated!", description: "You can now sign in with your new password." });
      setAuthMode("login");
      setNewResetPassword("");
      setConfirmResetPassword("");
      await supabase.auth.signOut();
      navigate("/auth", { replace: true });
    } catch (err: any) {
      toast({ title: "Error", description: err.message || "Failed to update password", variant: "destructive" });
    } finally {
      setIsResettingPassword(false);
    }
  };

  const formatPhone = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  };

  const getDeviceInfo = () => {
    const ua = navigator.userAgent;
    const isMobile = /iPhone|iPad|iPod|Android/i.test(ua);
    const browser = ua.match(/(Chrome|Firefox|Safari|Edge|Opera)/)?.[0] || "Unknown";
    const os = ua.match(/(Windows|Mac|Linux|Android|iOS)/i)?.[0] || "Unknown";
    return `${browser} on ${os}${isMobile ? " (Mobile)" : " (Desktop)"}`;
  };

  const logLoginAttempt = async (userId: string, method: string, status: string) => {
    try {
      await supabase.from("login_history").insert({ user_id: userId, device_info: getDeviceInfo(), login_method: method, status });
    } catch (e) { console.error("Failed to log login attempt:", e); }
  };

  const requireTwoFactorIfNeeded = async (userId: string, role?: string | null) => {
    if (!userId) return false;
    if (role !== "admin" && role !== "super_admin") {
      setTwoFactorStatus("verified");
      return false;
    }
    setTwoFactorStatus("checking");
    const { data: settings, error } = await supabase
      .from("user_2fa_settings")
      .select("is_enabled, secret, backup_codes")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) { setTwoFactorStatus("verified"); return false; }
    if (settings?.is_enabled && settings.secret) {
      setTwoFactorBackupCodes(settings.backup_codes || []);
      setTwoFactorUserId(userId);
      setTwoFactorStatus("required");
      return true;
    }
    setTwoFactorStatus("verified");
    return false;
  };

  const verifyTwoFactorCode = async () => {
    if (!twoFactorUserId) return;
    const token = twoFactorCode.trim().toUpperCase();
    if (!token) return;
    setTwoFactorVerifying(true);
    try {
      const { data, error } = await supabase.functions.invoke("verify-2fa", { body: { code: token } });
      if (error || !data?.success) throw new Error(data?.error || "Invalid authentication code.");
      setTwoFactorStatus("verified");
      setTwoFactorCode("");
      navigate("/dashboard");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to verify 2FA code.";
      toast({ title: "2FA Verification Failed", description: message, variant: "destructive" });
    } finally { setTwoFactorVerifying(false); }
  };

  const cancelTwoFactor = async () => {
    await supabase.auth.signOut();
    setTwoFactorStatus("idle");
    setTwoFactorCode("");
    setTwoFactorBackupCodes([]);
    setTwoFactorUserId(null);
  };

  const finalizeLogin = async (userId: string, method: "email" | "phone") => {
    const { data: profile } = await supabase
      .from("profiles")
      .select("is_approved, role")
      .eq("id", userId)
      .maybeSingle();

    if (profile?.is_approved === false) {
      await supabase.auth.signOut();
      await logLoginAttempt(userId, method, "suspended");
      toast({
        title: "Account Suspended",
        description: "Your account has been suspended. Please contact support.",
        variant: "destructive",
      });
      return;
    }

    const needsTwoFactor = await requireTwoFactorIfNeeded(userId, profile?.role);
    if (!needsTwoFactor) {
      await logLoginAttempt(userId, method, "success");
      if (profile?.role === "admin" && profile.is_approved == null) {
        toast({
          title: "Pending approval",
          description: "Your account is awaiting approval. You can check status on the next screen.",
        });
      } else {
        toast({ title: "Welcome back!", description: "Successfully logged in." });
      }
      navigate("/dashboard");
    }
  };

  const handleLogin = async () => {
    if (!password) {
      toast({ title: "Enter your password", variant: "destructive" });
      return;
    }

    if (loginMethod === "phone") {
      const digits = loginPhone.replace(/\s/g, "").replace(/\D/g, "");
      const last9 = digits.slice(-9);
      if (last9.length !== 9) {
        toast({ title: "Enter a valid phone number", variant: "destructive" });
        return;
      }

      setIsLoading(true);
      try {
        const loginEmail = await resolveLoginEmail(`+233${last9}`);
        const { data, error } = await signIn(loginEmail, password);
        if (error) {
          toast({ title: "Login failed", description: error.message, variant: "destructive" });
        } else if (data?.user) {
          await finalizeLogin(data.user.id, "phone");
        }
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "An unexpected error occurred.";
        toast({ title: "Account not found", description: message, variant: "destructive" });
      } finally {
        setIsLoading(false);
      }
      return;
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      toast({ title: "Enter your email address", variant: "destructive" });
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await signIn(trimmedEmail, password);
      if (error) {
        toast({ title: "Login failed", description: error.message, variant: "destructive" });
      } else if (data?.user) {
        await finalizeLogin(data.user.id, "email");
      }
    } catch {
      toast({ title: "Error", description: "An unexpected error occurred.", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const continueFromPhone = async () => {
    const normalized = normalizeGhanaPhone(phoneNumber);
    if (!isValidGhanaPhone(phoneNumber)) {
      toast({ title: "Enter a valid phone number", variant: "destructive" });
      return;
    }
    setIsLoading(true);
    try {
      if (await isPhoneNumberRegistered(supabase, normalized)) {
        toast({
          title: "Phone number already registered",
          description: "Please sign in instead.",
          variant: "destructive",
        });
        return;
      }
      setStep("profile");
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to verify phone number";
      toast({ title: "Error", description: message, variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const handleSignup = async () => {
    setIsLoading(true);
    try {
      const phoneFormatted = normalizeGhanaPhone(phoneNumber);
      if (!isValidGhanaPhone(phoneNumber)) {
        toast({ title: "Enter a valid phone number", variant: "destructive" });
        return;
      }
      if (await isPhoneNumberRegistered(supabase, phoneFormatted)) {
        toast({
          title: "Phone number already registered",
          description: "Please sign in instead.",
          variant: "destructive",
        });
        setStep("phone");
        return;
      }

      const selectedRole: AppRole = "admin";
      const { data: authData, error } = await signUp(email, password, selectedRole, fullName);
      if (error) {
        toast({ title: "Sign up failed", description: error.message, variant: "destructive" });
      } else if (authData.user) {
        const updateData: Record<string, unknown> = { phone_number: phoneFormatted };
        let retries = 3;
        let profileError = null;
        while (retries > 0) {
          const { error } = await supabase.from("profiles").update(updateData).eq("id", authData.user.id);
          if (!error) { profileError = null; break; }
          profileError = error;
          retries--;
          await new Promise((r) => setTimeout(r, 500));
        }
        if (profileError) {
          toast({ title: "Warning", description: "Account created but phone number may not be saved.", variant: "destructive" });
        }

        // Record registration code usage after signup (when provided)
        if (registerCode) {
          try {
            await supabase.rpc("use_promotion_code", { p_code: registerCode, p_user_id: authData.user.id });
          } catch { /* non-critical */ }
        }

        sendWelcomeEmail(email, fullName, selectedRole);
        toast({
          title: "Account created!",
          description: "Your account is pending approval. You'll get access once the platform team approves you.",
        });
        const { data: { session } } = await supabase.auth.getSession();
        if (session?.user) {
          navigate("/dashboard");
        } else {
          navigate("/auth");
          setIsLogin(true);
        }
      }
    } catch {
      toast({ title: "Error", description: "An unexpected error occurred.", variant: "destructive" });
    } finally { setIsLoading(false); }
  };

  const goToNextStep = () => {
    if (step === "code") {
      validateRegistrationCode();
    } else if (step === "phone") {
      if (!isValidGhanaPhone(phoneNumber)) {
        toast({ title: "Enter a valid phone number", variant: "destructive" });
        return;
      }
      continueFromPhone();
    } else if (step === "profile") {
      if (!fullName || !email || !password || !confirmPassword) {
        toast({ title: "Fill in all fields", variant: "destructive" });
        return;
      }
      if (password !== confirmPassword) {
        toast({ title: "Passwords do not match", variant: "destructive" });
        return;
      }
      if (!agreeToTerms) {
        toast({ title: "Accept the terms to continue", variant: "destructive" });
        return;
      }
      handleSignup();
    }
  };

  const goToPrevStep = () => {
    if (step === "profile") setStep("phone");
    else if (step === "phone" && registrationCodeRequired) setStep("code");
  };

  const toggleMode = () => {
    const goingToSignup = isLogin;
    setIsLogin(!isLogin);
    setStep(goingToSignup ? (registrationCodeRequired ? "code" : "phone") : "phone");
    setLoginMethod("phone");
    setLoginPhone("");
    setPhoneNumber("");
    setFullName("");
    setEmail("");
    setPassword("");
    setConfirmPassword("");
    setRegisterCode("");
    setCodeValidated(false);
    setAgreeToTerms(false);
  };

  const stepIndex = registerSteps.indexOf(step);

  const registerHeading = {
    code: {
      title: "Merchant registration",
      subtitle: "Enter your authorized registration code to begin onboarding.",
    },
    phone: {
      title: registrationCodeRequired ? "Contact information" : "Merchant registration",
      subtitle: registrationCodeRequired
        ? "Provide a valid mobile number for account verification and notifications."
        : "Start with your mobile number to create your account.",
    },
    profile: {
      title: "Create your account",
      subtitle: "Complete your profile to access the platform.",
    },
  }[step];

  if (authLoading) {
    return (
      <SneatAuthPage>
        <div className="flex min-h-[320px] items-center justify-center">
          <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
        </div>
      </SneatAuthPage>
    );
  }

  if (authMode === "reset-password") {
    return (
      <SneatAuthPage>
        <SneatAuthBrand />
        <SneatAuthHeading
          title="Set New Password"
          subtitle="Create a strong password for your account"
        />
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleResetPassword();
          }}
          className="mb-3"
        >
          <SneatAuthPasswordField
            label="New Password"
            id="newResetPassword"
            value={newResetPassword}
            onChange={setNewResetPassword}
            showPassword={showPassword}
            onTogglePassword={() => setShowPassword(!showPassword)}
            placeholder="Enter new password"
          />
          <PasswordStrengthIndicator password={newResetPassword} />
          <SneatAuthPasswordField
            label="Confirm Password"
            id="confirmResetPassword"
            value={confirmResetPassword}
            onChange={setConfirmResetPassword}
            showPassword={showPassword}
            onTogglePassword={() => setShowPassword(!showPassword)}
            placeholder="Confirm new password"
          />
          {confirmResetPassword && newResetPassword !== confirmResetPassword && (
            <p className="mb-4 text-xs text-red-500">Passwords do not match</p>
          )}
          <SneatAuthSubmit
            disabled={
              isResettingPassword ||
              !newResetPassword ||
              !confirmResetPassword ||
              newResetPassword !== confirmResetPassword
            }
          >
            {isResettingPassword ? <Loader2 className="h-5 w-5 animate-spin" /> : "Update Password"}
          </SneatAuthSubmit>
        </form>
        <button
          type="button"
          onClick={() => {
            setAuthMode("login");
            navigate("/auth", { replace: true });
          }}
          className="sneat-auth-back-btn mx-auto flex items-center gap-1"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Login
        </button>
      </SneatAuthPage>
    );
  }

  const twoFactorDialog = (
    <Dialog open={twoFactorStatus === "required"} onOpenChange={(open) => !open && cancelTwoFactor()}>
      <DialogContent className="max-w-sm rounded-md border-[#dbdade]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-[#566a7f]">
            <ShieldCheck className="h-5 w-5 text-[#f97316]" /> Two-Factor Verification
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={(e) => { e.preventDefault(); verifyTwoFactorCode(); }} className="space-y-4">
          <p className="text-sm text-[#697a8d]">
            Enter the 6-digit code from your authenticator app or use a backup code.
          </p>
          <SneatAuthField
            label="Authentication code"
            id="twoFactorCode"
            value={twoFactorCode}
            onChange={(e) => setTwoFactorCode(e.target.value.replace(/\s/g, "").toUpperCase())}
            placeholder="000000 or BACKUP"
            className="text-center font-mono tracking-widest"
          />
          <div className="flex items-center gap-2">
            <SneatAuthSubmit disabled={twoFactorVerifying || !twoFactorCode.trim()} className="flex-1">
              {twoFactorVerifying ? <Loader2 className="h-4 w-4 animate-spin" /> : "Verify"}
            </SneatAuthSubmit>
            <button type="button" onClick={cancelTwoFactor} className="sneat-auth-link px-3 text-sm">
              Sign out
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );

  return (
    <>
      <SneatAuthPage>
        <SneatAuthBrand />

        {isLogin ? (
          <>
            <SneatAuthHeading
              title="Welcome back"
              subtitle="Sign in to your account to continue"
            />

            <form onSubmit={(e) => { e.preventDefault(); void handleLogin(); }} className="mb-3">
              {loginMethod === "phone" ? (
                <div className="mb-4">
                  <label htmlFor="loginPhone" className="mb-2 block text-sm font-medium text-[#566a7f]">
                    Phone number
                  </label>
                  <div className="sneat-auth-phone-wrap">
                    <img src={ghanaFlag} alt="Ghana" className="h-4 w-6 object-contain" />
                    <span className="sneat-auth-phone-prefix">+233</span>
                    <input
                      id="loginPhone"
                      type="tel"
                      className="sneat-auth-phone-input"
                      placeholder="024 512 3456"
                      value={loginPhone}
                      onChange={(e) => setLoginPhone(formatPhone(e.target.value))}
                      autoFocus
                    />
                  </div>
                </div>
              ) : (
                <SneatAuthField
                  label="Email address"
                  id="loginEmail"
                  type="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoFocus
                />
              )}

              <div className="mb-4">
                <div className="mb-2 flex items-center justify-between gap-3">
                  <label htmlFor="loginPassword" className="text-sm font-medium text-[#566a7f]">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowPasswordReset(true)}
                    className="sneat-auth-link text-xs"
                  >
                    Forgot Password?
                  </button>
                </div>
                <SneatAuthPasswordField
                  label=""
                  id="loginPassword"
                  value={password}
                  onChange={setPassword}
                  showPassword={showPassword}
                  onTogglePassword={() => setShowPassword(!showPassword)}
                />
              </div>

              <SneatAuthCheckbox id="rememberMe" checked={rememberMe} onChange={setRememberMe}>
                Remember Me
              </SneatAuthCheckbox>

              <SneatAuthSubmit
                disabled={
                  isLoading ||
                  !password ||
                  (loginMethod === "phone"
                    ? loginPhone.replace(/\s/g, "").length < 9
                    : !email.trim())
                }
              >
                {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Sign in"}
              </SneatAuthSubmit>

              <SneatAuthSecondaryButton
                onClick={() => setLoginMethod(loginMethod === "phone" ? "email" : "phone")}
              >
                {loginMethod === "phone" ? "Sign in with email" : "Sign in with phone"}
              </SneatAuthSecondaryButton>
            </form>

            <SneatAuthFooterLink
              prefix="Don't have an account?"
              linkText="Sign up"
              onClick={toggleMode}
            />
          </>
        ) : !settingsLoaded ? (
          <div className="flex min-h-[280px] flex-col items-center justify-center gap-3">
            <Loader2 className="h-8 w-8 animate-spin text-[#f97316]" />
            <p className="text-sm text-[#697a8d]">Loading sign-up options…</p>
          </div>
        ) : (
          <>
            <SneatAuthHeading
              title={registerHeading.title}
              subtitle={registerHeading.subtitle}
              centered={step === "profile"}
            />
            {step !== "profile" && registerSteps.length > 1 && (
              <SneatAuthStepDots current={stepIndex} total={registerSteps.length} />
            )}

            <form onSubmit={(e) => { e.preventDefault(); goToNextStep(); }} className="mb-3">
              {step === "code" && (
                <SneatAuthField
                  label="Registration Code"
                  id="registerCode"
                  type="text"
                  placeholder="Enter your code"
                  value={registerCode}
                  onChange={(e) => {
                    setRegisterCode(e.target.value.toUpperCase());
                    setCodeValidated(false);
                  }}
                  className="text-center font-mono uppercase tracking-widest"
                  autoFocus
                />
              )}

              {step === "phone" && (
                <div className="mb-4">
                  <label htmlFor="registerPhone" className="mb-2 block text-sm font-medium text-[#566a7f]">
                    Phone Number
                  </label>
                  <div className="sneat-auth-phone-wrap">
                    <img src={ghanaFlag} alt="Ghana" className="h-4 w-6 object-contain" />
                    <span className="sneat-auth-phone-prefix">+233</span>
                    <input
                      id="registerPhone"
                      type="tel"
                      className="sneat-auth-phone-input"
                      placeholder="024 512 3456"
                      value={phoneNumber}
                      onChange={(e) => setPhoneNumber(formatPhone(e.target.value))}
                      autoFocus
                    />
                  </div>
                </div>
              )}

              {step === "profile" && (
                <>
                  <SneatAuthField
                    label="Full name"
                    id="fullName"
                    type="text"
                    placeholder="Jane Doe"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    autoFocus
                  />
                  <SneatAuthField
                    label="Email address"
                    id="registerEmail"
                    type="email"
                    placeholder="name@example.com"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                  />
                  <SneatAuthPasswordField
                    label="Password"
                    id="registerPassword"
                    value={password}
                    onChange={setPassword}
                    showPassword={showPassword}
                    onTogglePassword={() => setShowPassword(!showPassword)}
                    placeholder="Create a password"
                  />
                  <SneatAuthPasswordField
                    label="Confirm password"
                    id="confirmPassword"
                    value={confirmPassword}
                    onChange={setConfirmPassword}
                    showPassword={showPassword}
                    onTogglePassword={() => setShowPassword(!showPassword)}
                    placeholder="Repeat password"
                  />
                  <PasswordStrengthIndicator password={password} />
                  <SneatAuthCheckbox id="terms" checked={agreeToTerms} onChange={setAgreeToTerms}>
                    I agree to the{" "}
                    <button type="button" className="sneat-auth-link">
                      terms and privacy
                    </button>
                  </SneatAuthCheckbox>
                </>
              )}

              <div className={`flex gap-3 ${step === registerSteps[0] ? "" : "mt-2"}`}>
                {step !== registerSteps[0] && (
                  <button type="button" onClick={goToPrevStep} className="sneat-auth-secondary-btn flex-1">
                    Back
                  </button>
                )}
                <SneatAuthSubmit disabled={isLoading || isValidatingCode} className="flex-1">
                  {isLoading || isValidatingCode ? (
                    <Loader2 className="h-5 w-5 animate-spin" />
                  ) : step === "profile" ? (
                    "Sign up"
                  ) : step === "code" ? (
                    "Continue"
                  ) : (
                    "Next"
                  )}
                </SneatAuthSubmit>
              </div>
            </form>

            <SneatAuthFooterLink
              prefix="Already have an account?"
              linkText="Sign in"
              onClick={toggleMode}
            />
          </>
        )}
      </SneatAuthPage>

      <PasswordReset isOpen={showPasswordReset} onClose={() => setShowPasswordReset(false)} />
      {twoFactorDialog}
    </>
  );
}
