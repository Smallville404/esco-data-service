import { Headphones, Palette } from "lucide-react";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { SettingInput } from "./SettingInput";
import { SupportSettings } from "./SupportSettings";
import { PlatformSettingsSection } from "./PlatformSettingsShell";

export function SupportBrandingSettings() {
  const { getStringSetting, updateSetting, isLoading, isUpdating } = usePlatformSettings();

  return (
    <div className="space-y-5">
      <PlatformSettingsSection
        icon={Palette}
        title="Platform identity"
        description="Defaults for support contact and branding fallbacks."
      >
        <SettingInput
          id="default_platform_name"
          label="Platform name"
          description="Shown when an admin has no custom business name."
          value={getStringSetting("default_platform_name") || "Rexamart"}
          onSave={(value) => updateSetting({ key: "default_platform_name", value: String(value) })}
          type="text"
          placeholder="Rexamart"
          loading={isLoading}
          disabled={isUpdating}
        />
        <SettingInput
          id="default_support_phone"
          label="Support phone"
          description="Fallback support number in the profile menu."
          value={getStringSetting("default_support_phone") || ""}
          onSave={(value) => updateSetting({ key: "default_support_phone", value: String(value) })}
          type="tel"
          placeholder="0554303269"
          loading={isLoading}
          disabled={isUpdating}
        />
      </PlatformSettingsSection>
      <SupportSettings />
    </div>
  );
}
