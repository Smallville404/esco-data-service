import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Radio, Save, Loader2, Eye } from "lucide-react";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { SettingSelect } from "./SettingSelect";
import { PlatformSettingsSection } from "./PlatformSettingsShell";
import { LiveAnnouncementBar } from "@/components/dashboards/LiveAnnouncementBar";
import {
  DEFAULT_PLATFORM_LIVE_ANNOUNCEMENT,
  parsePlatformLiveAnnouncement,
  PLATFORM_LIVE_ANNOUNCEMENT_KEY,
  type PlatformLiveAnnouncement,
} from "@/lib/platformLiveAnnouncement";
import { UPDATE_AUDIENCE_OPTIONS } from "@/lib/platformUserUpdate";
import type { Json } from "@/integrations/supabase/types";

export function LiveAnnouncementSettings() {
  const { getSetting, updateSetting, isLoading, isUpdating } = usePlatformSettings();
  const [draft, setDraft] = useState<PlatformLiveAnnouncement>(DEFAULT_PLATFORM_LIVE_ANNOUNCEMENT);
  const [saved, setSaved] = useState<PlatformLiveAnnouncement>(DEFAULT_PLATFORM_LIVE_ANNOUNCEMENT);
  const [synced, setSynced] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (!isLoading && !synced) {
      const parsed = parsePlatformLiveAnnouncement(getSetting(PLATFORM_LIVE_ANNOUNCEMENT_KEY));
      setDraft(parsed);
      setSaved(parsed);
      setSynced(true);
    }
  }, [isLoading, synced, getSetting]);

  const patch = (partial: Partial<PlatformLiveAnnouncement>) =>
    setDraft((prev) => ({ ...prev, ...partial }));

  const hasChanges = JSON.stringify(draft) !== JSON.stringify(saved);

  const handleSave = () => {
    updateSetting({
      key: PLATFORM_LIVE_ANNOUNCEMENT_KEY,
      value: draft as unknown as Json,
      description: "Scrolling live announcement bar on dashboards",
    });
    setSaved(draft);
  };

  const previewTitle = draft.title.trim() || "System Announcement";
  const hasMessage = draft.message.trim().length > 0;
  const lineCount = draft.message.split(/\r?\n/).filter((l) => l.trim().length > 0).length;

  return (
    <>
      <PlatformSettingsSection
        icon={Radio}
        title="Live dashboard announcement"
        description="Controls the scrolling “Live now” banner at the top of merchant and super-admin dashboards. Separate from the login update modal."
      >
        <div className="sneat-settings-toggle-row">
          <div>
            <Label htmlFor="live-enabled" className="platform-settings-label cursor-pointer">
              Show live bar
            </Label>
            <p className="platform-settings-hint mt-0.5">
              {draft.enabled ? "Banner is visible on dashboards" : "Hidden until you turn this on"}
            </p>
          </div>
          <Switch
            id="live-enabled"
            checked={draft.enabled}
            onCheckedChange={(checked) => patch({ enabled: checked })}
            disabled={isLoading}
          />
        </div>

        <SettingSelect
          id="live-audience"
          label="Who should see this"
          description="The live bar respects the same audience rules as user updates."
          value={draft.audience}
          onValueChange={(value) => patch({ audience: value as PlatformLiveAnnouncement["audience"] })}
          options={UPDATE_AUDIENCE_OPTIONS}
          disabled={isLoading}
        />

        <div className="sneat-settings-field-grid sneat-settings-field-grid--stack">
          <div className="space-y-1.5">
            <Label htmlFor="live-title">Bar title</Label>
            <Input
              id="live-title"
              className="sneat-settings-input"
              value={draft.title}
              onChange={(e) => patch({ title: e.target.value })}
              placeholder="Important update"
              disabled={isLoading}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="live-message">Scrolling message</Label>
            <p className="platform-settings-hint">
              Press <kbd className="platform-settings-kbd">Enter</kbd>{" "}
              for a new line — each line scrolls together in the live bar.
            </p>
            <Textarea
              id="live-message"
              className="sneat-settings-input min-h-[220px] resize-y font-mono text-sm leading-relaxed"
              value={draft.message}
              onChange={(e) => patch({ message: e.target.value })}
              placeholder={"Line 1: New MTN bundles are live\nLine 2: Top up from GHS 50\nLine 3: Questions? WhatsApp support"}
              rows={10}
              disabled={isLoading}
            />
            {lineCount > 0 && (
              <p className="platform-settings-hint">{lineCount} line{lineCount === 1 ? "" : "s"} in message</p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={handleSave}
            disabled={!hasChanges || isUpdating}
            className="sneat-settings-save-btn"
          >
            {isUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save live bar
          </Button>
          <Button
            variant="outline"
            className="sneat-settings-outline-btn"
            onClick={() => setShowPreview((v) => !v)}
            disabled={!hasMessage}
          >
            <Eye className="h-4 w-4" />
            {showPreview ? "Hide preview" : "Preview bar"}
          </Button>
        </div>

        {showPreview && hasMessage && (
          <div className="pt-2">
            <p className="platform-settings-hint mb-2">Preview (as merchants will see it)</p>
            <LiveAnnouncementBar title={previewTitle} message={draft.message} />
          </div>
        )}
      </PlatformSettingsSection>
    </>
  );
}
