import { useState, useEffect } from "react";
import { supabase } from "@/integrations/supabase/client";

interface ValidatedCode {
  type: "admin_referral" | "promotion";
  adminId?: string;
  adminName?: string;
  usesCount: number;
  targetRole?: "admin" | "super_admin";
  promoId?: string;
  maxUses?: number;
}

export function usePromoCodeValidation(code: string) {
  const [validatedCode, setValidatedCode] = useState<ValidatedCode | null>(null);
  const [isValidating, setIsValidating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const validateCode = async () => {
      if (!code || code.length < 3) {
        setValidatedCode(null);
        setError(null);
        return;
      }

      setIsValidating(true);
      setError(null);

      try {
        // Use secure RPC function with rate limiting
        const { data, error: rpcError } = await supabase.rpc(
          "validate_promotion_code",
          { p_code: code }
        );

        if (rpcError) {
          setError("Failed to validate code");
          setValidatedCode(null);
          return;
        }

        const result = data as {
          success: boolean;
          error?: string;
          rate_limited?: boolean;
          type?: string;
          admin_id?: string;
          admin_name?: string;
          uses_count?: number;
          promo_id?: string;
          max_uses?: number;
          target_role?: string;
        };

        if (!result.success) {
          setError(result.error || "Invalid code");
          setValidatedCode(null);
          return;
        }

        if (result.type === "admin_referral") {
          setValidatedCode({
            type: "admin_referral",
            adminId: result.admin_id,
            adminName: result.admin_name,
            usesCount: result.uses_count || 0,
          });
        } else if (result.type === "promotion") {
          setValidatedCode({
            type: "promotion",
            targetRole: result.target_role as "admin" | "super_admin",
            promoId: result.promo_id,
            usesCount: result.uses_count || 0,
            maxUses: result.max_uses,
          });
        }
      } catch {
        setError("Failed to validate code");
        setValidatedCode(null);
      } finally {
        setIsValidating(false);
      }
    };

    const debounce = setTimeout(validateCode, 400);
    return () => clearTimeout(debounce);
  }, [code]);

  return { validatedCode, isValidating, error };
}

export async function usePromotionCodeAfterSignup(
  code: string,
  userId: string
): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("use_promotion_code", {
      p_code: code,
      p_user_id: userId,
    });

    if (error) return false;
    return (data as { success: boolean })?.success || false;
  } catch {
    return false;
  }
}
