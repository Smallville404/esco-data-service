import { useState, useRef } from "react";
import { Loader2, ArrowLeft, Eye, EyeOff } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import ghanaFlag from "@/assets/ghana-flag.svg";

interface PhoneOtpAuthProps {
  onSuccess?: (email: string) => void;
  onBack?: () => void;
  variant?: "default" | "sneat";
}

export function PhoneOtpAuth({ onSuccess, onBack, variant = "default" }: PhoneOtpAuthProps) {
  const navigate = useNavigate();
  const [step, setStep] = useState<"phone" | "otp" | "password">("phone");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [userEmail, setUserEmail] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);

  const formatPhone = (value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, 10);
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)} ${digits.slice(3)}`;
    return `${digits.slice(0, 3)} ${digits.slice(3, 6)} ${digits.slice(6)}`;
  };

  const handleOtpChange = (index: number, value: string) => {
    if (!/^\d*$/.test(value)) return;
    const newOtp = [...otp];
    newOtp[index] = value.slice(-1);
    setOtp(newOtp);
    if (value && index < 5) {
      otpRefs.current[index + 1]?.focus();
    }
  };

  const handleOtpKeyDown = (index: number, e: React.KeyboardEvent) => {
    if (e.key === "Backspace" && !otp[index] && index > 0) {
      otpRefs.current[index - 1]?.focus();
    }
  };

  const sendOtp = async () => {
    const phoneFormatted = `+233${phoneNumber.replace(/\s/g, "").slice(-9)}`;
    if (phoneFormatted.length < 13) {
      toast({ title: "Enter a valid phone number", variant: "destructive" });
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-otp-moolre", {
        body: { phone: phoneFormatted, action: "send" },
      });

      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || "Failed to send OTP");
      }

      toast({ title: "OTP Sent", description: "Check your phone for the verification code." });
      setStep("otp");
      setCountdown(60);
      
      const interval = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(interval);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to send OTP";
      toast({ title: "Error", description: message, variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const verifyOtp = async () => {
    const otpValue = otp.join("");
    if (otpValue.length !== 6) {
      toast({ title: "Enter the 6-digit code", variant: "destructive" });
      return;
    }

    const phoneFormatted = `+233${phoneNumber.replace(/\s/g, "").slice(-9)}`;
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("send-otp-moolre", {
        body: { phone: phoneFormatted, action: "verify", code: otpValue },
      });

      if (error || !data?.success) {
        throw new Error(data?.error || error?.message || "Invalid OTP");
      }

      // Use edge function to find user by phone (bypasses RLS)
      const { data: userLookup, error: lookupError } = await supabase.functions.invoke("verify-phone-user", {
        body: { phone_number: phoneFormatted },
      });

      console.log("Phone user lookup result:", { userLookup, lookupError });

      if (lookupError || !userLookup?.found) {
        toast({
          title: "Account not found",
          description: userLookup?.message || "No account found with this phone number. Please sign up first.",
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }

      // OTP verified, now ask for password
      setUserEmail(userLookup.email);
      setStep("password");
      toast({ title: "Phone Verified!", description: "Enter your password to complete login." });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "OTP verification failed";
      toast({ title: "Error", description: message, variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const completeLogin = async () => {
    if (!password) {
      toast({ title: "Enter your password", variant: "destructive" });
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: userEmail,
        password,
      });

      if (error) {
        toast({
          title: "Login failed",
          description: error.message,
          variant: "destructive",
        });
        return;
      }

      if (data?.user) {
        // Log login attempt
        try {
          const ua = navigator.userAgent;
          const isMobile = /iPhone|iPad|iPod|Android/i.test(ua);
          const browser = ua.match(/(Chrome|Firefox|Safari|Edge|Opera)/)?.[0] || "Unknown";
          const os = ua.match(/(Windows|Mac|Linux|Android|iOS)/i)?.[0] || "Unknown";
          const deviceInfo = `${browser} on ${os}${isMobile ? " (Mobile)" : " (Desktop)"}`;
          
          await supabase.from("login_history").insert({
            user_id: data.user.id,
            device_info: deviceInfo,
            login_method: "phone_otp",
            status: "success",
          });
        } catch (e) {
          console.error("Failed to log login:", e);
        }

        toast({ title: "Welcome back!", description: "Successfully logged in." });
        
        if (onSuccess) {
          onSuccess(userEmail);
        } else {
          navigate("/dashboard");
        }
      }
    } catch {
      toast({
        title: "Error",
        description: "An unexpected error occurred.",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const isSneat = variant === "sneat";
  const otpInputClass = isSneat
    ? "sneat-auth-otp-input"
    : "w-10 h-12 sm:w-12 sm:h-14 text-xl font-bold text-center border-2 rounded-xl bg-background focus:border-primary focus:ring-2 focus:ring-primary/20 transition-all";
  const submitClass = isSneat
    ? "sneat-auth-submit"
    : "w-full bg-primary text-primary-foreground hover:bg-primary/90";
  const backClass = isSneat ? "sneat-auth-back-btn" : "gap-2";
  const BackButton = ({ onClick, label = "Back" }: { onClick: () => void; label?: string }) =>
    isSneat ? (
      <button type="button" onClick={onClick} className={backClass}>
        <ArrowLeft className="h-4 w-4" /> {label}
      </button>
    ) : (
      <Button type="button" variant="ghost" size="sm" onClick={onClick} className={backClass}>
        <ArrowLeft className="h-4 w-4" />
        {label}
      </Button>
    );

  const resendOtp = () => {
    if (countdown > 0) return;
    setOtp(["", "", "", "", "", ""]);
    sendOtp();
  };

  // Password step after OTP verification
  if (step === "password") {
    return (
      <form onSubmit={(e) => { e.preventDefault(); completeLogin(); }} className="space-y-4">
        <BackButton onClick={() => setStep("otp")} />

        <div className="py-1 text-center">
          <p className={isSneat ? "text-sm text-[#697a8d]" : "text-sm text-muted-foreground"}>
            Signing in as <span className={isSneat ? "font-medium text-[#566a7f]" : "font-medium text-foreground"}>{userEmail}</span>
          </p>
        </div>

        <div className="space-y-2">
          <Label className={isSneat ? "text-sm font-medium text-[#566a7f]" : "text-foreground font-medium"}>Password</Label>
          <div className={isSneat ? "sneat-auth-password-group" : "relative"}>
            {isSneat ? (
              <>
                <input
                  type={showPassword ? "text" : "password"}
                  placeholder="············"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="sneat-auth-input sneat-auth-input-password"
                />
                <button type="button" className="sneat-auth-password-toggle" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff className="h-[1.15rem] w-[1.15rem]" /> : <Eye className="h-[1.15rem] w-[1.15rem]" />}
                </button>
              </>
            ) : (
              <>
                <Input
                  type={showPassword ? "text" : "password"}
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="bg-background pr-10"
                />
                <button type="button" className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" onClick={() => setShowPassword(!showPassword)}>
                  {showPassword ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}
                </button>
              </>
            )}
          </div>
        </div>

        {isSneat ? (
          <button type="submit" disabled={isLoading || !password} className={submitClass}>
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Sign in"}
          </button>
        ) : (
          <Button type="submit" disabled={isLoading || !password} className={submitClass}>
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Sign In"}
          </Button>
        )}
      </form>
    );
  }

  if (step === "otp") {
    return (
      <form onSubmit={(e) => { e.preventDefault(); verifyOtp(); }} className="space-y-4">
        <BackButton onClick={() => setStep("phone")} />

        <div className="space-y-2">
          <Label className={isSneat ? "text-sm font-medium text-[#566a7f]" : "text-foreground font-medium"}>Enter OTP Code</Label>
          <p className={isSneat ? "text-sm text-[#697a8d]" : "text-sm text-muted-foreground"}>
            We sent a 6-digit code to +233{phoneNumber.replace(/\s/g, "")}
          </p>
          <div className="flex justify-center gap-2 sm:gap-3">
            {otp.map((digit, index) => (
              <input
                key={index}
                ref={(el) => (otpRefs.current[index] = el)}
                type="text"
                inputMode="numeric"
                maxLength={1}
                value={digit}
                onChange={(e) => handleOtpChange(index, e.target.value)}
                onKeyDown={(e) => handleOtpKeyDown(index, e)}
                className={`${otpInputClass} ${digit ? (isSneat ? "sneat-auth-otp-filled" : "border-primary") : isSneat ? "" : "border-input"}`}
              />
            ))}
          </div>
        </div>

        {isSneat ? (
          <button type="submit" disabled={isLoading || otp.join("").length !== 6} className={submitClass}>
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Verify OTP"}
          </button>
        ) : (
          <Button type="submit" disabled={isLoading || otp.join("").length !== 6} className={submitClass}>
            {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Verify OTP"}
          </Button>
        )}

        <div className="text-center">
          {countdown > 0 ? (
            <p className={isSneat ? "text-sm text-[#697a8d]" : "text-sm text-muted-foreground"}>Resend code in {countdown}s</p>
          ) : isSneat ? (
            <button type="button" onClick={resendOtp} className="sneat-auth-link text-sm">Resend OTP</button>
          ) : (
            <Button type="button" variant="link" onClick={resendOtp} className="text-primary">Resend OTP</Button>
          )}
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); sendOtp(); }} className="space-y-4">
      <div className="space-y-2">
        <Label className={isSneat ? "text-sm font-medium text-[#566a7f]" : "text-foreground font-medium"}>Phone Number</Label>
        <div className={isSneat ? "sneat-auth-phone-wrap" : "flex items-center gap-3 bg-background border border-input rounded-xl p-3"}>
          <img src={ghanaFlag} alt="Ghana flag" className="h-4 w-6 object-contain" />
          <span className={isSneat ? "text-sm font-medium text-[#566a7f]" : "text-foreground font-medium"}>+233</span>
          <input
            type="tel"
            placeholder="024 512 3456"
            value={phoneNumber}
            onChange={(e) => setPhoneNumber(formatPhone(e.target.value))}
            className={isSneat ? undefined : "flex-1 bg-transparent outline-none text-foreground placeholder:text-muted-foreground"}
          />
        </div>
      </div>

      {isSneat ? (
        <button type="submit" disabled={isLoading || phoneNumber.replace(/\s/g, "").length < 9} className={submitClass}>
          {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Send OTP"}
        </button>
      ) : (
        <Button type="submit" disabled={isLoading || phoneNumber.replace(/\s/g, "").length < 9} className={submitClass}>
          {isLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : "Send OTP"}
        </Button>
      )}
    </form>
  );
}
