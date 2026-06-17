import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Palette } from "lucide-react";
import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { SettingInput } from "./SettingInput";

export function BrandingDefaults() {
  const { getStringSetting, updateSetting, isLoading, isUpdating } = usePlatformSettings();

  return (
    <Card className="glass">
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Palette className="h-5 w-5" />
          Branding Defaults
        </CardTitle>
        <CardDescription>
          Set default platform branding for unbranded admins and agents
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-1">
        <SettingInput
          id="default_platform_name"
          label="Platform Name"
          description="Default name shown when admin has no custom branding"
          value={getStringSetting("default_platform_name") || "Rexamart"}
          onSave={(value) => updateSetting({ key: "default_platform_name", value: String(value) })}
          type="text"
          placeholder="Rexamart"
          loading={isLoading}
          disabled={isUpdating}
        />
        <SettingInput
          id="default_support_email"
          label="Support Email"
          description="Default support email address"
          value={getStringSetting("default_support_email") || ""}
          onSave={(value) => updateSetting({ key: "default_support_email", value: String(value) })}
          type="email"
          placeholder="support@example.com"
          loading={isLoading}
          disabled={isUpdating}
        />
        <SettingInput
          id="default_support_phone"
          label="Support Phone"
          description="Default support phone number"
          value={getStringSetting("default_support_phone") || ""}
          onSave={(value) => updateSetting({ key: "default_support_phone", value: String(value) })}
          type="tel"
          placeholder="+233..."
          loading={isLoading}
          disabled={isUpdating}
        />
      </CardContent>
    </Card>
  );
}
