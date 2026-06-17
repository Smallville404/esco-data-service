import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Megaphone, Save, Loader2, Eye } from "lucide-react";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { PlatformSettingsSection } from "./PlatformSettingsShell";

export function GlobalAnnouncementSettings() {
  const { getBooleanSetting, getStringSetting, updateSetting, isLoading, isUpdating } = usePlatformSettings();

  const [enabled, setEnabled] = useState(false);
  const [title, setTitle] = useState("");
  const [message, setMessage] = useState("");
  const [showPreview, setShowPreview] = useState(false);
  const [synced, setSynced] = useState(false);

  useEffect(() => {
    if (!isLoading && !synced) {
      setEnabled(getBooleanSetting("global_popup_enabled"));
      setTitle(getStringSetting("global_popup_title"));
      setMessage(getStringSetting("global_popup_message"));
      setSynced(true);
    }
  }, [isLoading, synced, getBooleanSetting, getStringSetting]);

  const handleToggle = (checked: boolean) => {
    setEnabled(checked);
    updateSetting({ key: "global_popup_enabled", value: checked });
  };

  const handleSave = () => {
    updateSetting({ key: "global_popup_title", value: title });
    updateSetting({ key: "global_popup_message", value: message });
  };

  const hasChanges =
    title !== getStringSetting("global_popup_title") ||
    message !== getStringSetting("global_popup_message");

  return (
    <>
      <PlatformSettingsSection
        icon={Megaphone}
        title="Live dashboard announcement"
        description="Controls the scrolling “Live now” banner on dashboards and the one-time popup merchants see when they log in."
      >
        <div className="sneat-settings-toggle-row">
          <div>
            <Label htmlFor="popup-toggle" className="font-semibold text-[#566a7f] cursor-pointer">
              Show announcement
            </Label>
            <p className="text-xs text-[#a1acb8] mt-0.5">
              {enabled ? "Live bar + merchant popup are on" : "Hidden until you turn this on"}
            </p>
          </div>
          <Switch
            id="popup-toggle"
            checked={enabled}
            onCheckedChange={handleToggle}
            disabled={isLoading || isUpdating}
          />
        </div>

        <div className="sneat-settings-field-grid sneat-settings-field-grid--stack">
          <div className="space-y-1.5">
            <Label htmlFor="popup-title">Title</Label>
            <Input
              id="popup-title"
              className="sneat-settings-input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Important update"
              disabled={isLoading}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="popup-message">Message</Label>
            <Textarea
              id="popup-message"
              className="sneat-settings-input min-h-[100px]"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Your announcement…"
              rows={4}
              disabled={isLoading}
            />
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button onClick={handleSave} disabled={!hasChanges || isUpdating} className="sneat-settings-save-btn">
            {isUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save message
          </Button>
          <Button
            variant="outline"
            className="sneat-settings-outline-btn"
            onClick={() => setShowPreview(true)}
            disabled={!title.trim() && !message.trim()}
          >
            <Eye className="h-4 w-4" />
            Preview
          </Button>
        </div>
      </PlatformSettingsSection>

      <Dialog open={showPreview} onOpenChange={setShowPreview}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Megaphone className="h-5 w-5 text-[#f97316]" />
              {title || "Announcement"}
            </DialogTitle>
            <DialogDescription className="sr-only">Preview</DialogDescription>
          </DialogHeader>
          <div className="text-sm text-[#566a7f] whitespace-pre-wrap leading-relaxed">
            {message || "No message yet."}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
