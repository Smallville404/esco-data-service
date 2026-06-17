import { Shield } from "lucide-react";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { SettingToggle } from "./SettingToggle";
import { PlatformSettingsSection } from "./PlatformSettingsShell";

export function AccessSettings() {
  const { getBooleanSetting, updateSetting, isLoading, isUpdating } = usePlatformSettings();

  return (
    <PlatformSettingsSection
      icon={Shield}
      title="User access"
      description="Control whether new users can use the platform before you approve them."
    >
      <SettingToggle
        id="admin_approval_required"
        label="Require user approval"
        description="New user accounts stay on the pending screen until you approve them in User Management."
        checked={getBooleanSetting("admin_approval_required")}
        onCheckedChange={(checked) => updateSetting({ key: "admin_approval_required", value: checked })}
        loading={isLoading}
        disabled={isUpdating}
      />
    </PlatformSettingsSection>
  );
}
