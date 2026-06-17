import { Hand } from "lucide-react";
import { cn } from "@/lib/utils";

const sizeMap = {
  sm: { box: "h-8 w-8", icon: "h-4 w-4" },
  md: { box: "h-10 w-10", icon: "h-5 w-5" },
  lg: { box: "h-12 w-12", icon: "h-6 w-6" },
} as const;

interface TierBadgeLottieProps {
  size?: keyof typeof sizeMap;
  className?: string;
}

/** Animated waving hand — dashboard hero tier pill only */
export function TierBadgeLottie({ size = "md", className }: TierBadgeLottieProps) {
  const { box, icon } = sizeMap[size];

  return (
    <span
      className={cn("inline-flex shrink-0 items-center justify-center text-current", box, className)}
      aria-hidden
    >
      <Hand className={cn("tier-badge-wave-icon", icon)} strokeWidth={2.25} />
    </span>
  );
}
