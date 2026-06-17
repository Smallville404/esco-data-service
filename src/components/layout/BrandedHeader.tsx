import { useBranding } from "@/contexts/BrandingContext";
import logo from "@/assets/logo.png";

interface BrandedHeaderProps {
  fallbackTitle?: string;
  className?: string;
}

export function BrandedHeader({ fallbackTitle = "Dashboard", className = "" }: BrandedHeaderProps) {
  const { branding, isWhiteLabeled } = useBranding();

  if (!isWhiteLabeled) {
    return null;
  }

  const displayLogo = branding.businessLogo || logo;

  return (
    <div className={`flex items-center gap-3 ${className}`}>
      <img
        src={displayLogo}
        alt={branding.businessName || "Business"}
        className="h-10 w-10 rounded-xl object-cover border border-border shadow-sm"
      />
      <div>
        <p className="text-sm font-semibold text-foreground">
          {branding.businessName || fallbackTitle}
        </p>
        <p className="text-xs text-muted-foreground">Powered by Rexamart</p>
      </div>
    </div>
  );
}
