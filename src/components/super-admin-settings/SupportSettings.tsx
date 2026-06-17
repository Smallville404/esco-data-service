import { usePlatformSettings } from "@/hooks/usePlatformSettings";
import { SettingInput } from "./SettingInput";
import { Headphones, Users } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import logoImg from "@/assets/logo.png";
import { PlatformSettingsSection } from "./PlatformSettingsShell";

export function SupportSettings() {
  const { isLoading, getStringSetting, updateSetting, isUpdating } = usePlatformSettings();

  const supportName = getStringSetting("super_admin_support_name") || "Rexamart GH";
  const supportAvatar = getStringSetting("super_admin_support_avatar") || "";
  const whatsappGroupLink = getStringSetting("whatsapp_group_link") || "";

  if (isLoading) {
    return <div className="sneat-settings-skeleton" />;
  }

  return (
    <>
      <PlatformSettingsSection
        icon={Headphones}
        title="Support chat"
        description="How platform admins appear when users pick someone to chat with in live support."
      >
        <div className="sneat-settings-preview-row">
          <Avatar className="h-12 w-12 border-2 border-[#f97316]/25">
            <AvatarImage src={supportAvatar || logoImg} />
            <AvatarFallback className="bg-[#fff7ed] text-[#ea580c] text-sm font-semibold">
              {supportName.slice(0, 2).toUpperCase()}
            </AvatarFallback>
          </Avatar>
          <div>
            <p className="font-semibold text-[#1e293b] dark:text-foreground">{supportName}</p>
            <p className="platform-settings-hint">Platform support</p>
          </div>
        </div>
        <SettingInput
          id="super_admin_support_name"
          label="Display name"
          description=""
          value={supportName}
          onSave={(value) => updateSetting({ key: "super_admin_support_name", value: String(value) })}
          loading={isUpdating}
          placeholder="Rexamart GH"
        />
        <SettingInput
          id="super_admin_support_avatar"
          label="Avatar URL"
          description="Leave empty to use the default logo."
          value={supportAvatar}
          onSave={(value) => updateSetting({ key: "super_admin_support_avatar", value: String(value) })}
          loading={isUpdating}
          placeholder="https://…"
        />
      </PlatformSettingsSection>

      <PlatformSettingsSection
        icon={Users}
        title="WhatsApp community"
        description="Link merchants can open from their profile menu."
      >
        <SettingInput
          id="whatsapp_group_link"
          label="Group invite link"
          description=""
          value={whatsappGroupLink}
          onSave={(value) => updateSetting({ key: "whatsapp_group_link", value: String(value) })}
          loading={isUpdating}
          placeholder="https://chat.whatsapp.com/…"
        />
      </PlatformSettingsSection>
    </>
  );
}
