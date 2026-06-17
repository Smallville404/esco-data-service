import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/hooks/use-toast";
import { OTPInput } from "./OTPInput";
import { Loader2, Phone, ArrowLeft, CheckCircle, MessageSquare } from "lucide-react";

interface PhoneAuthProps {
  onSuccess: (phone: string) => void;
  onBack: () => void;
}

export function PhoneAuth({ onSuccess, onBack }: PhoneAuthProps) {
  const [step, setStep] = useState<"phone" | "otp">("phone");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);

  const formatPhone = (value: string) => {
    // Remove non-digits
    const digits = value.replace(/\D/g, "");
    // Limit to 10 digits (Ghana format)
    return digits.slice(0, 10);
  };

  const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPhone(formatPhone(e.target.value));
  };

  const sendOTP = async () => {
    if (phone.length < 9) {
      toast({
        title: "Invalid phone number",
        description: "Please enter a valid Ghana phone number",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      const response = await supabase.functions.invoke("send-otp", {
        body: { phone, action: "send" },
      });

      if (response.error) {
        throw new Error(response.error.message || "Failed to send OTP");
      }

      if (!response.data?.success) {
        throw new Error(response.data?.error || "Failed to send OTP");
      }

      toast({
        title: "OTP Sent",
        description: "Check your phone for the verification code",
      });
      setStep("otp");
      
      // Start countdown
      setCountdown(60);
      const timer = setInterval(() => {
        setCountdown((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } catch (error: any) {
      toast({
        title: "Error",
        description: error.message || "Failed to send OTP",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  const verifyOTP = async () => {
    if (otp.length !== 6) {
      toast({
        title: "Invalid OTP",
        description: "Please enter the 6-digit code",
        variant: "destructive",
      });
      return;
    }

    setIsLoading(true);
    try {
      const response = await supabase.functions.invoke("send-otp", {
        body: { phone, action: "verify", code: otp },
      });

      if (response.error) {
        throw new Error(response.error.message || "Verification failed");
      }

      if (!response.data?.verified) {
        throw new Error(response.data?.error || "Invalid OTP");
      }

      toast({
        title: "Phone Verified",
        description: "Your phone number has been verified",
      });
      onSuccess(phone);
    } catch (error: any) {
      toast({
        title: "Verification Failed",
        description: error.message || "Invalid OTP code",
        variant: "destructive",
      });
    } finally {
      setIsLoading(false);
    }
  };

  if (step === "otp") {
    return (
      <form onSubmit={(e) => { e.preventDefault(); verifyOTP(); }} className="space-y-6">
        <button
          type="button"
          onClick={() => setStep("phone")}
          className="flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors"
        >
          <ArrowLeft className="w-4 h-4 mr-1" />
          Change number
        </button>

        <div className="text-center">
          <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
            <MessageSquare className="w-8 h-8 text-primary" />
          </div>
          <h2 className="text-xl font-bold text-foreground">Enter Verification Code</h2>
          <p className="text-sm text-muted-foreground mt-1">
            We sent a 6-digit code to <strong>+233 {phone}</strong>
          </p>
        </div>

        <div className="space-y-4">
          <OTPInput
            value={otp}
            onChange={setOtp}
            disabled={isLoading}
          />

          <Button
            type="submit"
            variant="glow"
            className="w-full"
            disabled={isLoading || otp.length !== 6}
          >
            {isLoading ? (
              <>
                <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                Verifying...
              </>
            ) : (
              "Verify Code"
            )}
          </Button>

          <div className="text-center">
            {countdown > 0 ? (
              <p className="text-sm text-muted-foreground">
                Resend code in {countdown}s
              </p>
            ) : (
              <button
                type="button"
                onClick={sendOTP}
                className="text-sm text-primary hover:underline"
                disabled={isLoading}
              >
                Resend Code
              </button>
            )}
          </div>
        </div>
      </form>
    );
  }

  return (
    <form onSubmit={(e) => { e.preventDefault(); sendOTP(); }} className="space-y-6">
      <button
        type="button"
        onClick={onBack}
        className="flex items-center text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <ArrowLeft className="w-4 h-4 mr-1" />
        Back to login options
      </button>

      <div className="text-center">
        <div className="mx-auto w-16 h-16 rounded-full bg-primary/10 flex items-center justify-center mb-4">
          <Phone className="w-8 h-8 text-primary" />
        </div>
        <h2 className="text-xl font-bold text-foreground">Phone Verification</h2>
        <p className="text-sm text-muted-foreground mt-1">
          Enter your phone number to receive a verification code
        </p>
      </div>

      <div className="space-y-4">
        <div className="space-y-2">
          <Label htmlFor="phone">Phone Number</Label>
          <div className="flex gap-2">
            <div className="flex items-center justify-center px-3 bg-muted rounded-lg text-sm font-medium">
              +233
            </div>
            <Input
              id="phone"
              type="tel"
              placeholder="055 123 4567"
              value={phone}
              onChange={handlePhoneChange}
              className="bg-input flex-1"
              autoFocus
            />
          </div>
          <p className="text-xs text-muted-foreground">
            Enter your Ghana phone number without the country code
          </p>
        </div>

        <Button
          type="submit"
          variant="glow"
          className="w-full"
          disabled={isLoading || phone.length < 9}
        >
          {isLoading ? (
            <>
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
              Sending...
            </>
          ) : (
            "Send Verification Code"
          )}
        </Button>
      </div>
    </form>
  );
}
