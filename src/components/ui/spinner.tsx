import { cn } from "@/lib/utils";
import logo from "@/assets/logo.png";
import { APP_BRAND_NAME, APP_BRAND_TAGLINE, APP_NAME } from "@/lib/branding";

interface SpinnerProps {
  className?: string;
  size?: "sm" | "md" | "lg";
}

const spinnerSizes = {
  sm: "dashui-spinner dashui-spinner-sm",
  md: "dashui-spinner dashui-spinner-md",
  lg: "dashui-spinner dashui-spinner-lg",
};

export const Spinner = ({ className, size = "md" }: SpinnerProps) => {
  return (
    <div className={cn("flex items-center justify-center", className)} role="status" aria-label="Loading">
      <div className={spinnerSizes[size]} />
    </div>
  );
};

interface PageLoaderProps {
  message?: string;
  /** Full viewport splash vs. in-page section loader */
  variant?: "fullscreen" | "section";
}

export const PageLoader = ({
  message = "Loading your workspace",
  variant = "fullscreen",
}: PageLoaderProps) => {
  const isFullscreen = variant === "fullscreen";

  return (
    <div
      className={cn(
        "page-loader",
        isFullscreen ? "page-loader--fullscreen" : "page-loader--section",
      )}
      role="status"
      aria-live="polite"
      aria-label={message}
    >
      <div className="page-loader__backdrop" aria-hidden="true">
        <div className="page-loader__backdrop-gradient" />
        <span className="page-loader__backdrop-glow page-loader__backdrop-glow--a" />
        <span className="page-loader__backdrop-glow page-loader__backdrop-glow--b" />
        <span className="page-loader__backdrop-glow page-loader__backdrop-glow--c" />
      </div>

      <div className="page-loader__card">
        <div className="page-loader__card-shine" aria-hidden="true" />

        <div className="page-loader__logo-wrap page-loader__animate page-loader__animate--1">
          <span className="page-loader__ring page-loader__ring--outer" />
          <span className="page-loader__ring page-loader__ring--inner" />
          <img src={logo} alt={APP_NAME} className="page-loader__logo" />
        </div>

        <div className="page-loader__brand page-loader__animate page-loader__animate--2">
          <p className="page-loader__title">{APP_BRAND_NAME}</p>
          <p className="page-loader__tagline">{APP_BRAND_TAGLINE}</p>
        </div>

        <div className="page-loader__track page-loader__animate page-loader__animate--3" aria-hidden="true">
          <span className="page-loader__track-segment" />
          <span className="page-loader__track-segment" />
          <span className="page-loader__track-segment" />
        </div>

        <p className="page-loader__text page-loader__animate page-loader__animate--4">{message}</p>

        <div className="page-loader__dots page-loader__animate page-loader__animate--5" aria-hidden="true">
          <span />
          <span />
          <span />
        </div>
      </div>
    </div>
  );
};
