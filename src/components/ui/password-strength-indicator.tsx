import { useMemo } from "react";
import { cn } from "@/lib/utils";
import { Check, X } from "lucide-react";

interface PasswordStrengthIndicatorProps {
  password: string;
  className?: string;
  showRequirements?: boolean;
}

interface StrengthResult {
  score: number;
  label: string;
  color: string;
}

const requirements = [
  { label: "At least 8 characters", test: (p: string) => p.length >= 8 },
  { label: "Contains uppercase letter", test: (p: string) => /[A-Z]/.test(p) },
  { label: "Contains lowercase letter", test: (p: string) => /[a-z]/.test(p) },
  { label: "Contains number", test: (p: string) => /[0-9]/.test(p) },
  { label: "Contains special character", test: (p: string) => /[!@#$%^&*(),.?":{}|<>]/.test(p) },
];

function calculateStrength(password: string): StrengthResult {
  if (!password) return { score: 0, label: "", color: "" };

  let score = 0;
  
  // Length scoring
  if (password.length >= 6) score += 1;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  
  // Character variety
  if (/[A-Z]/.test(password)) score += 1;
  if (/[a-z]/.test(password)) score += 1;
  if (/[0-9]/.test(password)) score += 1;
  if (/[!@#$%^&*(),.?":{}|<>]/.test(password)) score += 1;

  // Normalize to 0-4 scale
  const normalizedScore = Math.min(Math.floor(score / 1.75), 4);

  const levels: StrengthResult[] = [
    { score: 0, label: "", color: "" },
    { score: 1, label: "Weak", color: "bg-destructive" },
    { score: 2, label: "Fair", color: "bg-orange-500" },
    { score: 3, label: "Good", color: "bg-yellow-500" },
    { score: 4, label: "Strong", color: "bg-success" },
  ];

  return levels[normalizedScore] || levels[0];
}

export function PasswordStrengthIndicator({
  password,
  className,
  showRequirements = false,
}: PasswordStrengthIndicatorProps) {
  const strength = useMemo(() => calculateStrength(password), [password]);

  if (!password) return null;

  return (
    <div className={cn("space-y-2", className)}>
      {/* Strength Bar */}
      <div className="space-y-1">
        <div className="flex gap-1">
          {[1, 2, 3, 4].map((level) => (
            <div
              key={level}
              className={cn(
                "h-1.5 flex-1 rounded-full transition-colors duration-200",
                level <= strength.score ? strength.color : "bg-muted"
              )}
            />
          ))}
        </div>
        {strength.label && (
          <p
            className={cn(
              "text-xs font-medium",
              strength.score <= 1 && "text-destructive",
              strength.score === 2 && "text-orange-500",
              strength.score === 3 && "text-yellow-600",
              strength.score >= 4 && "text-success"
            )}
          >
            {strength.label}
          </p>
        )}
      </div>

      {/* Requirements List */}
      {showRequirements && (
        <ul className="space-y-1 text-xs">
          {requirements.map((req) => {
            const passed = req.test(password);
            return (
              <li
                key={req.label}
                className={cn(
                  "flex items-center gap-1.5 transition-colors",
                  passed ? "text-success" : "text-muted-foreground"
                )}
              >
                {passed ? (
                  <Check className="h-3 w-3" />
                ) : (
                  <X className="h-3 w-3" />
                )}
                {req.label}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
