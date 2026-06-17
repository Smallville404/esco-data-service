import { AlertCircle, AlertTriangle, CheckCircle2, Info } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { Toast, ToastClose, ToastDescription, ToastProvider, ToastTitle, ToastViewport } from "@/components/ui/toast";
import { cn } from "@/lib/utils";

const iconStyles: Record<string, { wrap: string; icon: typeof AlertCircle }> = {
  default: {
    wrap: "bg-[#f97316]/10 text-[#f97316]",
    icon: Info,
  },
  success: {
    wrap: "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400",
    icon: CheckCircle2,
  },
  warning: {
    wrap: "bg-amber-50 text-amber-600 dark:bg-amber-950/40 dark:text-amber-400",
    icon: AlertTriangle,
  },
  destructive: {
    wrap: "bg-red-50 text-red-600 dark:bg-red-950/40 dark:text-red-400",
    icon: AlertCircle,
  },
};

export function Toaster() {
  const { toasts } = useToast();

  return (
    <ToastProvider duration={8000}>
      {toasts.map(function ({ id, title, description, action, variant = "default", ...props }) {
        const style = iconStyles[variant ?? "default"] ?? iconStyles.default;
        const Icon = style.icon;

        return (
          <Toast key={id} variant={variant} {...props}>
            <div
              className={cn(
                "mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full",
                style.wrap,
              )}
              aria-hidden
            >
              <Icon className="h-[1.125rem] w-[1.125rem]" />
            </div>
            <div className="grid min-w-0 flex-1 gap-0.5 pr-1">
              {title && <ToastTitle>{title}</ToastTitle>}
              {description && <ToastDescription>{description}</ToastDescription>}
            </div>
            {action}
            <ToastClose />
          </Toast>
        );
      })}
      <ToastViewport />
    </ToastProvider>
  );
}
