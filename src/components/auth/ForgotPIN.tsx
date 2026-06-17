import { useState, useRef } from "react";
import { ArrowLeft, Phone, Key, Loader2, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { supabase } from "@/integrations/supabase/client";
import ghanaFlag from "@/assets/ghana-flag.svg";

type Step = "phone" | "otp" | "newpin" | "success";

interface ForgotPINProps {
  onBack: () => void;
  onSuccess: () => void;
}

export function ForgotPIN({ onBack, onSuccess }: ForgotPINProps) {
  const [step, setStep] = useState<Step>("phone");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [otp, setOtp] = useState(["", "", "", "", "", ""]);
  const [newPin, setNewPin] = useState(["", "", "", ""]);
  const [confirmPin, setConfirmPin] = useState(["", "", "", ""]);
  const [isLoading, setIsLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [userId, setUserId] = useState<string | null>(null);

  const otpRefs = useRef<(HTMLInputElement | null)[]>([]);
  const pinRefs = useRef<(HTMLInputElement | null)[]>([]);
  const confirmPinRefs = useRef<(HTMLInputElement | null)[]>([]);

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

  const handlePinChange = (index: number, value: string, isConfirm = false) => {
    if (!/^\d*$/.test(value)) return;
    const setter = isConfirm ? setConfirmPin : setNewPin;
    const refs = isConfirm ? confirmPinRefs : pinRefs;
    const current = isConfirm ? confirmPin : newPin;
    
    const updated = [...current];
    updated[index] = value.slice(-1);
    setter(updated);
    
    if (value && index < 3) {
      refs.current[index + 1]?.focus();
    }
  };

  const handlePinKeyDown = (index: number, e: React.KeyboardEvent, isConfirm = false) => {
    const refs = isConfirm ? confirmPinRefs : pinRefs;
    const current = isConfirm ? confirmPin : newPin;
    
    if (e.key === "Backspace" && !current[index] && index > 0) {
      refs.current[index - 1]?.focus();
    }
  };

  const startCountdown = () => {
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
  };

  const sendOtp = async () => {
    if (phoneNumber.replace(/\s/g, "").length < 9) {
      toast({ title: "Enter a valid phone number", variant: "destructive" });
      return;
    }

    setIsLoading(true);
    try {
      const phoneFormatted = `+233${phoneNumber.replace(/\s/g, "").slice(-9)}`;

      // Check if phone exists in profiles
      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("id")
        .eq("phone_number", phoneFormatted)
        .maybeSingle();

      if (profileError || !profile) {
        toast({
          title: "Phone not found",
          description: "No account found with this phone number.",
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }

      setUserId(profile.id);

      // Send OTP via Moolre
      const { data, error } = await supabase.functions.invoke("send-otp-moolre", {
        body: { phone: phoneFormatted, action: "send" },
      });

      if (error || !data?.success) {
        toast({
          title: "Failed to send OTP",
          description: data?.error || "Please try again later.",
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }

      toast({ title: "OTP sent!", description: "Check your phone for the verification code." });
      startCountdown();
      setStep("otp");
    } catch {
      toast({ title: "Error", description: "An unexpected error occurred.", variant: "destructive" });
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

    setIsLoading(true);
    try {
      const phoneFormatted = `+233${phoneNumber.replace(/\s/g, "").slice(-9)}`;

      const { data, error } = await supabase.functions.invoke("send-otp-moolre", {
        body: { phone: phoneFormatted, action: "verify", code: otpValue },
      });

      if (error || !data?.verified) {
        toast({
          title: "Verification failed",
          description: data?.error || "Invalid or expired code.",
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }

      toast({ title: "Verified!", description: "Now set your new PIN." });
      setStep("newpin");
    } catch {
      toast({ title: "Error", description: "An unexpected error occurred.", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const resetPin = async () => {
    const pinValue = newPin.join("");
    const confirmValue = confirmPin.join("");

    if (pinValue.length !== 4) {
      toast({ title: "Enter a 4-digit PIN", variant: "destructive" });
      return;
    }

    if (pinValue !== confirmValue) {
      toast({ title: "PINs don't match", description: "Please confirm your PIN correctly.", variant: "destructive" });
      return;
    }

    if (!userId) {
      toast({ title: "Error", description: "Session expired. Please start over.", variant: "destructive" });
      setStep("phone");
      return;
    }

    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke("hash-pin", {
        body: { action: "hash", pin: pinValue, user_id: userId },
      });

      if (error || !data?.success) {
        toast({
          title: "Failed to reset PIN",
          description: "Please try again.",
          variant: "destructive",
        });
        setIsLoading(false);
        return;
      }

      toast({ title: "PIN Reset Successful!", description: "You can now login with your new PIN." });
      setStep("success");
    } catch {
      toast({ title: "Error", description: "An unexpected error occurred.", variant: "destructive" });
    } finally {
      setIsLoading(false);
    }
  };

  const resendOtp = async () => {
    if (countdown > 0) return;
    setOtp(["", "", "", "", "", ""]);
    await sendOtp();
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="icon" onClick={step === "success" ? onSuccess : onBack}>
          <ArrowLeft className="h-5 w-5" />
        </Button>
        <div>
          <h2 className="text-xl font-bold text-foreground">
            {step === "phone" && "Reset PIN"}
            {step === "otp" && "Verify Phone"}
            {step === "newpin" && "Set New PIN"}
            {step === "success" && "PIN Reset Complete"}
          </h2>
          <p className="text-sm text-muted-foreground">
            {step === "phone" && "Enter your registered phone number"}
            {step === "otp" && "Enter the code sent to your phone"}
            {step === "newpin" && "Create a new 4-digit PIN"}
            {step === "success" && "Your PIN has been updated"}
          </p>
        </div>
      </div>

      {/* Step: Phone */}
      {step === "phone" && (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label className="text-foreground font-medium">Phone Number</Label>
            <div className="relative">
              <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center gap-2 pointer-events-none">
                <img src={ghanaFlag} alt="Ghana flag" className="h-4 w-6 object-contain" />
                <span className="text-muted-foreground text-sm">+233</span>
              </div>
              <Input
                type="tel"
                placeholder="XX XXX XXXX"
                value={phoneNumber}
                onChange={(e) => setPhoneNumber(formatPhone(e.target.value))}
                className="pl-24 bg-background"
              />
            </div>
          </div>

          <Button onClick={sendOtp} disabled={isLoading} className="w-full">
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Phone className="h-4 w-4 mr-2" />}
            Send Verification Code
          </Button>
        </div>
      )}

      {/* Step: OTP */}
      {step === "otp" && (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label className="text-foreground font-medium">Verification Code</Label>
            <div className="flex gap-2 justify-center">
              {otp.map((digit, i) => (
                <Input
                  key={i}
                  ref={(el) => (otpRefs.current[i] = el)}
                  type="text"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handleOtpChange(i, e.target.value)}
                  onKeyDown={(e) => handleOtpKeyDown(i, e)}
                  className="w-12 h-12 text-center text-lg font-bold bg-background"
                />
              ))}
            </div>
          </div>

          <Button onClick={verifyOtp} disabled={isLoading} className="w-full">
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Check className="h-4 w-4 mr-2" />}
            Verify Code
          </Button>

          <div className="text-center">
            {countdown > 0 ? (
              <p className="text-sm text-muted-foreground">Resend code in {countdown}s</p>
            ) : (
              <Button variant="link" onClick={resendOtp} disabled={isLoading}>
                Resend Code
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Step: New PIN */}
      {step === "newpin" && (
        <div className="space-y-4">
          <div className="space-y-2">
            <Label className="text-foreground font-medium">New PIN</Label>
            <div className="flex gap-3 justify-center">
              {newPin.map((digit, i) => (
                <Input
                  key={i}
                  ref={(el) => (pinRefs.current[i] = el)}
                  type="password"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handlePinChange(i, e.target.value)}
                  onKeyDown={(e) => handlePinKeyDown(i, e)}
                  className="w-14 h-14 text-center text-2xl font-bold bg-background"
                />
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <Label className="text-foreground font-medium">Confirm PIN</Label>
            <div className="flex gap-3 justify-center">
              {confirmPin.map((digit, i) => (
                <Input
                  key={i}
                  ref={(el) => (confirmPinRefs.current[i] = el)}
                  type="password"
                  inputMode="numeric"
                  maxLength={1}
                  value={digit}
                  onChange={(e) => handlePinChange(i, e.target.value, true)}
                  onKeyDown={(e) => handlePinKeyDown(i, e, true)}
                  className="w-14 h-14 text-center text-2xl font-bold bg-background"
                />
              ))}
            </div>
          </div>

          <Button onClick={resetPin} disabled={isLoading} className="w-full">
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Key className="h-4 w-4 mr-2" />}
            Reset PIN
          </Button>
        </div>
      )}

      {/* Step: Success */}
      {step === "success" && (
        <div className="space-y-4 text-center">
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center">
            <Check className="h-8 w-8 text-primary" />
          </div>
          <p className="text-muted-foreground">Your PIN has been reset successfully. You can now login with your new PIN.</p>
          <Button onClick={onSuccess} className="w-full">
            Back to Login
          </Button>
        </div>
      )}
    </div>
  );
}
