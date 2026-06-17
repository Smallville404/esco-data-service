import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Loader2 } from "lucide-react";

interface SettingToggleProps {
  id: string;
  label: string;
  description?: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  disabled?: boolean;
  loading?: boolean;
}

export function SettingToggle({
  id,
  label,
  description,
  checked,
  onCheckedChange,
  disabled,
  loading,
}: SettingToggleProps) {
  return (
    <div className="sneat-settings-toggle-row">
      <div className="space-y-0.5 flex-1 pr-4 min-w-0">
        <Label htmlFor={id} className="platform-settings-label text-sm cursor-pointer">
          {label}
        </Label>
        {description && (
          <p className="platform-settings-hint">{description}</p>
        )}
      </div>
      {loading ? (
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      ) : (
        <Switch
          id={id}
          checked={checked}
          onCheckedChange={onCheckedChange}
          disabled={disabled}
        />
      )}
    </div>
  );
}
