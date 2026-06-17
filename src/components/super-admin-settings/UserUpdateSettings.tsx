import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Megaphone, Save, Loader2, Eye, RotateCcw } from "lucide-react";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { SettingSelect } from "./SettingSelect";
import { PlatformSettingsSection } from "./PlatformSettingsShell";
import { PlatformUserUpdateModal } from "@/components/notifications/PlatformUserUpdateModal";
import {
  BUTTON_ACTION_OPTIONS,
  DEFAULT_PLATFORM_USER_UPDATE,
  INTERNAL_PAGE_OPTIONS,
  PLATFORM_USER_UPDATE_KEY,
  UPDATE_AUDIENCE_OPTIONS,
  UPDATE_TYPE_OPTIONS,
  parsePlatformUserUpdate,
  serializePlatformUserUpdate,
  type PlatformUpdateButton,
  type PlatformUserUpdate,
} from "@/lib/platformUserUpdate";

function ButtonConfigFields({
  idPrefix,
  label,
  button,
  onChange,
  disabled,
}: {
  idPrefix: string;
  label: string;
  button: PlatformUpdateButton;
  onChange: (next: PlatformUpdateButton) => void;
  disabled?: boolean;
}) {
  const showTarget =
    button.action === "external_link" ||
    button.action === "internal_page" ||
    button.action === "whatsapp";

  return (
    <div className="platform-settings-subpanel space-y-3">
      <div className="flex items-center justify-between gap-3">
        <Label htmlFor={`${idPrefix}-enabled`} className="platform-settings-label">
          {label}
        </Label>
        <Switch
          id={`${idPrefix}-enabled`}
          checked={button.enabled}
          onCheckedChange={(checked) => onChange({ ...button, enabled: checked })}
          disabled={disabled}
        />
      </div>

      {button.enabled && (
        <>
          <div className="space-y-1.5">
            <Label htmlFor={`${idPrefix}-label`}>Button label</Label>
            <Input
              id={`${idPrefix}-label`}
              className="sneat-settings-input"
              value={button.label}
              onChange={(e) => onChange({ ...button, label: e.target.value })}
              placeholder="Got it"
              disabled={disabled}
            />
          </div>

          <SettingSelect
            id={`${idPrefix}-action`}
            label="Button action"
            value={button.action}
            onValueChange={(value) =>
              onChange({
                ...button,
                action: value as PlatformUpdateButton["action"],
                target:
                  value === "topup"
                    ? "/deposits"
                    : value === "dismiss"
                      ? ""
                      : button.target,
              })
            }
            options={BUTTON_ACTION_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
            disabled={disabled}
          />

          {showTarget && button.action === "internal_page" && (
            <SettingSelect
              id={`${idPrefix}-page`}
              label="App page"
              value={button.target || "/purchase"}
              onValueChange={(value) => onChange({ ...button, target: value })}
              options={INTERNAL_PAGE_OPTIONS}
              disabled={disabled}
            />
          )}

          {showTarget && button.action === "external_link" && (
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-url`}>External URL</Label>
              <Input
                id={`${idPrefix}-url`}
                className="sneat-settings-input"
                value={button.target}
                onChange={(e) => onChange({ ...button, target: e.target.value })}
                placeholder="https://example.com/promo"
                disabled={disabled}
              />
            </div>
          )}

          {showTarget && button.action === "whatsapp" && (
            <div className="space-y-1.5">
              <Label htmlFor={`${idPrefix}-wa`}>WhatsApp link (optional)</Label>
              <Input
                id={`${idPrefix}-wa`}
                className="sneat-settings-input"
                value={button.target}
                onChange={(e) => onChange({ ...button, target: e.target.value })}
                placeholder="Leave empty to use Support WhatsApp from settings"
                disabled={disabled}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

export function UserUpdateSettings() {
  const { getSetting, updateSetting, isLoading, isUpdating } = usePlatformSettings();
  const [draft, setDraft] = useState<PlatformUserUpdate>(DEFAULT_PLATFORM_USER_UPDATE);
  const [saved, setSaved] = useState<PlatformUserUpdate>(DEFAULT_PLATFORM_USER_UPDATE);
  const [synced, setSynced] = useState(false);
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (!isLoading && !synced) {
      const parsed = parsePlatformUserUpdate(getSetting(PLATFORM_USER_UPDATE_KEY));
      setDraft(parsed);
      setSaved(parsed);
      setSynced(true);
    }
  }, [isLoading, synced, getSetting]);

  const patch = (partial: Partial<PlatformUserUpdate>) => setDraft((prev) => ({ ...prev, ...partial }));

  const hasChanges = JSON.stringify(draft) !== JSON.stringify(saved);

  const handleSave = (bumpRevision = false) => {
    const next = serializePlatformUserUpdate(
      bumpRevision
        ? { ...draft, revision: new Date().toISOString() }
        : draft
    );
    updateSetting({
      key: PLATFORM_USER_UPDATE_KEY,
      value: next as unknown as import("@/integrations/supabase/types").Json,
      description: "Customizable merchant update: modal, dashboard bar, audience, and CTA buttons",
    });
    setDraft(next);
    setSaved(next);
  };

  const handlePublishAgain = () => {
    handleSave(true);
  };

  return (
    <>
      <PlatformSettingsSection
        icon={Megaphone}
        title="Update users"
        description="Send a customizable login modal to merchants with audience targeting and action buttons. Use Live announcement for the dashboard bar."
      >
        <div className="sneat-settings-toggle-row">
          <div>
            <Label htmlFor="update-enabled" className="platform-settings-label cursor-pointer">
              Publish update
            </Label>
            <p className="platform-settings-hint mt-0.5">
              {draft.enabled ? "Active for the selected audience" : "Draft — hidden until you turn this on"}
            </p>
          </div>
          <Switch
            id="update-enabled"
            checked={draft.enabled}
            onCheckedChange={(checked) => patch({ enabled: checked })}
            disabled={isLoading}
          />
        </div>

        <SettingSelect
          id="update-type"
          label="Update type"
          description="Sets the color and icon merchants see in the modal."
          value={draft.type}
          onValueChange={(value) => patch({ type: value as PlatformUserUpdate["type"] })}
          options={UPDATE_TYPE_OPTIONS.map((o) => ({ value: o.value, label: o.label }))}
          disabled={isLoading}
        />

        <SettingSelect
          id="update-audience"
          label="Who should see this"
          value={draft.audience}
          onValueChange={(value) => patch({ audience: value as PlatformUserUpdate["audience"] })}
          options={UPDATE_AUDIENCE_OPTIONS}
          disabled={isLoading}
        />

        <div className="sneat-settings-field-grid sneat-settings-field-grid--stack">
          <div className="space-y-1.5">
            <Label htmlFor="update-title">Title</Label>
            <Input
              id="update-title"
              className="sneat-settings-input"
              value={draft.title}
              onChange={(e) => patch({ title: e.target.value })}
              placeholder="New wallet top-up options"
              disabled={isLoading}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="update-message">Message</Label>
            <Textarea
              id="update-message"
              className="sneat-settings-input min-h-[120px]"
              value={draft.message}
              onChange={(e) => patch({ message: e.target.value })}
              placeholder="Explain what's new, what changed, or what merchants should do next…"
              rows={5}
              disabled={isLoading}
            />
          </div>
        </div>

        <div className="sneat-settings-toggle-row">
          <div>
            <Label className="platform-settings-label">Show login modal</Label>
            <p className="platform-settings-hint">Popup when merchants open the app</p>
          </div>
          <Switch
            checked={draft.showModal}
            onCheckedChange={(checked) => patch({ showModal: checked })}
            disabled={isLoading}
          />
        </div>

        <div className="sneat-settings-toggle-row">
          <div>
            <Label className="platform-settings-label">Allow dismiss</Label>
            <p className="platform-settings-hint">
              Merchants can close the modal; they won&apos;t see it again until you publish again.
            </p>
          </div>
          <Switch
            checked={draft.dismissible}
            onCheckedChange={(checked) => patch({ dismissible: checked })}
            disabled={isLoading}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <ButtonConfigFields
            idPrefix="primary"
            label="Primary button"
            button={draft.primaryButton}
            onChange={(primaryButton) => patch({ primaryButton })}
            disabled={isLoading}
          />
          <ButtonConfigFields
            idPrefix="secondary"
            label="Secondary button (optional)"
            button={draft.secondaryButton}
            onChange={(secondaryButton) => patch({ secondaryButton })}
            disabled={isLoading}
          />
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            onClick={() => handleSave(false)}
            disabled={!hasChanges || isUpdating}
            className="sneat-settings-save-btn"
          >
            {isUpdating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Save update
          </Button>
          <Button
            variant="outline"
            className="sneat-settings-outline-btn"
            onClick={() => setShowPreview(true)}
            disabled={!draft.title.trim() && !draft.message.trim()}
          >
            <Eye className="h-4 w-4" />
            Preview modal
          </Button>
          <Button
            variant="outline"
            className="sneat-settings-outline-btn"
            onClick={handlePublishAgain}
            disabled={isUpdating || !draft.title.trim()}
            title="Show the modal again to everyone who already dismissed it"
          >
            <RotateCcw className="h-4 w-4" />
            Publish again
          </Button>
        </div>

        {saved.revision && (
          <p className="platform-settings-hint">
            Last published: {new Date(saved.revision).toLocaleString()}
          </p>
        )}
      </PlatformSettingsSection>

      {showPreview && (
        <PlatformUserUpdateModal
          previewMode
          onPreviewClose={() => setShowPreview(false)}
          update={{
            ...draft,
            enabled: true,
            showModal: true,
            revision: `preview-${Date.now()}`,
          }}
        />
      )}
    </>
  );
}
