import { useState, useRef, useEffect, KeyboardEvent, ClipboardEvent } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface OTPInputProps {
  length?: number;
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

export function OTPInput({ length = 6, value, onChange, disabled }: OTPInputProps) {
  const inputRefs = useRef<(HTMLInputElement | null)[]>([]);
  const [localValues, setLocalValues] = useState<string[]>(
    value.split("").slice(0, length).concat(Array(length).fill("")).slice(0, length)
  );

  useEffect(() => {
    setLocalValues(
      value.split("").slice(0, length).concat(Array(length).fill("")).slice(0, length)
    );
  }, [value, length]);

  // Web OTP API for auto-detection of SMS codes
  useEffect(() => {
    if (!("OTPCredential" in window)) {
      console.log("Web OTP API not supported on this browser");
      return;
    }

    const abortController = new AbortController();

    const detectOTP = async () => {
      try {
        // @ts-ignore - OTPCredential is not in TypeScript types yet
        const credential = await navigator.credentials.get({
          // @ts-ignore
          otp: { transport: ["sms"] },
          signal: abortController.signal,
        });

        if (credential && "code" in credential) {
          const code = (credential as { code: string }).code;
          const digits = code.replace(/\D/g, "").slice(0, length);
          
          if (digits.length > 0) {
            const newValues = digits.split("").concat(Array(length).fill("")).slice(0, length);
            setLocalValues(newValues);
            onChange(newValues.join(""));
            
            // Focus the last filled input or the next empty one
            const lastIndex = Math.min(digits.length, length - 1);
            inputRefs.current[lastIndex]?.focus();
          }
        }
      } catch (error: any) {
        // Ignore abort errors (expected when component unmounts)
        if (error.name !== "AbortError") {
          console.log("OTP detection not available:", error.message);
        }
      }
    };

    detectOTP();

    return () => {
      abortController.abort();
    };
  }, [length, onChange]);

  const updateValues = (digits: string) => {
    const cleanDigits = digits.replace(/\D/g, "").slice(0, length);
    if (cleanDigits.length > 0) {
      const newValues = cleanDigits.split("").concat(Array(length).fill("")).slice(0, length);
      setLocalValues(newValues);
      onChange(newValues.join(""));
      // Focus the appropriate input
      const focusIndex = Math.min(cleanDigits.length, length - 1);
      setTimeout(() => inputRefs.current[focusIndex]?.focus(), 0);
    }
  };

  const focusInput = (index: number) => {
    if (index >= 0 && index < length) {
      inputRefs.current[index]?.focus();
    }
  };

  const handleChange = (index: number, newValue: string) => {
    // If user pastes multiple digits into a single input, handle it
    if (newValue.length > 1) {
      updateValues(newValue);
      return;
    }

    if (!/^\d*$/.test(newValue)) return;

    const newValues = [...localValues];
    newValues[index] = newValue.slice(-1);
    setLocalValues(newValues);
    onChange(newValues.join(""));

    if (newValue && index < length - 1) {
      focusInput(index + 1);
    }
  };

  const handleKeyDown = (index: number, e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Backspace") {
      if (!localValues[index] && index > 0) {
        focusInput(index - 1);
      }
    } else if (e.key === "ArrowLeft" && index > 0) {
      focusInput(index - 1);
    } else if (e.key === "ArrowRight" && index < length - 1) {
      focusInput(index + 1);
    }
  };

  const handlePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    e.stopPropagation();
    const pastedData = e.clipboardData.getData("text");
    updateValues(pastedData);
  };

  // Handle focus to select all content
  const handleFocus = (e: React.FocusEvent<HTMLInputElement>) => {
    e.target.select();
  };

  return (
    <div className="flex gap-2 justify-center">
      {Array.from({ length }).map((_, index) => (
        <Input
          key={index}
          ref={(el) => (inputRefs.current[index] = el)}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          value={localValues[index]}
          onChange={(e) => handleChange(index, e.target.value)}
          onKeyDown={(e) => handleKeyDown(index, e)}
          onPaste={handlePaste}
          onFocus={handleFocus}
          disabled={disabled}
          autoComplete={index === 0 ? "one-time-code" : "off"}
          className={cn(
            "w-12 h-14 text-center text-2xl font-bold bg-input",
            "focus:ring-2 focus:ring-primary focus:border-primary"
          )}
        />
      ))}
    </div>
  );
}
