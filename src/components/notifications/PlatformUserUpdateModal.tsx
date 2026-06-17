import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { usePlatformDefaults } from "@/contexts/PlatformDefaultsContext";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  Megaphone,
  Sparkles,
  AlertTriangle,
  Wrench,
  Tag,
  Info,
  ExternalLink,
} from "lucide-react";
import {
  getDismissStorageKey,
  resolveButtonTarget,
  UPDATE_TYPE_OPTIONS,
  UPDATE_TYPE_STYLES,
  userMatchesUpdateAudience,
  type PlatformUpdateButton,
  type PlatformUpdateType,
  type PlatformUserUpdate,
} from "@/lib/platformUserUpdate";

const TYPE_ICONS: Record<PlatformUpdateType, typeof Megaphone> = {
  info: Info,
  promo: Tag,
  feature: Sparkles,
  warning: AlertTriangle,
  maintenance: Wrench,
};

interface PlatformUserUpdateModalProps {
  update: PlatformUserUpdate;
  previewMode?: boolean;
  onPreviewClose?: () => void;
}

export function PlatformUserUpdateModal({
  update,
  previewMode = false,
  onPreviewClose,
}: PlatformUserUpdateModalProps) {
  const navigate = useNavigate();
  const { user, role, profile } = useAuth();
  const { whatsappGroupLink } = usePlatformDefaults();
  const [open, setOpen] = useState(false);

  const shouldShow =
    previewMode ||
    (user &&
      update.enabled &&
      update.showModal &&
      update.title.trim().length > 0 &&
      update.message.trim().length > 0 &&
      userMatchesUpdateAudience(update.audience, role, profile?.is_approved));

  useEffect(() => {
    if (previewMode) {
      setOpen(true);
      return;
    }
    if (!shouldShow) {
      setOpen(false);
      return;
    }
    const key = getDismissStorageKey(update.revision);
    const dismissed = localStorage.getItem(key) === "1";
    setOpen(!dismissed);
  }, [shouldShow, update.revision, previewMode]);

  const dismiss = () => {
    if (!previewMode && update.dismissible) {
      localStorage.setItem(getDismissStorageKey(update.revision), "1");
    }
    setOpen(false);
    onPreviewClose?.();
  };

  const runButtonAction = (button: PlatformUpdateButton) => {
    const target = resolveButtonTarget(button, whatsappGroupLink);
    if (button.action === "dismiss" || !target) {
      dismiss();
      return;
    }
    if (button.action === "external_link" || button.action === "whatsapp") {
      const url = target.startsWith("http") ? target : `https://${target}`;
      window.open(url, "_blank", "noopener,noreferrer");
    } else {
      navigate(target);
    }
    dismiss();
  };

  if (!shouldShow || !open) return null;

  const styles = UPDATE_TYPE_STYLES[update.type];
  const TypeIcon = TYPE_ICONS[update.type];
  const typeLabel = UPDATE_TYPE_OPTIONS.find((t) => t.value === update.type)?.label ?? "Update";

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) dismiss();
      }}
    >
      <DialogContent className="max-w-md gap-0 overflow-hidden p-0">
        <div className={cn("h-1.5 w-full", styles.iconBg)} />
        <div className="p-6">
          <DialogHeader className="space-y-3 text-left">
            <div className="flex items-start gap-3">
              <div
                className={cn(
                  "flex h-11 w-11 shrink-0 items-center justify-center rounded-xl text-white shadow-sm",
                  styles.iconBg
                )}
              >
                <TypeIcon className="h-5 w-5" />
              </div>
              <div className="min-w-0 space-y-2">
                <Badge className={cn("font-semibold", styles.badge)}>{typeLabel}</Badge>
                <DialogTitle className="text-lg leading-snug">{update.title}</DialogTitle>
              </div>
            </div>
            <DialogDescription className="sr-only">Platform update for merchants</DialogDescription>
          </DialogHeader>

          <div className="mt-4 text-sm text-foreground whitespace-pre-wrap leading-relaxed">
            {update.message}
          </div>

          <DialogFooter className="mt-6 flex-col gap-2 sm:flex-col sm:space-x-0">
            {update.primaryButton.enabled && (
              <Button
                className="w-full bg-[#f97316] hover:bg-[#ea580c]"
                onClick={() => runButtonAction(update.primaryButton)}
              >
                {update.primaryButton.label}
                {(update.primaryButton.action === "external_link" ||
                  update.primaryButton.action === "whatsapp") && (
                  <ExternalLink className="ml-2 h-4 w-4" />
                )}
              </Button>
            )}
            {update.secondaryButton.enabled && (
              <Button
                variant="outline"
                className="w-full"
                onClick={() => runButtonAction(update.secondaryButton)}
              >
                {update.secondaryButton.label}
              </Button>
            )}
            {update.dismissible && !update.primaryButton.enabled && !update.secondaryButton.enabled && (
              <Button className="w-full" onClick={dismiss}>
                Close
              </Button>
            )}
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
}
