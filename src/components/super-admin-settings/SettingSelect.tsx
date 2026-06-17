import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Loader2 } from "lucide-react";

interface SettingSelectProps {
  id: string;
  label: string;
  description?: string;
  value: string;
  onValueChange: (value: string) => void;
  options: { value: string; label: string }[];
  disabled?: boolean;
  loading?: boolean;
  placeholder?: string;
}

export function SettingSelect({
  id,
  label,
  description,
  value,
  onValueChange,
  options,
  disabled,
  loading,
  placeholder = "Select an option",
}: SettingSelectProps) {
  return (
    <div className="sneat-settings-field">
      <div className="space-y-0.5">
        <Label htmlFor={id} className="platform-settings-label text-sm">
          {label}
        </Label>
        {description && (
          <p className="platform-settings-hint">{description}</p>
        )}
      </div>
      <div className="flex items-center gap-2">
        {loading ? (
          <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
        ) : (
          <Select value={value} onValueChange={onValueChange} disabled={disabled}>
            <SelectTrigger id={id} className="sneat-settings-input w-full max-w-sm">
              <SelectValue placeholder={placeholder} />
            </SelectTrigger>
            <SelectContent>
              {options.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
      </div>
    </div>
  );
}
